<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { currentToken, englishTokens, gloss, loadGlossary, sentenceMeaning } from '../lib/english'
import { getGameWords } from '../lib/gameWords'
import { vProtectCopy } from '../lib/protectCopy'

const props = defineProps({ text: String, position: Number, meanings: Object })
const bank = shallowRef(null)
const meanings = computed(() => props.meanings || bank.value)
if (!props.meanings) getGameWords().then(words => { bank.value = words.enMap })
const tokens = computed(() => englishTokens(props.text, meanings.value))
const current = computed(() => currentToken(tokens.value, props.position))
const loading = ref(false)
watch(tokens, async (list, _, cleanup) => {
  let stale = false
  cleanup(() => { stale = true })
  loading.value = true
  await loadGlossary(new Set(list.map(t => t.word)))
  if (!stale) loading.value = false
}, { immediate: true })

// 仅使用设备上已安装的翻译模型，不上传文稿，也不主动下载模型。
const sentence = computed(() => current.value?.sentence || '')
const translation = ref('')
let translator, disposed = false
watch(sentence, async (s, _, cleanup) => {
  translation.value = sentenceMeaning(s)
  if (translation.value || props.meanings || !globalThis.Translator || !/^[a-z ,'"’!?-]+[.!?]$/i.test(s)) return
  const options = { sourceLanguage: 'en', targetLanguage: 'zh' }
  let stale = false
  cleanup(() => { stale = true })
  try {
    if (!translator) {
      if (await Translator.availability(options) !== 'available' || disposed) return
      translator ??= Translator.create(options)
    }
    const model = await translator
    if (stale || disposed) return
    const result = await model.translate(s)
    if (!stale) translation.value = result
  } catch { /* 保留词典释义 */ }
}, { immediate: true })
onBeforeUnmount(() => {
  disposed = true
  translator?.then(model => model.destroy()).catch(() => {})
})
</script>

<template>
  <div v-show="current" v-protect-copy class="english-hint">
    <template v-if="current">
      <b lang="en">{{ current.word }}</b>
      <span>{{ gloss(current.word, meanings) || (loading ? '查询中…' : '暂无释义') }}</span>
      <span v-if="translation" class="sentence">{{ translation }}</span>
    </template>
  </div>
</template>

<style scoped>
.english-hint { display:flex; align-items:baseline; flex-wrap:wrap; justify-content:center; gap:4px 14px; margin:10px 0; padding:9px 14px; border-radius:12px; background:var(--kp-surface,#fff); color:var(--kp-text,#162b49); border:1px solid var(--kp-line,#ddd); font-size:16px; overflow-wrap:anywhere; }
b { font:700 19px monospace; color:var(--kp-primary); }
.sentence { opacity:.8; font-size:14px; }
</style>
