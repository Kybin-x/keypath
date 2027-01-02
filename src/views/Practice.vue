<script setup>
import { checkedText, textLanguage } from '../lib/textLanguage'
import PageHeading from '../components/PageHeading.vue'
import { ref, computed, onMounted } from 'vue'
import {
  NCard, NTabs, NTabPane, NButton, NTag, NInput, NInputNumber, NModal, NSpace, NUpload,
  NRadioGroup, NRadioButton, useMessage, NEmpty,
} from 'naive-ui'
import { useUserStore } from '../stores/user'
import { supabase } from '../lib/supabase'
import { useRoute } from 'vue-router'
import { reviewKeys, reviewDrill } from '../lib/review'
import { KEY_DRILLS, LOCAL_TEXTS } from '../data/texts'
import KeyDrills from '../components/KeyDrills.vue'
import MaterialPicker from '../components/MaterialPicker.vue'
import { isList,loadLibrary,readMaterial,saveMaterial,selectedBank } from '../lib/materials'
import { getGameWords } from '../lib/gameWords'
import { saveLog } from '../lib/records'
import TypingEngine from '../components/TypingEngine.vue'
import ResultCard from '../components/ResultCard.vue'

const message = useMessage()
const user = useUserStore()

const phase = ref('pick')        // pick | typing | result
const texts = ref([])
const myTexts = ref([])
const langFilter = ref('all')
const duration = ref(60)
const current = ref(null)        // {title, content, id?}
const result = ref(null)
const unlocked = ref([])
const logState = ref('')
const route = useRoute()
const mistakes = computed(() => reviewKeys(result.value?.errorKeys))
function review(keys) {
  if (keys.length) startDrill(reviewDrill(keys))
}
onMounted(() => {
  if (route.query.drill === 'home') startDrill(KEY_DRILLS.find(d => d.key === 'home'))
  if (route.query.drill === 'review' && user.isLogin && history.state?.reviewUser === user.user.id) {
    review(reviewKeys(history.state.reviewCounts))
  }
})
const lastResult = ref(null)
const engine = ref(null)

const DURATIONS = [
  { label: '1 分钟', value: 60 }, { label: '3 分钟', value: 180 },
  { label: '5 分钟', value: 300 }, { label: '10 分钟', value: 600 },
  { label: '不限时', value: 0 }, { label: '自定义', value: -1 },
]
const customMin = ref(2)
const effectiveDuration = computed(() => duration.value === -1 ? Math.max(1, customMin.value || 1) * 60 : duration.value)

onMounted(loadTexts)
async function loadTexts() {
  try {
    const data=await loadLibrary(user.user?.id)
    texts.value=data.filter(t=>!t.mine)
    myTexts.value=data.filter(t=>t.mine && !isList(t))
  } catch { texts.value=LOCAL_TEXTS }
}

const catFilter = ref('all')
const categories = computed(() => [...new Set(texts.value.map(t => t.category).filter(Boolean))])
const filteredTexts = computed(() => texts.value
  .filter(t => langFilter.value === 'all' || t.lang === langFilter.value)
  .filter(t => catFilter.value === 'all' || t.category === catFilter.value))

function startDrill(d) {
  // 键位练习语言归类：数字/符号类不计入速度成就，字母类按英文轨
  const lang = ['numbers', 'symbols', 'numsym', 'symcombo'].includes(d.key) ? 'num' : 'en'
  current.value = { title: d.title, content: d.gen(), id: null, isDrill: true, drill: d, lang: d.lang || lang }
  phase.value = 'typing'
}
function startText(t) {
  current.value = { title: t.title, content: t.content, id: t.temporary ? null : t.id, lang: textLanguage(t) }
  phase.value = 'typing'
}

// ---- 单词练习（同步显示中文释义） ----
const wordMaterial=ref(null)
const wordLang = ref('en')         // en | zh
const wordCount = ref(20)
const wordCustomCount = ref(20)
const wordStats = ref({ enTotal: 0, zhTotal: 0 })
async function loadWordStats() {
  const wb = await getGameWords()
  wordStats.value = { enTotal: wb.en.length, zhTotal: wb.zh.length }
}
onMounted(loadWordStats)
async function startWords() {
  const wb=await selectedBank(wordMaterial.value,wordLang.value,'practice')
  if(!wb)return message.warning('请换一份词库')
  const count = wordCount.value === -1 ? wordCustomCount.value : wordCount.value
  if (wordLang.value === 'zh') {
    const list = [...wb.zh].sort(() => Math.random() - 0.5).slice(0, count === 0 ? wb.zh.length : count)
    current.value = {
      title: `中文词语练习（${list.length} 词）`, id: null,
      content: list.join(' '), meanings: null,
      isWords: true, lang: 'zh',
    }
  } else {
    const list = [...wb.en].sort(() => Math.random() - 0.5).slice(0, count === 0 ? wb.en.length : count)
    current.value = {
      title: `英文词汇练习（${list.length} 词）`, id: null,
      content: list.join(' '), meanings: wb.enMap,
      isWords: true, lang: 'en',
    }
  }
  phase.value = 'typing'
}

