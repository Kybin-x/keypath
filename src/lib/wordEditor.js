import { normalize } from './english'

const unquote = value => value.trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"')
export function parseEntries(raw, english) {
  const rows = []
  for (const line of raw.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!line.trim()) continue
    const sep = english ? line.search(/[,，\t]/) : -1
    const word = unquote(sep < 0 ? line : line.slice(0, sep))
    const meaning = sep < 0 ? '' : unquote(line.slice(sep + 1))
    if (!rows.length && english && /^(单词|word)$/i.test(word) && /^(中文释义|释义|meaning|translation)$/i.test(meaning)) continue
    rows.push({ word, meaning })
  }
  return rows
}

export function inspectEntries(entries, english) {
  const counts = new Map()
  const rows = entries.map(({word, meaning}, index) => {
    const key = normalize(word)
    counts.set(key, (counts.get(key) || 0) + 1)
    return { index, key, word, meaning, invalid: !key || (english && !/^[a-z]+(?:[' -][a-z]+)*$/.test(key)), missing: english && !meaning.trim() }
  })
  for (const row of rows) row.duplicate = counts.get(row.key) > 1
  return rows
}

// 合并时保留第一个拼法和所有不同的释义。
export function mergeEntries(entries) {
  const groups = new Map()
  for (const {word, meaning} of entries) {
    const key = normalize(word)
    if (!groups.has(key)) groups.set(key, { word, meanings: new Set() })
    if (meaning) groups.get(key).meanings.add(meaning)
  }
  return [...groups.values()].map(g => ({ word: g.word, meaning: [...g.meanings].join('；') }))
}

export function planWordChanges(original, entries, owner, global, newIds) {
  const available = new Map()
  for (const row of original) available.set(normalize(row.word), row)
  const keep = new Set(), writes = []
  for (const {word, meaning} of entries) {
    const key = normalize(word)
    const old = available.get(key)
    if (old) keep.add(old.id)
    if (old?.word === word && old.meaning === meaning) continue
    if (!old && !newIds.has(key)) newIds.set(key, crypto.randomUUID())
    writes.push({ id: old?.id || newIds.get(key), word, meaning, owner_id: owner, is_global: global })
  }
  return { writes, removed: original.filter(r => !keep.has(r.id)).map(r => r.id) }
}
