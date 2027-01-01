import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { GAME_WORDS, LOCAL_TEXTS } from '../src/data/texts'
import { englishTokens, currentToken, gloss, loadGlossary, sentenceMeaning } from '../src/lib/english'

it('内置单词、课文、冒险句子有中文释义', () => {
  for (const word of GAME_WORDS.en) expect(gloss(word)).toMatch(/[一-龥]/)
  const texts = LOCAL_TEXTS.filter(t => t.lang === 'en').map(t => t.content)
  texts.push('The golden key shines in the dark hall like a small sun', 'escape now run fast do not look back')
  for (const text of texts) {
    for (const {word, sentence} of englishTokens(text)) {
      expect(gloss(word), word).toMatch(/[一-龥]/)
      if (!text.startsWith('the and you')) expect(sentenceMeaning(sentence), sentence).toBeTruthy()
    }
  }
})
it('带标点的混排、缩写和老师提供的多词短语均对应正确光标位置', () => {
  const map = { 'good morning':'早安', world:'世界各地' }
  const tokens = englishTokens("早。Good morning, WORLD! Don’t.", map)
  const at = i => gloss(currentToken(tokens,i).word, map)
  expect(currentToken(tokens,0)).toBeNull()
  expect(at(9)).toBe('早安')
  expect(at(16)).toBe('世界各地')
  expect(at(25)).toBe('不；不要')
  expect(sentenceMeaning('constructor')).toBe('')
})
it('按需查词只请求字典分片，同一字母仅下载一次', async () => {
  const fetch = vi.fn(async url => ({
    ok:true, json:async () => JSON.parse(readFileSync('public'+url,'utf8')),
  }))
  vi.stubGlobal('fetch', fetch)
  try {
    await Promise.all([loadGlossary(['beautiful','beautiful']),loadGlossary(['Beautiful'])])
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith('/dictionary/b.json')
    expect(gloss('Beautiful')).toContain('美丽')
    expect(gloss('beautiful',{beautiful:'漂亮'})).toBe('漂亮')
  } finally { vi.unstubAllGlobals() }
})
