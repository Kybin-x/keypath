<script setup>
// 核心打字引擎：计时、对比、CPM/WPM/准确率统计、短文循环、键位错误记录
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { playKey } from '../lib/sound'
import KeyboardView from './KeyboardView.vue'
import { pinyin } from 'pinyin-pro'

const props = defineProps({
  text: { type: String, required: true },
  durationSec: { type: Number, default: 0 }, // 0 = 不限时（打完文稿即结束）
  loop: { type: Boolean, default: true },     // 短文循环
  showKeyboard: { type: Boolean, default: true },
  showPinyin: { type: Boolean, default: true },
  allowPause: { type: Boolean, default: false },
  autoFocus: { type: Boolean, default: true },
  preventPaste: { type: Boolean, default: false }, // 课堂任务禁止粘贴、拖入，正常输入法不受限制
  meanings: { type: Object, default: null }, // {word: 中文释义}，打完单词后浮现
})
const emit = defineEmits(['finish', 'progress', 'pause-change'])

const settings = useSettingsStore()
const inputEl = ref(null)
const started = ref(false)
const finished = ref(false)
const pos = ref(0)                 // 当前目标字符索引（在 fullTarget 中）
const typedStates = ref([])        // 每个已打字符: 'ok' | 'err'
const errorsTotal = ref(0)
const correctTotal = ref(0)
const typedTotal = ref(0)
const loops = ref(0)
const elapsed = ref(0)             // 总时长（含停顿）
const activeSec = ref(0)           // 实际打字时长（键间隔>3s 按 3s 计）
const errorKeys = ref({})
const composing = ref(false)
const compBuffer = ref('')
const focused = ref(false)

const paused = ref(false)
let pausedAt = 0
let timer = null
let lastKeyTs = 0
let startTs = 0

const baseText = computed(() => props.text.replace(/\r\n/g, '\n').replace(/\s+$/g, ''))
const fullTarget = ref('')

function reset() {
  paused.value = false; composing.value = false
  started.value = false; finished.value = false
  pos.value = 0; typedStates.value = []
  errorsTotal.value = 0; correctTotal.value = 0; typedTotal.value = 0
  loops.value = 0; elapsed.value = 0; activeSec.value = 0
  errorKeys.value = {}; compBuffer.value = ''
  fullTarget.value = baseText.value
  clearInterval(timer); timer = null
  if (inputEl.value) inputEl.value.value = ''
}
watch(baseText, reset)
onBeforeUnmount(() => clearInterval(timer))

function focus() { if (!paused.value) inputEl.value?.focus() }

function pause() {
  if (!props.allowPause || !started.value || finished.value || paused.value) return
  pausedAt = Date.now()
  elapsed.value = (pausedAt - startTs) / 1000
  if (props.durationSec > 0 && elapsed.value >= props.durationSec) return finish()
  paused.value = true
  composing.value = false
  compBuffer.value = ''
  if (inputEl.value) inputEl.value.value = ''
  emit('pause-change', stats(), true)
}
function resume() {
  if (!paused.value || finished.value) return
  const gap = Date.now() - pausedAt
  startTs += gap
  lastKeyTs += gap
  paused.value = false
  emit('pause-change', stats(), false)
  nextTick(focus)
}
watch(() => props.allowPause, allowed => { if (!allowed) resume() })


function startTimer() {
  if (started.value) return
  started.value = true
  startTs = Date.now(); lastKeyTs = startTs
  timer = setInterval(() => {
    if (paused.value) return
    elapsed.value = (Date.now() - startTs) / 1000
    if (props.durationSec > 0 && elapsed.value >= props.durationSec) finish()
  }, 200)
}

function noteActivity() {
  const now = Date.now()
  if (lastKeyTs) activeSec.value += Math.min((now - lastKeyTs) / 1000, 3)
  lastKeyTs = now
}

// 接收一串新输入的字符（普通按键 1 个；中文上屏可能多个）
function consume(chars) {
  if (paused.value || finished.value || !chars) return
  if (started.value && props.durationSec > 0 && Date.now() - startTs >= props.durationSec * 1000) return finish()
  startTimer()
  noteApplyChars(chars)
  emit('progress', stats())
}

