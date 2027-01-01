// 只取单个可见字符，不把原文或个人历史带入链接。
export function reviewKeys(counts) {
  return Object.entries(counts || {})
    .filter(([k, n]) => /^[a-z0-9\u3400-\u9fff\p{P}\p{S}]$/iu.test(k) && k.length === 1 && n > 0)
    .sort((a, b) => b[1] - a[1]).slice(0, 5).map(([key]) => key)
}
export function reviewDrill(keys) {
  const chinese = keys.every(k => /^[\u3400-\u9fff]$/.test(k))
  return {
    title: '易错键复练 · ' + keys.join(' '),
    lang: chinese ? 'zh' : keys.every(k => /^[a-z]$/i.test(k)) ? 'en' : 'mix',
    gen() {
      const groups = keys.map(k => k.repeat(4))
      for (let n = 0; n < 24; n++) {
        groups.push(Array.from({ length: 4 }, () => keys[Math.floor(Math.random() * keys.length)]).join(''))
      }
      return groups.join(chinese ? '' : ' ')
    },
  }
}