async function onFinish(r) {
  result.value = r
  phase.value = 'result'
  unlocked.value = []
  if (r.usedTransfer) {
    lastResult.value = null
    logState.value = 'assisted'
    return
  }
  logState.value = user.isLogin ? 'saving' : ''
  // 共享机房的账号之间不互相比较成绩，缓存异常也不影响提交。
  const key = 'kp_last_practice:' + (user.user?.id || 'guest') + ':' + current.value.lang
  try {
    lastResult.value = JSON.parse(localStorage.getItem(key) || 'null')
    localStorage.setItem(key, JSON.stringify({ cpm: r.cpm, wpm: r.wpm, accuracy: r.accuracy }))
  } catch { lastResult.value = null }
  if (user.isLogin) {
    const attempt = result.value
    const { saved, unlocked: list } = await saveLog({ kind: 'practice', textId: current.value.id, result: r, lang: current.value.lang || '' })
      .catch(() => ({ saved: false, unlocked: [] }))
    if (result.value !== attempt) return
    logState.value = saved ? 'saved' : 'failed'
    unlocked.value = list
  }
}

function retry() {
  if (current.value.isDrill) current.value = { ...current.value, content: current.value.drill.gen() }
  if (current.value.isWords) return startWords()
  result.value = null
  phase.value = 'typing'
}

// ---- 自定义文稿 ----
const showCustom = ref(false)
const customTitle = ref('')
const customContent = ref('')
const customLang = ref('zh')

async function readFile({ file, onFinish, onError }) {
  try {
    customContent.value = await readMaterial(file.file, false)
    customTitle.value ||= file.name.replace(/\.[^.]+$/, '')
    onFinish()
  } catch (e) {
    message.error(e.message || '解析失败，请将内容粘贴到文本框')
    onError()
  }
}

const savingText = ref(false)
async function saveCustom(andStart) {
  if (savingText.value) return
  if (!customContent.value.trim()) return message.warning('请输入文稿内容')
  const t = checkedText({ title: customTitle.value.trim() || '自定义文稿', content: customContent.value.trim(), lang: customLang.value, kind: 'text' })
  if (t.lang !== customLang.value) message.info('正文没有汉字，已按实际内容调整文稿语言')
  const owner = user.user?.id
  savingText.value = true
  try {
    const row = await saveMaterial(t, owner)
    if (owner !== user.user?.id) return
    myTexts.value.unshift(row)
    message.success(row.temporary ? '本页临时使用，登录后可长期保存' : '已保存到个人文稿库')
    showCustom.value = false
    customContent.value = customTitle.value = ''
    if (andStart) startText(row)
  } catch (e) { message.error(e.message) }
  finally { savingText.value = false }
}

async function deleteMyText(t) {
  if (!t.temporary) {
    const { data } = await supabase.from('texts').delete().eq('id', t.id)
      .eq('source','user').eq('owner_id',user.user.id).select('id')
    if (!data?.length) return message.error('删除失败，请重试')
  }
  myTexts.value = myTexts.value.filter(x => x.id !== t.id)
}

const LANG_TAG = { zh: ['中文', 'success'], en: ['英文', 'info'], num: ['数字符号', 'warning'], mix: ['混合', 'default'] }
const DIFF = ['', '初级', '中级', '高级']
</script>