// 释义浮现：到达单词边界且整词打对时显示中文
const flash = ref(null)
let flashTimer = null, flashSeq = 0
function checkWordMeaning(boundaryPos) {
  if (!props.meanings) return
  const t = fullTarget.value
  let s = boundaryPos - 1
  while (s >= 0 && !/[\s\n]/.test(t[s])) s--
  const word = t.slice(s + 1, boundaryPos)
  const meaning = props.meanings[word] || props.meanings[word?.toLowerCase()]
  if (!word || !meaning) return
  // 仅整词全部打对时显示
  for (let i = s + 1; i < boundaryPos; i++) if (typedStates.value[i] !== 'ok') return
  flash.value = { word, meaning, id: flashSeq++ }
  clearTimeout(flashTimer)
  flashTimer = setTimeout(() => { flash.value = null }, 2000)
}

function noteApplyChars(chars) {
  noteActivity()
  for (const ch of chars) {
    const target = fullTarget.value[pos.value]
    if (target === undefined) break
    const ok = ch === target
    typedStates.value[pos.value] = ok ? 'ok' : 'err'
    typedTotal.value++
    if (ok) correctTotal.value++
    else {
      errorsTotal.value++
      const k = target.toLowerCase()
      errorKeys.value[k] = (errorKeys.value[k] || 0) + 1
    }
    playKey(settings.sound, ok)
    pos.value++
    if (ok && /[\s\n]/.test(ch)) checkWordMeaning(pos.value - 1)
  }
  // 循环：到达末尾
  if (pos.value >= fullTarget.value.length) {
    checkWordMeaning(pos.value)
    if (props.loop && props.durationSec > 0) {
      loops.value++
      fullTarget.value += '\n' + baseText.value
      pos.value++ // 静默跳过 '\n' 分隔符，不计入统计，避免下一个字符误判为错误
    } else {
      finish()
    }
  }
}

function onKeydown(e) {
  if (paused.value || finished.value) return
  if (e.key === 'Backspace' && !composing.value) {
    e.preventDefault()
    if (pos.value > windowStart.value) {
      pos.value--
      const st = typedStates.value[pos.value]
      if (st === 'ok') correctTotal.value--
      else if (st === 'err') errorsTotal.value--
      typedStates.value[pos.value] = undefined
      typedTotal.value = Math.max(0, typedTotal.value - 1)
      noteActivity()
    }
    return
  }
  if (e.key === 'Enter' && !composing.value) {
    e.preventDefault(); consume('\n'); return
  }
  if (e.key === 'Tab') { e.preventDefault(); return }
}

// IME 自动括号补全过滤：macOS 中文输入法"自动配对括号"开启时，
// 输入 ( 会提交 （） 两个字符，这里只保留第一个（用户实际输入的那个）
const BRACKET_PAIRS = { '(': ')', '（': '）', '[': ']', '【': '】', '{': '}', '｛': '｝' }
function stripAutoPair(v) {
  if (v.length === 2 && BRACKET_PAIRS[v[0]] === v[1]) return v[0]
  return v
}

function isBlockedTransfer(e) {
  return props.preventPaste && /^(insertFromPaste|insertFromDrop)/.test(e.inputType || '')
}
function onBeforeInput(e) {
  if (paused.value || isBlockedTransfer(e)) e.preventDefault()
}
function onTransfer(e) {
  if (props.preventPaste) e.preventDefault()
}

function onInput(e) {
  if (paused.value || isBlockedTransfer(e)) { e.target.value = ''; return }
  if (composing.value) { compBuffer.value = e.target.value; return }
  const v = e.target.value
  if (v) consume(stripAutoPair(v))
  e.target.value = ''
}
function onCompStart() { if (!paused.value) composing.value = true }
function onCompEnd(e) {
  composing.value = false
  const v = e.target.value
  e.target.value = ''
  compBuffer.value = ''
  if (v) consume(stripAutoPair(v))
}

