<script setup>
import { useGameAssignment, hitAccuracy, reachedGoal } from '../../lib/gameAssignment'

import { gameSettings } from '../../lib/gameConfig'
// 🌊 文字消消乐：文字块下落，打对消除，连击奖励，速度随关卡提升
import { ref, onBeforeUnmount } from 'vue'
import { NButton, NRadioGroup, NRadioButton, NSpace, useMessage } from 'naive-ui'
import { GAME_WORDS } from '../../data/texts'
import { selectedBank } from '../../lib/materials'
import MaterialPicker from '../../components/MaterialPicker.vue'
import { confetti } from '../../lib/confetti'
import { playFx } from '../../lib/sound'
import { saveLog } from '../../lib/records'
import GameShell from './GameShell.vue'

const { settings } = defineProps({ settings: { type: Object, default: () => gameSettings('crush') } })

const message = useMessage()
const state = ref('ready')
const mode = ref('en')
const score = ref(0)
const combo = ref(0)
const maxCombo = ref(0)
const level = ref(1)
const blocks = ref([])  // {id, word, typed, x, y, speed, hue}
const lives = ref(settings.lives)
const hits = ref(0)
const misses = ref(0)
const startedAt = ref(0)

let raf, spawnTimer, idSeq = 0
const W = ref(900), H = ref(540)
const arena = ref(null)
const WORDS = ref(GAME_WORDS)
const composing = ref(false)
const effects = ref([])
const comboFlash = ref(null)

function addEffect(fx, ttl) {
  const id = idSeq++
  effects.value.push({ id, ...fx })
  setTimeout(() => { effects.value = effects.value.filter(e => e.id !== id) }, ttl)
}
function crushFx(b, pts) {
  // 方块爆裂：在视口对应位置撒小礼花
  const pool = document.querySelector('.pool')
  if (pool) {
    const r = pool.getBoundingClientRect()
    confetti({ count: 14, spread: 0.4, x: (r.left + b.x) / window.innerWidth, y: (r.top + b.y) / window.innerHeight })
  }
  addEffect({ type: 'float', x: b.x, y: b.y - 12, text: `+${pts}`, cls: 'score' }, 900)
  const meaning = WORDS.value.enMap?.[b.word]
  if (mode.value === 'en' && meaning) {
    addEffect({ type: 'float', x: b.x, y: b.y + 20, text: `${b.word} · ${meaning}`, cls: 'meaning' }, 1500)
  }
}

function spawn() {
  const words = mode.value === 'letters' ? WORDS.value.letters : WORDS.value[mode.value]
  blocks.value.push({
    id: idSeq++, word: words[Math.floor(Math.random() * words.length)], typed: 0,
    x: 80 + Math.random() * (W.value - 160), y: -28,
    speed: settings.speed + (level.value - 1) * 0.1 + Math.random() * 0.15,
    hue: Math.floor(Math.random() * 360),
  })
}

const material=ref(null)
const bankError=ref('')
const loading = ref(false)
let disposed = false
async function start() {
  if (loading.value || state.value === 'playing') return
  loading.value = true
  bankError.value=''
  const bank = await selectedBank(material.value,mode.value,'crush')
  if (!bank) {
    bankError.value='当前词库没有符合条件的词条，请切换词库'
    loading.value=false
    return
  }
  loading.value = false
  if (disposed) return
  WORDS.value = { ...bank, en: bank.arcade || bank.en }
  W.value = Math.min(1200, Math.max(160, (document.querySelector('.shell')?.clientWidth || 940) - 8))
  H.value = Math.min(620, Math.max(460, Math.round(window.innerHeight * 0.58)))
  state.value = 'playing'
  score.value = 0; combo.value = 0; maxCombo.value = 0; level.value = 1; lives.value = settings.lives
  blocks.value = []; hits.value = 0; misses.value = 0
  startedAt.value = Date.now()
  spawnTimer = setInterval(spawn, 1710)
  loop()
  setTimeout(() => document.getElementById('crush-input')?.focus(), 50)
}