<template>
  <div>
    <!-- 选择阶段 -->
    <div v-if="phase === 'pick'" class="picker">
      <PageHeading title="打字练习" art="coach">选择练习时长和内容，敲下第一个键开始计时。</PageHeading>
      <n-card size="small" class="time-panel">
        <div class="time-row">
          <strong>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>
            </svg>
            练习时长
          </strong>
          <div class="times" role="group" aria-label="练习时长">
            <button v-for="d in DURATIONS" :key="d.value" type="button" :aria-pressed="duration === d.value"
              @click="duration = d.value">{{ d.label }}</button>
          </div>
          <n-input-number v-if="duration === -1" v-model:value="customMin" :min="1" :max="120" style="width: 130px">
            <template #suffix>分钟</template>
          </n-input-number>
          <span class="time-hint">{{ effectiveDuration ? '计时结束前，练习内容会自动循环' : '打完即结束，也可以提前结束' }}</span>
        </div>
      </n-card>

      <n-card class="practice-panel" :content-style="{ padding: 'var(--panel-pad, 16px 24px 20px)' }">
      <n-tabs class="mode-tabs" type="line" size="large" justify-content="space-evenly" :pane-style="{ paddingTop: '18px' }">
        <n-tab-pane name="drill">
          <template #tab><img src="/brand/practice.webp" alt=""><span class="full-label">键位练习</span><span class="short-label">键位</span></template>
          <KeyDrills @start="startDrill" />
        </n-tab-pane>

        <n-tab-pane name="words">
          <template #tab><img src="/brand/words.webp" alt=""><span class="full-label">单词练习</span><span class="short-label">单词</span></template>
          <div class="word-practice-wrap">
            <!-- 语言选择 -->
            <div class="lang-row">
              <div class="lang-card" :class="{ active: wordLang === 'en' }" @click="wordLang = 'en'">
                <span class="lc-icon">Aa</span>
                <div class="lc-body">
                  <div class="lc-title">英文单词 / 短语</div>
                  <div class="lc-desc">同步显示中文释义</div>
                </div>
                <span class="lc-badge">{{ wordStats.enTotal }} 词</span>
              </div>
              <div class="lang-card" :class="{ active: wordLang === 'zh' }" @click="wordLang = 'zh'">
                <span class="lc-icon">文</span>
                <div class="lc-body">
                  <div class="lc-title">中文词语</div>
                  <div class="lc-desc">拼音输入法直接上屏</div>
                </div>
                <span class="lc-badge">{{ wordStats.zhTotal }} 词</span>
              </div>
            </div>

            <MaterialPicker v-model="wordMaterial" :lang="wordLang" game="practice"/>
            <!-- 数量 + 开始 -->
            <div class="count-row">
              <span class="count-label">练习数量</span>
              <div class="count-chips">
                <div v-for="opt in [{v:10,l:'10'},{v:20,l:'20'},{v:40,l:'40'},{v:0,l:'全部'}]"
                  :key="opt.v" class="count-chip" :class="{ active: wordCount === opt.v }"
                  @click="wordCount = opt.v">{{ opt.l }}</div>
                <div class="count-chip" :class="{ active: wordCount === -1 }" @click="wordCount = -1">自定义</div>
                <n-input-number v-if="wordCount === -1" v-model:value="wordCustomCount"
                  :min="1" :max="500" style="width:110px" size="small">
                  <template #suffix>词</template>
                </n-input-number>
              </div>
              <n-button type="primary" size="medium" @click="startWords" style="flex-shrink:0">
                开始练习 →
              </n-button>
            </div>
            <p class="word-hint">
              {{ wordLang === 'en' ? '输入时同步显示当前单词的中文释义。' : '可以使用网站词库，也可以上传自己的中文词语。' }}
            </p>
          </div>
        </n-tab-pane>

        <n-tab-pane name="text">
          <template #tab><img src="/brand/texts.webp" alt=""><span class="full-label">文稿练习</span><span class="short-label">文稿</span></template>
          <div class="text-filters">
            <n-radio-group v-model:value="langFilter" size="small">
              <n-radio-button value="all">全部</n-radio-button>
              <n-radio-button value="zh">中文</n-radio-button>
              <n-radio-button value="en">英文</n-radio-button>
              <n-radio-button value="num">数字符号</n-radio-button>
            </n-radio-group>
            <n-radio-group v-if="categories.length" v-model:value="catFilter" size="small">
              <n-radio-button value="all">全部分类</n-radio-button>
              <n-radio-button v-for="c in categories" :key="c" :value="c">{{ c }}</n-radio-button>
            </n-radio-group>
          </div>
          <div class="text-grid">
            <n-card v-for="t in filteredTexts" :key="t.id" size="small" hoverable @click="startText(t)" class="text-card">
              <div class="tc-title">{{ t.title }}</div>
              <div class="tc-preview">{{ t.content.slice(0, 60) }}…</div>
              <n-space size="small">
                <n-tag size="tiny" :type="LANG_TAG[t.lang]?.[1]" round>{{ LANG_TAG[t.lang]?.[0] }}</n-tag>
                <n-tag size="tiny" round>{{ DIFF[t.difficulty] || '初级' }}</n-tag>
                <n-tag v-if="t.category" size="tiny" round type="warning">{{ t.category }}</n-tag>
              </n-space>
            </n-card>
          </div>
        </n-tab-pane>

        <n-tab-pane name="mine">
          <template #tab><img src="/brand/custom.webp" alt=""><span class="full-label">自定义文稿</span><span class="short-label">自定义</span></template>
          <n-button type="primary" @click="showCustom = true" style="margin-bottom: 14px">＋ 新建 / 上传文稿</n-button>
          <div class="text-grid" v-if="myTexts.length">
            <n-card v-for="t in myTexts" :key="t.id" size="small" hoverable class="text-card">
              <div class="tc-title" @click="startText(t)">{{ t.title }}</div>
              <div class="tc-preview" @click="startText(t)">{{ t.content.slice(0, 60) }}…</div>
              <n-space justify="space-between">
                <n-button size="tiny" type="primary" @click="startText(t)">开始练习</n-button>
                <n-button size="tiny" quaternary type="error" @click="deleteMyText(t)">删除</n-button>
              </n-space>
            </n-card>
          </div>
          <n-empty v-else description="还没有自定义文稿，点击上方按钮创建" />
        </n-tab-pane>
      </n-tabs>
      </n-card>
    </div>

    <!-- 打字阶段 -->
    <template v-else-if="phase === 'typing'">
      <n-space justify="space-between" align="center" style="margin-bottom: 12px">
        <h2 style="margin:0">{{ current.title }}</h2>
        <n-space>
          <n-button size="small" @click="engine?.finish()" v-if="effectiveDuration === 0">提前结束</n-button>
          <n-button size="small" @click="phase = 'pick'">退出</n-button>
        </n-space>
      </n-space>
      <TypingEngine ref="engine" :text="current.content" :duration-sec="effectiveDuration" :loop="effectiveDuration > 0"
        :translate-english="!current.isDrill" :meanings="current.meanings || null" @finish="onFinish" />
    </template>

    <!-- 结果阶段 -->
    <template v-else>
      <div style="max-width: 560px; margin: 30px auto">
        <ResultCard :result="result" :unlocked="unlocked" :save-status="logState" :compare="lastResult" @retry="retry" @close="phase = 'pick'">
          <n-button v-if="mistakes.length" secondary type="primary" :disabled="logState === 'saving'" @click="review(mistakes)">
            复练易错键　{{ mistakes.join(' · ') }}
          </n-button>
        </ResultCard>
      </div>
    </template>

    <!-- 自定义文稿弹窗 -->
    <n-modal v-model:show="showCustom" preset="card" title="新建自定义文稿" style="max-width: 560px">
      <n-space vertical>
        <n-input v-model:value="customTitle" placeholder="文稿标题" />
        <n-radio-group v-model:value="customLang" size="small">
          <n-radio-button value="zh">中文</n-radio-button>
          <n-radio-button value="en">英文</n-radio-button>
          <n-radio-button value="num">数字符号</n-radio-button>
          <n-radio-button value="mix">混合</n-radio-button>
        </n-radio-group>
        <n-upload :show-file-list="false" accept=".txt,.docx" :custom-request="readFile">
          <n-button size="small">📂 上传 .txt / .docx 文件</n-button>
        </n-upload>
        <n-input v-model:value="customContent" type="textarea" :rows="8" placeholder="或直接粘贴文稿内容…" />
        <n-space justify="end">
          <n-button :disabled="savingText" @click="saveCustom(false)">{{user.isLogin?'仅保存':'本页暂存'}}</n-button>
          <n-button type="primary" :loading="savingText" @click="saveCustom(true)">{{user.isLogin?'保存并开始练习':'开始练习'}}</n-button>
        </n-space>
      </n-space>
    </n-modal>
  </div>