function stats() {
  // 用真实流逝时间（elapsed）计算 CPM：停顿时间计入，速度自然下降
  // 下限：max(elapsed, 已打字数/10字·秒, 0.5) 防止刚开始时天文数字
  const active = Math.max(elapsed.value, correctTotal.value / 10, 0.5)
  const minutes = active / 60
  const cpm = correctTotal.value / minutes
  const wpm = (correctTotal.value / 5) / minutes
  // 错误累计计入准确率（退格修正不抹除错误记录）
  const denom = correctTotal.value + errorsTotal.value
  const accuracy = denom ? (correctTotal.value / denom) * 100 : 100
  return {
    cpm: Math.round(cpm), wpm: Math.round(wpm),
    accuracy: Math.round(accuracy * 10) / 10,
    errors: errorsTotal.value, correctChars: correctTotal.value, typedChars: typedTotal.value,
    durationSec: Math.round(elapsed.value * 10) / 10,
    activeSec: Math.round(activeSec.value * 10) / 10,
    errorKeys: { ...errorKeys.value }, loops: loops.value,
  }
}

function finish() {
  if (finished.value) return
  finished.value = true
  clearInterval(timer)
  if (started.value && !paused.value && props.durationSec > 0) {
    // 定时器轮询可能稍晚触发，按实际计时截止点结算，不把轮询延迟算入用时。
    elapsed.value = Math.min(props.durationSec, (Date.now() - startTs) / 1000)
  }
  const result = stats()
  if (props.durationSec > 0) result.durationSec = Math.floor(elapsed.value * 1000) / 1000
  emit('finish', { ...result, endedPaused: paused.value })
}

defineExpose({ reset, focus, finish, stats })

// ------- 渲染窗口：按"循环轮次"整段展示（自动换行，从左到右），光标随行滚动 -------
const textBox = ref(null)
const windowStart = computed(() => loops.value * (baseText.value.length + 1))
const view = computed(() => {
  const t = fullTarget.value
  const slice = t.slice(windowStart.value, windowStart.value + baseText.value.length)
  return Array.from(slice).map((ch, i) => {
    const idx = windowStart.value + i
    return { ch: ch === '\n' ? '⏎\n' : ch, idx, state: idx === pos.value ? 'cur' : typedStates.value[idx], nl: ch === '\n' }
  })
})
function updateInputPos() {
  const cur = textBox.value?.querySelector('.ch.cur')
  const input = inputEl.value
  if (!cur || !input) return
  // getBoundingClientRect 已计入 textBox 的 scrollTop，直接转换到 outer 坐标
  const curRect = cur.getBoundingClientRect()
  const outerEl = input.parentElement
  if (!outerEl) return
  const outerRect = outerEl.getBoundingClientRect()
  input.style.left = (curRect.left - outerRect.left) + 'px'
  input.style.top = (curRect.top - outerRect.top) + 'px'
  input.style.width = Math.max(curRect.width, 4) + 'px'
  input.style.height = Math.max(curRect.height, 4) + 'px'
}

