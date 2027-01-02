// 词库：中文词语来自 app_config；英文单词（含释义）来自 words 表，按班级范围过滤
// 均以内置词库兜底
import { gloss, loadGlossary, normalize } from './english'
import { supabase, dbAvailable } from './supabase'
import { GAME_WORDS, EN_MEANINGS } from '../data/texts'

import { fetchAllRows } from './pagination'
let cache = null

export function getGameWords() {
  return cache ??= loadWords()
}

async function loadWords() {
  const bank = { zh: GAME_WORDS.zh, en: GAME_WORDS.en, letters: GAME_WORDS.letters, enMap: { __proto__: null, ...EN_MEANINGS } }
  try {
    if (!(await dbAvailable())) return bank
    // 中文词语（教师在后台配置）
    const { data: cfg } = await supabase.from('app_config').select('value').eq('key', 'game_words').maybeSingle()
    if (cfg?.value?.zh?.length) bank.zh = cfg.value.zh

    // 英文单词 + 释义：全站词 + 本班教师的词
    const { useUserStore } = await import('../stores/user')
    const u = useUserStore()
    let classTeacherId = null
    if (u.user?.class_id) {
      const { data: cls } = await supabase.from('classes').select('teacher_id').eq('id', u.user.class_id).maybeSingle()
      classTeacherId = cls?.teacher_id || null
    }
    const rows = await fetchAllRows(() => supabase.from('words').select('word, meaning, owner_id, is_global').order('created_at').order('id'))
    if (rows?.length) {
      const visible = rows.filter(r => r.is_global !== false || r.owner_id === u.user?.id || (classTeacherId && r.owner_id === classTeacherId))
      if (visible.length) {
        // 跨班联机可以单独选用全站词表，不能带入班级专属词条或释义。
        const globalRows = visible.filter(r=>r.is_global !== false)
        const enMap = { __proto__: null, ...EN_MEANINGS }
        for (const r of globalRows) if (r.meaning?.trim()) enMap[normalize(r.word)] = r.meaning.trim()
        bank.site = { en:globalRows.map(r=>r.word), enMap }
        bank.en = [...new Set(visible.map(r => r.word))]
        // 班级释义优先，缺少释义的词再查本地词典。
        for (const r of visible.sort((a,b) => Number(b.is_global) - Number(a.is_global))) {
          if (r.meaning?.trim()) bank.enMap[normalize(r.word)] = r.meaning.trim()
        }
        await loadGlossary([...bank.en.filter(w => !gloss(w, bank.enMap)), ...bank.site.en.filter(w=>!gloss(w,enMap))])
        for (const w of bank.en) bank.enMap[w] = gloss(w, bank.enMap)
        // 动态目标只选有释义的词，普通练习仍保留全部词库。
        const translated = bank.en.filter(w => bank.enMap[w])
        bank.arcade = translated.length ? translated : GAME_WORDS.en
      }
    }
  } catch { /* 内置词库兜底 */ }
  return bank
}

export function clearGameWordsCache() { cache = null }