</template>

<style scoped>
.picker { container-type: inline-size; max-width: 1320px; margin-inline: auto; }
.mode-tabs :deep(.n-tabs-tab__label) { gap:10px; }
.mode-tabs :deep(.n-tabs-tab) { font-size:17px; }
.mode-tabs :deep(.n-tabs-tab__label img) { width:38px; height:38px; }
@container(max-width:760px) {
  .mode-tabs :deep(.n-tabs-tab__label) { flex-direction:column; gap:3px; }
  .mode-tabs :deep(.n-tabs-tab__label img) { width:28px; height:28px; }
}
.short-label { display: none; }
@container (max-width: 450px) {
  .short-label { display: inline; }
  .full-label { display: none; }
}
@media (max-height: 830px) {
  .picker .time-panel { margin-bottom: 10px; }
  .mode-tabs :deep(.n-tabs-tab) { padding-block:7px; }
  .practice-panel { --panel-pad: 4px 20px 14px; }
}
.time-panel, .practice-panel { border-radius: 14px; }
.time-panel { margin-bottom: 14px; }
.time-row, .time-row strong, .times, .text-filters { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.time-row { gap: 10px 18px; }
.time-row svg { color: var(--kp-primary); }
.time-hint { margin-left: auto; font-size: 13px; opacity: .7; }
.times { gap: 5px; }
.times button {
  background: rgba(127,127,150,.08); border: none; border-radius: 8px;
  font: inherit; font-weight: 500; color: inherit; padding: 6px 15px; cursor: pointer;
}
.times button:hover { box-shadow: inset 0 0 0 1px var(--kp-primary); }
.times button[aria-pressed=true] { background: var(--kp-primary); color: var(--kp-on-primary); }
.text-filters { margin-bottom: 14px; gap: 12px; }
.text-filters :deep(.n-radio-group) { display: flex; flex-wrap: wrap; row-gap: 6px; }
@container (max-width: 860px) {
  .time-hint { margin-left: 0; }
  .practice-panel { --panel-pad: 10px 14px 16px; }
}
@container (max-width: 640px) {
  .times { display: grid; grid-template-columns: repeat(3, 1fr); width: 100%; }
  .times button { padding-inline: 3px; }
  .lang-row { flex-direction: column; }
  .time-hint { font-size: 12px; }
  .mode-tabs :deep(.n-tabs-tab__label) { gap:2px; }
  .practice-panel :deep(.n-tabs-tab) { font-size: 14px; }
  .practice-panel :deep(.n-tabs-tab-pad) { width: clamp(9px, 4cqi, 16px); }
}
.text-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr)); gap: 14px; }
.text-card { cursor: pointer; overflow-wrap: anywhere; }
.tc-title { font-weight: 700; margin-bottom: 6px; }
.tc-preview { font-size: 12px; opacity: .6; margin-bottom: 8px; min-height: 32px; }
.word-practice-wrap { display: flex; flex-direction: column; gap: 14px; }
.lang-row { display: flex; gap: 12px; }
.lang-card { flex: 1; display: flex; align-items: center; gap: 12px; padding: 14px 18px;
  border-radius: 12px; border: 2px solid rgba(127,127,127,.15);
  background: rgba(127,127,127,.04); cursor: pointer; transition: all .18s; }