function loop() {
  raf = requestAnimationFrame(loop)
  for (const b of blocks.value) {
    b.y += b.speed
    if (b.y > H.value - 36) {
      blocks.value = blocks.value.filter(x => x.id !== b.id)
      lives.value--; combo.value = 0
      playFx('boom')
      if (lives.value <= 0) return gameOver()
    }
  }
}

// 中文输入法：拼音组词阶段不处理，上屏（compositionend）后才匹配
function onCompStart() { composing.value = true }
function onCompEnd(e) { composing.value = false; handleInput(e) }
function onInput(e) {
  if (composing.value) return
  handleInput(e)
}
function handleInput(e) {
  const v = e.target.value.toLowerCase()
  if (!v) return
  const sorted = [...blocks.value].sort((a, b) => b.y - a.y)
  const target = sorted.find(b => b.word.startsWith(v))
  if (target) {
    target.typed = v.length
    if (v === target.word) {
      blocks.value = blocks.value.filter(x => x.id !== target.id)
      combo.value++
      maxCombo.value = Math.max(maxCombo.value, combo.value)
      const bonus = combo.value >= 3 ? combo.value * 5 : 0
      const pts = target.word.length * 10 + bonus
      score.value += pts
      level.value = 1 + Math.floor(score.value / settings.levelStep)
      hits.value++
      crushFx(target, pts)
      if (reachedGoal(assignment, score.value, hits.value, misses.value)) return gameOver(true)
      playFx('pop')
      if (bonus) {
        comboFlash.value = { n: combo.value, id: idSeq++ }
        setTimeout(() => { if (comboFlash.value?.n === combo.value) comboFlash.value = null }, 900)
      }
      e.target.value = ''
      blocks.value.forEach(b => b.typed = 0)
    }
  } else {
    misses.value++; combo.value = 0
    e.target.value = ''
    blocks.value.forEach(b => b.typed = 0)
  }
}

async function gameOver(won = false) {
  cancelAnimationFrame(raf); clearInterval(spawnTimer)
  state.value = 'over'
  playFx(won ? 'win' : 'lose')
  const dur = (Date.now() - startedAt.value) / 1000
  const acc = hitAccuracy(hits.value,misses.value)
  if(assignment)return assignment.finish(score.value,{accuracy:acc,errors:misses.value,durationSec:dur})
  const { unlocked } = await saveLog({ kind: 'game', game: 'crush', result: { score: score.value, accuracy: acc, durationSec: dur, activeSec: dur } })
  unlocked.forEach(a => message.info(`${a.icon} 解锁成就：${a.title}`))
}
onBeforeUnmount(() => { disposed = true; cancelAnimationFrame(raf); clearInterval(spawnTimer) })
const assignment=useGameAssignment((g,row)=>{ material.value=row; mode.value=g.lang; start() },score)
</script>

