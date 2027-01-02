// 中英文缩写、数字和标点常与汉字混排。只修正完全没有汉字的中文文稿。
// JS 与数据库使用同一组汉字范围，兼容扩展区和兼容汉字。
const han = '[〇\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u{20000}-\u{2FFFF}\u{30000}-\u{32FFF}]'
const hasHan = new RegExp(han,'u')
const latin = '[a-zA-Z]'
const hasLatin = new RegExp(latin)

export function textLanguage({ lang, content }) {
  if (lang !== 'zh' || !content?.trim() || hasHan.test(content)) return lang
  return hasLatin.test(content) ? 'en' : 'num'
}

export function checkedText(text) {
  const lang = textLanguage(text)
  return lang === text.lang ? text : { ...text, lang }
}

// 在现有文稿读取权限内检查正文。限每批 80 个不同编号，避免长 URL 和重复下载正文。
async function correctionsFor(db, ids) {
  const corrections = new Map()
  const unique = [...new Set(ids.filter(Boolean))]
  for (let i=0; i<unique.length; i+=80) {
    const batch = unique.slice(i,i+80)
    const query = () => db.from('texts').select('id').in('id',batch).not('content','match',han)
    const [english,symbols] = await Promise.all([
      query().filter('content','match',latin),
      query().not('content','match',latin),
    ])
    if (english.error || symbols.error) throw english.error || symbols.error
    for (const row of english.data) corrections.set(row.id,'en')
    for (const row of symbols.data) corrections.set(row.id,'num')
  }
  return corrections
}

export async function checkTaskLanguages(db,tasks) {
  const ids = tasks.filter(t => t.texts?.lang === 'zh').map(t => t.text_id)
  const corrections = await correctionsFor(db,ids)
  return tasks.map(t => {
    const lang = corrections.get(t.text_id)
    return lang ? { ...t, texts:{ ...t.texts,lang } } : t
  })
}

export function taskRecordLanguage(row, lang) {
  return row?.lang === 'zh' && lang && lang !== 'zh' ? { ...row, lang } : row
}

// 只在读取时纠正标签，不改原始记录。没有关联文稿的练习沿用保存时的语言。
export async function checkRecordLanguages(db, practice, submissions, tasks = []) {
  const taskTexts = new Map(tasks.map(t => [t.id,t.text_id]))
  const textId = r => r.text_id ?? r.tasks?.text_id ?? taskTexts.get(r.task_id)
  const needsCheck = r => r.lang === 'zh' && r.kind !== 'game'
  const ids = [...practice,...submissions].filter(needsCheck).map(textId)
  const corrections = await correctionsFor(db,ids)
  function correct(row) {
    const lang = needsCheck(row) && corrections.get(textId(row))
    return lang ? { ...row,lang } : row
  }
  return { practice:practice.map(correct), submissions:submissions.map(correct) }
}
