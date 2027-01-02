<script setup>
import { computed, ref, watch, onMounted } from 'vue'
import { NButton, NEmpty, NInput, NModal, NPagination, NPopconfirm, NRadioButton, NRadioGroup, NSpin, NUpload, useMessage } from 'naive-ui'
import { useUserStore } from '../../stores/user'
import { supabase } from '../../lib/supabase'
import { GAME_WORDS, EN_MEANINGS } from '../../data/texts'
import { loadGlossary, gloss } from '../../lib/english'
import { inspectEntries, mergeEntries, parseEntries, planWordChanges } from '../../lib/wordEditor'
import { clearGameWordsCache } from '../../lib/gameWords'
import { fetchAllRows } from '../../lib/pagination'
import { parseXlsxRows } from '../../lib/zip'
import AdminToolbar from './AdminToolbar.vue'

const props = defineProps({ english: Boolean })
const message = useMessage()
const user = useUserStore()
const owner = user.user.id
const query = ref('')
const filter = ref('all')
const entries = ref([])
const busy = ref(false)
const failed = ref(false)
const uncertain = ref(false)
const dirty = ref(false)
const page = ref(1)
const raw = ref('')
const mode = ref('append')
const modal = ref(false)
const editing = ref(null)
const newIds = new Map()
let original = []
let saved = []
const checks = computed(() => inspectEntries(entries.value, props.english))
const filters = computed(() => [
  ['all', '全部词条'], ['duplicate', '重复项'], ...(props.english ? [['missing', '缺释义'], ['invalid','格式异常']] : []),
].map(([key,label]) => ({ key, label, count: checks.value.filter(r => key === 'all' || r[key]).length })))
const results = computed(() => checks.value.filter(r => (filter.value === 'all' || r[filter.value]) &&
  (r.word + ' ' + r.meaning).toLowerCase().includes(query.value.toLowerCase().trim())))