watch(pos, () => nextTick(() => {
  const cur = textBox.value?.querySelector('.ch.cur')
  const box = textBox.value
  if (!cur || !box) return
  // offsetTop 是相对于容器顶部边框的绝对位置，不受滚动影响，直接计算目标 scrollTop
  // 保持光标在可视区 30% 处，下方始终有 70% 空间预览后续内容
  box.scrollTop = Math.max(0, cur.offsetTop - Math.floor(box.clientHeight * 0.30))
  // 滚动后再更新 input 位置，确保 getBoundingClientRect 已反映新的 scrollTop
  updateInputPos()
}))
onMounted(() => { reset(); if (props.autoFocus) focus(); nextTick(updateInputPos) })
const remainSec = computed(() => props.durationSec > 0 ? Math.max(0, props.durationSec - elapsed.value) : null)
const live = computed(() => stats())
const nextKey = computed(() => fullTarget.value[pos.value] || '')
function fmtTime(s) { const m = Math.floor(s / 60); return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}` }

// ---- 键盘显隐 & 拼音提示 ----
const isZh = computed(() => /[一-龥]/.test(props.text))

// 学生可在本地切换；教师通过 prop 变化时覆盖学生本地状态
const localPinyinVisible = ref(props.showPinyin)
watch(() => props.showPinyin, v => { localPinyinVisible.value = v })

function loadKbVisible() {
  const key = isZh.value ? 'kp_kb_zh' : 'kp_kb_en'
  const stored = localStorage.getItem(key)
  return stored !== null ? stored === 'true' : !isZh.value
}
const kbVisible = ref(loadKbVisible())
watch(isZh, () => { kbVisible.value = loadKbVisible() })
watch(kbVisible, v => {
  try { localStorage.setItem(isZh.value ? 'kp_kb_zh' : 'kp_kb_en', v) } catch {}
})

const ZH_RE = /[一-龥]/
const pinyinHints = computed(() => {
  if (!isZh.value || !props.showKeyboard) return []
  const t = fullTarget.value
  const hints = []
  for (let i = pos.value; i < t.length && hints.length < 4; i++) {
    const ch = t[i]
    if (ch === '\n') break
    hints.push({ ch, py: ZH_RE.test(ch) ? pinyin(ch, { toneType: 'symbol', type: 'string' }) : '' })
  }
  return hints
})
</script>

<template>
  <div class="engine" :class="{ dark: settings.isDark }" @click="focus"
    @paste="onTransfer" @drop="onTransfer" @dragover="onTransfer">
    <div class="statbar">
      <div class="stat" v-if="remainSec !== null"><span class="label">剩余时间</span><span class="val time">{{ fmtTime(remainSec) }}</span></div>
      <div class="stat" v-else><span class="label">用时</span><span class="val time">{{ fmtTime(elapsed) }}</span></div>
      <div class="stat"><span class="label">CPM</span><span class="val">{{ live.cpm }}</span></div>
      <div class="stat"><span class="label">WPM</span><span class="val">{{ live.wpm }}</span></div>
      <div class="stat"><span class="label">准确率</span><span class="val">{{ live.accuracy }}%</span></div>
      <div class="stat"><span class="label">错误</span><span class="val err">{{ live.errors }}</span></div>
      <div class="stat" v-if="loops"><span class="label">循环</span><span class="val">×{{ loops + 1 }}</span></div>
      <button v-if="allowPause && !finished" type="button" class="pause-toggle" :disabled="!started"
        @mousedown.prevent @click.stop="paused ? resume() : pause()">{{ paused ? '继续练习' : '暂停' }}</button>
    </div>
    <div v-if="paused" class="paused-note" role="status">练习已暂停，任务截止时间不变</div>

    <!-- 包装层：ghost-input 放在 textarea-wrap 的外部同级，防止 IME 触发内部滚动 -->
    <div v-show="!paused" class="textarea-outer">
      <div ref="textBox" class="textarea-wrap" :style="{ fontSize: settings.fontPx + 'px', fontFamily: settings.fontFamily, lineHeight: settings.lineHeight, ...(kbVisible && showKeyboard && !isZh ? { maxHeight: '26vh', minHeight: '80px', paddingBottom: '120px' } : {}) }">
        <span v-for="c in view" :key="c.idx" class="ch" :class="[c.state, { nl: c.nl }]">{{ c.ch }}</span>
        <div v-if="!focused && !finished" class="focus-hint">点击此处开始打字</div>
        <div v-if="composing && compBuffer" class="ime-buffer">{{ compBuffer }}</div>
      </div>
      <!-- ghost-input 与 textarea-wrap 同级，覆盖在上方捕获键盘事件，但不在滚动容器内 -->
      <input ref="inputEl" :disabled="paused" class="ghost-input" aria-label="打字输入区" autocomplete="off" autocapitalize="off" spellcheck="false"
        @beforeinput="onBeforeInput"
        @keydown="onKeydown" @input="onInput" @compositionstart="onCompStart" @compositionend="onCompEnd"
        @focus="focused = true" @blur="focused = false" />
    </div>
    <Transition name="meaning">
      <div v-if="flash && !paused" :key="flash.id" class="meaning-flash">
        <span class="mf-word">{{ flash.word }}</span><span class="mf-sep">·</span><span class="mf-meaning">{{ flash.meaning }}</span>
      </div>
    </Transition>

    <!-- 中文：拼音提示条居中，含学生本地开关 -->
    <template v-if="!paused && showKeyboard && isZh">
      <div v-if="localPinyinVisible && pinyinHints.length" class="py-bar">
        <div class="py-hints">
          <span v-for="(h, i) in pinyinHints" :key="i" class="py-hint">
            <span class="py-ch">{{ h.ch }}</span>
            <span class="py-py">{{ h.py }}</span>
          </span>
        </div>
        <button class="py-close" @click.stop="localPinyinVisible = false" title="隐藏拼音">×</button>
      </div>
      <div v-else class="py-reopen-bar">
        <button class="py-reopen-btn" @click.stop="localPinyinVisible = true">拼音提示 ∨</button>
      </div>
    </template>

    <!-- 英文/键位：折叠按钮 + 键盘 -->
    <template v-if="!paused && showKeyboard && !isZh">
      <div class="kb-bar">
        <div class="kb-spacer" />
        <button class="kb-toggle" @click.stop="kbVisible = !kbVisible">
          {{ kbVisible ? '收起键盘 ∧' : '展开键盘 ∨' }}
        </button>
      </div>
      <KeyboardView v-if="kbVisible" :active-key="nextKey" :error-keys="errorKeys" />
    </template>
  </div>
</template>

<style scoped>
.pause-toggle { margin-left:auto; cursor:pointer; font:inherit; color:var(--kp-primary); background:transparent; border:1px solid currentColor; padding:6px 16px; border-radius:8px; }
.pause-toggle:disabled { opacity:.5; cursor:default; }
.paused-note { padding:72px 12px; text-align:center; background:rgba(127,127,127,.08); border-radius:12px; }

.engine { user-select: none; }
.statbar { display: flex; gap: 24px; flex-wrap: wrap; padding: 12px 18px; border-radius: 12px;
  background: rgba(127,127,127,.08); margin-bottom: 16px; }
.stat { display: flex; flex-direction: column; align-items: center; min-width: 56px; }
.stat .label { font-size: 12px; opacity: .6; }
.stat .val { font-size: 22px; font-weight: 700; font-variant-numeric: tabular-nums; }
.stat .val.time { color: var(--kp-primary, #4F46E5); }
.stat .val.err { color: #ef4444; }
.textarea-wrap { position: relative; padding: 24px 28px 60vh; border-radius: 12px; min-height: 130px;
  max-height: 55vh; overflow-y: auto;
  background: rgba(255,255,255,.78); border: 2px solid rgba(127,127,127,.15); cursor: text;
  word-break: break-all; white-space: pre-wrap; }
.textarea-wrap.kb-open { max-height: 26vh; min-height: 80px; }
.dark .textarea-wrap { background: rgba(0,0,0,.35); }
.ch { opacity: .55; border-radius: 3px; transition: background .08s; }
.ch.ok { opacity: 1; color: #10b981; }
.ch.err { opacity: 1; color: #ef4444; background: rgba(239,68,68,.15); animation: shake .15s; }
.ch.cur { opacity: 1; background: var(--kp-primary, #4F46E5); color: #fff; animation: blink 1s infinite; }
.ch.nl { opacity: .3; }
@keyframes blink { 50% { filter: brightness(1.4); } }
@keyframes shake { 25% { transform: translateX(-2px); } 75% { transform: translateX(2px); } }
.textarea-outer { position: relative; }
/* ghost-input 跟随光标字符位置，让输入法候选框出现在正确位置 */
.ghost-input { position: absolute; opacity: 0; left: 0; top: 0; width: 4px; height: 24px; border: none; z-index: 1; pointer-events: none; }
.focus-hint { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  background: rgba(127,127,127,.25); backdrop-filter: blur(2px); border-radius: 12px;
  font-size: 16px; font-weight: 600; pointer-events: none; z-index: 2; }
.ime-buffer { position: absolute; bottom: -34px; left: 12px; padding: 2px 10px; border-radius: 6px;
  background: var(--kp-primary, #4F46E5); color: #fff; font-size: 14px; }
.meaning-flash { position: sticky; bottom: 8px; margin: 10px auto 0; width: fit-content;
  padding: 6px 18px; border-radius: 20px; font-size: 18px;
  background: linear-gradient(90deg, var(--kp-primary, #4F46E5), var(--kp-secondary, #7C3AED));
  color: #fff; box-shadow: 0 6px 18px rgba(79,70,229,.35); }
.mf-word { font-weight: 800; font-family: 'JetBrains Mono', monospace; }
.mf-sep { margin: 0 8px; opacity: .6; }
.mf-meaning { font-weight: 600; }
.meaning-enter-active { animation: mfpop .3s; }
.meaning-leave-active { transition: opacity .4s; }
.meaning-leave-to { opacity: 0; }
@keyframes mfpop { 0% { transform: translateY(12px) scale(.7); opacity: 0; } 100% { transform: none; opacity: 1; } }

/* 拼音提示条（中文模式，居中） */
.py-bar {
  display: flex;
  justify-content: center;
  margin: 12px 0 4px;
  padding: 10px 20px;
  border-radius: 12px;
  background: rgba(79,70,229,.07);
}
.dark .py-bar { background: rgba(79,70,229,.13); }
.py-hints { display: flex; align-items: flex-end; gap: 20px; justify-content: center; }
.py-hint { display: flex; flex-direction: column; align-items: center; gap: 5px; }
.py-ch { font-weight: 700; line-height: 1; }
.py-py { font-weight: 500; letter-spacing: .04em; }

/* 关闭按钮 */
.py-close {
  position: absolute; right: 12px; top: 50%; transform: translateY(-50%);
  background: none; border: none; cursor: pointer; font-size: 18px; line-height: 1;
  color: inherit; opacity: .3; padding: 4px 6px; border-radius: 4px;
  transition: opacity .15s;
}
.py-close:hover { opacity: .75; }
.py-bar { position: relative; }

/* 重新展开条 */
.py-reopen-bar { display: flex; justify-content: center; margin: 10px 0 4px; }
.py-reopen-btn { background: none; border: none; cursor: pointer; font-size: 12px;
  color: inherit; opacity: .4; padding: 4px 12px; border-radius: 20px;
  transition: opacity .15s; }
.py-reopen-btn:hover { opacity: .8; }

/* 当前字：主色胶囊 */
.py-hint:nth-child(1) .py-ch {
  font-size: 30px;
  background: var(--kp-primary, #4F46E5);
  color: #fff;
  padding: 5px 14px 6px;
  border-radius: 9px;
}
.py-hint:nth-child(1) .py-py { font-size: 15px; font-weight: 600; color: var(--kp-primary, #4F46E5); }

/* 后续字梯度淡出 */
.py-hint:nth-child(2) { opacity: .58; }
.py-hint:nth-child(2) .py-ch { font-size: 22px; }
.py-hint:nth-child(2) .py-py { font-size: 13px; }

.py-hint:nth-child(3) { opacity: .36; }
.py-hint:nth-child(3) .py-ch { font-size: 19px; }
.py-hint:nth-child(3) .py-py { font-size: 12px; }

.py-hint:nth-child(4) { opacity: .2; }
.py-hint:nth-child(4) .py-ch { font-size: 16px; }
.py-hint:nth-child(4) .py-py { font-size: 11px; }

/* 英文模式键盘折叠条 */
.kb-bar { display: flex; align-items: center; margin: 8px 0 4px; }
.kb-spacer { flex: 1; }
.kb-toggle { padding: 4px 12px; border-radius: 20px; border: none;
  background: transparent; cursor: pointer; font-size: 12px; color: inherit; opacity: .5;
  transition: opacity .15s; }
.kb-toggle:hover { opacity: .85; }
</style>