.lang-card:hover { border-color: var(--kp-primary); background: rgba(79,70,229,.04); }
.lang-card.active { border-color: var(--kp-primary); background: rgba(79,70,229,.07);
  box-shadow: 0 2px 14px rgba(79,70,229,.13); }
.lc-icon { font-size:23px; font-weight:700; border-radius:12px; background:var(--kp-surface); color:var(--kp-primary); padding:6px; min-width:46px; text-align:center; flex-shrink:0; }
.lc-body { flex: 1; }
.lc-title { font-weight: 700; font-size: 14px; }
.lc-desc { font-size: 12px; opacity: .5; margin-top: 2px; }
.lc-badge { flex-shrink: 0; padding: 3px 10px; border-radius: 20px; font-size: 12px;
  font-weight: 600; background: rgba(127,127,127,.12); color: inherit;
  transition: background .18s, color .18s; }
.lang-card.active .lc-badge { background: var(--kp-primary); color: #fff; }

.count-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 12px 16px; border-radius: 10px; background: rgba(127,127,127,.05); }
.count-label { font-size: 13px; font-weight: 600; opacity: .65; flex-shrink: 0; }
.count-chips { display: flex; gap: 6px; flex-wrap: wrap; flex: 1; }
.count-chip { padding: 5px 14px; border-radius: 20px; border: 1.5px solid rgba(127,127,127,.2);
  font-size: 13px; font-weight: 600; cursor: pointer; transition: all .15s;
  background: #fff; user-select: none; }
.dark .count-chip { background: rgba(255,255,255,.06); }
.count-chip:hover { border-color: var(--kp-primary); color: var(--kp-primary); }
.count-chip.active { border-color: var(--kp-primary); background: var(--kp-primary);
  color: #fff; box-shadow: 0 2px 6px rgba(79,70,229,.25); }
.word-hint { font-size: 12px; opacity: .45; margin: 0; }
</style>