const preview = computed(() => parseEntries(raw.value, props.english))
const size = 16
watch([query,filter], () => { page.value = 1 })
watch(results, rows => { page.value = Math.min(page.value, Math.ceil(rows.length / size) || 1) })
function defaults() {
  return props.english ? Object.entries(EN_MEANINGS).map(([word, meaning]) => ({word,meaning})) : GAME_WORDS.zh.map(word => ({ word, meaning:'' }))
}
function replace(rows, changed = true) {
  entries.value = rows
  dirty.value = changed
  page.value = 1
  filter.value = 'all'
  query.value = ''
}
async function load() {
  busy.value = true
  try {
    if (props.english) {
      original = await fetchAllRows(() => supabase.from('words').select('id,word,meaning')
        .eq('owner_id', owner).order('created_at').order('id'))
      saved = original.length || !user.isSuper ? original.map(({word,meaning}) => ({word,meaning})) : defaults()
    } else {
      const { data, error } = await supabase.from('app_config').select('value').eq('key','game_words').maybeSingle()
      if (error) throw error
      saved = (data?.value?.zh || GAME_WORDS.zh).map(word => ({word, meaning:''}))
    }
    replace(saved.slice(), false)
    failed.value = uncertain.value = false
    newIds.clear()
  } catch { failed.value = true }
  finally { busy.value = false }
}
onMounted(load)
async function fillMissing() {
  const missing = checks.value.filter(r => r.missing && !r.invalid)
  busy.value = true
  try {
    await loadGlossary(missing.map(r => r.word))
    let count = 0
    for (const r of missing) {
      const meaning = gloss(r.word, EN_MEANINGS)
      if (!meaning) continue
      entries.value[r.index] = { word:r.word, meaning }
      count++
    }
    if (count) dirty.value = true
    message.info('已补全 ' + count + ' 项，仍缺 ' + (missing.length - count) + ' 项')
  } finally { busy.value = false }
}
function open(row) {
  editing.value = row?.index ?? null
  raw.value = row ? row.word + (props.english ? ',' + row.meaning : '') : ''
  mode.value = 'append'
  modal.value = true
}
function apply() {
  if (editing.value !== null) {
    if (preview.value.length !== 1) return message.warning('单条编辑只能填写一行')
    entries.value[editing.value] = preview.value[0]
    dirty.value = true
  } else {
    if (!preview.value.length) return message.warning('没有可导入的词条')
    replace(mode.value === 'append' ? [...preview.value, ...entries.value] : preview.value)
  }
  modal.value = false
}
async function importWords({ file }) {
  try {
    const f = file.file
    raw.value = /\.xlsx$/i.test(f.name)
      ? (await parseXlsxRows(f)).map(r => props.english ? [r[0],r[1]].join(',') : r[0]).join('\n')
      : await f.text()
  } catch (e) { message.error('读取失败，' + e.message) }
}
function csvCell(text) {
  const safe = /^[=+@-]/.test(text) ? "'" + text : text
  return '"' + safe.replaceAll('"','""') + '"'
}
function download(template = false) {
  const lines = template ? '单词,中文释义\ncat,猫\ndog,狗\n' : entries.value.map(r =>
    props.english ? [r.word, r.meaning].map(csvCell).join(',') : r.word).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\uFEFF', lines], {type:'text/plain;charset=utf-8'}))
  a.download = template ? '词库模板.csv' : props.english ? '英文词库.csv' : '中文词库.txt'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
async function save() {
  if (busy.value || failed.value || user.user?.id !== owner || (!props.english && !user.isSuper)) return
  if (!entries.value.length) return message.warning('词库不能为空')
  for (const key of ['invalid','duplicate','missing']) {
    if (checks.value.some(row => row[key])) {
      query.value = ''
      filter.value = key
      return message.warning('请先处理已筛出的词条，再保存')
    }
  }
  busy.value = true
  try {
    if (props.english) {
      const {writes, removed} = planWordChanges(original, entries.value, owner, user.isSuper, newIds)
      if (writes.length) {
        const { error } = await supabase.from('words').upsert(writes)
        if (error) throw error
        original = [...new Map([...original,...writes].map(r => [r.id,r])).values()]
      }
      for (let i = 0; i < removed.length; i += 80) {
        const { error } = await supabase.from('words').delete().eq('owner_id',owner).in('id',removed.slice(i,i+80))
        if (error) throw error
      }
      const obsolete = new Set(removed)
      original = original.filter(r => !obsolete.has(r.id))
      newIds.clear()
    } else {
      const {error} = await supabase.from('app_config').upsert({key:'game_words', value:{ zh:entries.value.map(r => r.word) }, updated_at:new Date().toISOString()})
      if (error) throw error
    }
    uncertain.value = false
    saved = entries.value.slice()
    dirty.value = false
    message.success('已保存 ' + saved.length + ' 个词条')
  } catch (e) {
    uncertain.value = true
    message.error('保存未完成，请重试。' + e.message)
  }
  finally { clearGameWordsCache(); busy.value = false }
}
</script>
<template>
  <n-spin :show="busy">
    <div v-if="failed" role="alert">词库读取失败 <n-button @click="load">重试</n-button></div>
    <template v-else>
      <header>
        <img src="/brand/words.webp" alt="">
        <div><strong>{{ english ? '英文单词' : '中文词语' }}</strong>
          <small>{{ user.isSuper ? '全站共享' : '我的班级 · 与全站词库合并使用' }}{{ dirty ? ' · 有未保存的修改' : '' }}</small>
        </div>
        <n-button @click="download()" :disabled="!entries.length">导出词库</n-button>
        <n-button @click="open()">添加 / 批量导入</n-button>
        <n-popconfirm @positive-click="save">
          <template #trigger><n-button type="primary" :disabled="!dirty || busy">保存词库</n-button></template>
          确认将 {{ entries.length }} 条词条保存到{{ user.isSuper ? '全站' : '我的班级' }}词库？
        </n-popconfirm>
      </header>
      <AdminToolbar v-model="query" :placeholder="english ? '搜索单词或中文释义' : '搜索中文词语'" :count="'匹配 ' + results.length + ' 条'">
        <button v-for="f in filters" :key="f.key" class="pill" :aria-pressed="filter === f.key" @click="filter = f.key">{{ f.label }} {{ f.count }}</button>
        <template #actions>
          <n-button v-if="checks.some(r => r.duplicate)" size="small" @click="replace(mergeEntries(entries))">合并重复项</n-button>
          <n-button v-if="english && checks.some(r => r.missing)" size="small" @click="fillMissing">补全释义</n-button>
        </template>
      </AdminToolbar>
      <div class="entries">
        <article v-for="r in results.slice((page-1)*size, page*size)" :key="r.index" :class="{ warning:r.invalid || r.duplicate || r.missing }">
          <button class="edit" @click="open(r)" :title="'编辑 ' + r.word">
            <b>{{ r.word || '空词条' }}</b>
            <small v-if="english">{{ r.meaning || '待补充释义' }}</small>
          </button>
          <span>{{ r.invalid ? '格式' : r.duplicate ? '重复' : r.missing ? '缺释义' : '' }}</span>
          <n-popconfirm @positive-click="entries.splice(r.index,1); dirty = true">
            <template #trigger><n-button quaternary size="tiny" :aria-label="'移除 ' + r.word">✕</n-button></template>移除「{{ r.word }}」？
          </n-popconfirm>
        </article>
      </div>
      <n-empty v-if="!results.length" description="没有匹配的词条" />
      <footer>
        <n-popconfirm @positive-click="replace(defaults())"><template #trigger><n-button size="small">恢复内置词库</n-button></template>用内置词条替换当前列表？保存后生效。</n-popconfirm>
        <n-popconfirm v-if="uncertain" @positive-click="load">
          <template #trigger><n-button size="small">重新读取词库</n-button></template>
          上次保存可能只写入了部分词条，确定放弃本地修改并重新读取？
        </n-popconfirm>
        <n-button v-else-if="dirty" size="small" @click="replace(saved.slice(),false)">撤销全部修改</n-button>
        <n-pagination v-if="results.length > size" v-model:page="page" :page-size="size" :item-count="results.length" :page-slot="5" />
      </footer>
      <n-modal v-model:show="modal" preset="card" style="width:min(550px,94vw)" :title="editing === null ? '添加词条' : '编辑词条'">
        <div v-if="editing === null" class="import">
          <n-radio-group v-model:value="mode" size="small"><n-radio-button value="append">追加</n-radio-button><n-radio-button value="replace">替换全部</n-radio-button></n-radio-group>
          <n-upload style="width:auto" :show-file-list="false" accept=".xlsx,.csv,.txt" :custom-request="importWords"><n-button size="small">导入 Excel / CSV / TXT</n-button></n-upload>
          <n-button v-if="english" size="small" text @click="download(true)">下载模板</n-button>
        </div>
        <p>{{ english ? '每行输入一个单词和中文释义，用逗号或 Tab 分隔。' : '每行输入一个中文词语。' }}</p>
        <n-input v-model:value="raw" type="textarea" :rows="editing === null ? 8 : 2" :placeholder="english ? 'keyboard,键盘' : '键盘'" />
        <footer><span>已识别 {{ preview.length }} 条，保存词库后生效</span>
          <n-button type="primary" @click="apply">{{ mode === 'replace' ? '替换当前列表' : '确认添加或修改' }}</n-button>
        </footer>
      </n-modal>
    </template>
  </n-spin>
</template>
<style scoped>
header,footer,.import,article { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
header { background:linear-gradient(105deg,color-mix(in srgb,var(--kp-primary) 9%,transparent),var(--kp-subtle)); padding:15px 18px; border-radius:14px; margin-bottom:16px; }
header img { width:52px; height:52px; }
header div { margin-right:auto; }
strong { font-size:18px; color:var(--kp-text); }
small { display:block; color:var(--kp-muted); font-size:13px; margin-top:3px; }
.edit,.pill { font:inherit; cursor:pointer; color:var(--kp-text); border:0; }
.pill { border-radius:9px; background:var(--kp-subtle); padding:6px 12px; }
.pill[aria-pressed=true] { color:var(--kp-on-primary); background:var(--kp-primary); }
.entries { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,305px),1fr)); gap:10px; }
article { padding:0 10px 0 15px; border-radius:11px; border:1px solid var(--kp-line); flex-wrap:nowrap; }
article.warning { border-color:#eaa743; }
article:hover { background:var(--kp-subtle); border-color:var(--kp-primary); }
article span { color:#c78212; font-size:12px; }
.edit { background:none; padding:11px 0; text-align:left; flex:1; overflow-wrap:anywhere; }
.edit b { font-size:16px; }
footer { margin-top:16px; justify-content:space-between; }
.n-pagination { margin-left:auto; }
</style>