<template>
  <GameShell :level="level" game="crush" title="文字消消乐 WordCrush" :score="score" :state="state"
    :extra="`❤️ ${lives} ｜ 连击 ×${combo}`" @restart="start">
    <template #setup>
      <n-space vertical align="center">
        <n-radio-group v-model:value="mode" :disabled="loading">
          <n-radio-button value="letters">字母</n-radio-button>
          <n-radio-button value="en">英文单词 / 短语</n-radio-button>
          <n-radio-button value="zh">中文词语</n-radio-button>
        </n-radio-group>
        <MaterialPicker v-model="material" :lang="mode" game="crush" :disabled="loading"/>
        <small v-if="bankError" role="alert">{{bankError}}</small>
        <p style="opacity:.6">打出方块上的内容消除它！连续消除 3 次以上触发连击奖励。</p>
        <n-button type="primary" size="large" :loading="loading" @click="start">开始游戏</n-button>
      </n-space>
    </template>
    <template #over>
      <p>最高连击 ×{{ maxCombo }}</p>
    </template>

    <div ref="arena" class="pool world-stage" :style="{ width: '100%', maxWidth: W + 'px', height: H + 'px' }">
      <div v-for="b in blocks" :key="b.id" class="block"
        :style="{ left: b.x + 'px', top: b.y + 'px', background: `hsl(${b.hue} 65% 36%)` }">
        <span class="done">{{ b.word.slice(0, b.typed) }}</span><span>{{ b.word.slice(b.typed) }}</span>
        <small v-if="mode === 'en'">{{ WORDS.enMap[b.word] }}</small>
      </div>
      <div v-for="fx in effects" :key="fx.id" class="float-fx" :class="fx.cls"
        :style="{ left: fx.x + 'px', top: fx.y + 'px' }">{{ fx.text }}</div>
      <div v-if="comboFlash" :key="comboFlash.id" class="combo-flash"><img src="/art/icons/crush.webp" alt="" width="66"> 连击 ×{{ comboFlash.n }}</div>
      <input id="crush-input" class="game-input" @paste.prevent @drop.prevent autocapitalize="off" spellcheck="false" autocomplete="off" @input="onInput"
        @compositionstart="onCompStart" @compositionend="onCompEnd" :placeholder="mode === 'zh' ? '可使用中文输入法' : '在此输入方块上的英文'" />
    </div>
  </GameShell>
</template>

<style scoped>
.pool { position: relative; margin: 0 auto; border-radius: 12px; overflow: hidden; max-width: 100%;
  background: url('/art/beach.webp') center / cover #e0f2fe; }
.block { width:max-content; text-align:center; max-width:154px; box-sizing:border-box; transform:translateX(-50%); overflow-wrap:anywhere; border-top:3px solid #fff6; position: absolute; padding: 6px 12px; border-radius: 10px; color: #fff; font-weight: 800;
  font-family: 'JetBrains Mono', monospace; box-shadow: 0 4px 10px rgba(0,0,0,.2); }
.block .done { color: #fde047; }
small { display:block; font:600 13px/1.4 sans-serif; color:#fff6c0; }
.game-input { position: absolute; bottom: 0; left: 0; width: 100%; border: none; padding: 8px 14px;
  font-size: 16px; background: rgba(255,255,255,.92); outline: none; font-family: 'JetBrains Mono', monospace; }
.float-fx { position: absolute; transform: translateX(-50%); z-index: 3; pointer-events: none;
  animation: floatup 1.4s ease-out forwards; white-space: nowrap; }
.float-fx.score { color: #ea580c; font-weight: 900; font-size: 20px; text-shadow: 0 1px 4px rgba(255,255,255,.8); }
.float-fx.meaning { background: rgba(255,255,255,.95); color: #4338ca; font-weight: 700; font-size: 15px;
  padding: 3px 12px; border-radius: 14px; box-shadow: 0 2px 10px rgba(0,0,0,.2); }
@keyframes floatup { 0% { opacity: 0; margin-top: 6px; } 15% { opacity: 1; margin-top: 0; }
  80% { opacity: 1; } 100% { opacity: 0; margin-top: -34px; } }
.combo-flash img { vertical-align:middle; }
.combo-flash { white-space:nowrap; position: absolute; left: 50%; top: 36%; transform: translate(-50%, -50%);
  font-size: clamp(22px,4vw,44px); font-weight: 900; color: #f59e0b; -webkit-text-stroke: 2px #fff;
  z-index: 4; pointer-events: none; animation: comboPop .9s ease-out forwards; }
@keyframes comboPop { 0% { transform: translate(-50%,-50%) scale(.3); opacity: 0; }
  30% { transform: translate(-50%,-50%) scale(1.25); opacity: 1; }
  60% { transform: translate(-50%,-50%) scale(1); }
  100% { transform: translate(-50%,-50%) scale(1.1); opacity: 0; } }
</style>
