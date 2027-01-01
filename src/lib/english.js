import { EN_MEANINGS } from '../data/texts'

// 低年级常用词、课文与电商用语优先使用适合课堂的解释。
const core = {
  ...EN_MEANINGS,
  a:'一个', an:'一个', the:'这；那（定冠词）', and:'和；并且', you:'你；你们', that:'那；那个', was:'是（过去式）',
  for:'为了；给', are:'是', with:'和；带有', his:'他的', they:'他们', this:'这；这个', have:'有', from:'从；来自',
  one:'一', had:'有（过去式）', word:'单词', but:'但是', not:'不', what:'什么', all:'全部', were:'是（过去式）',
  when:'什么时候；当……时', your:'你的；你们的', can:'能；可以', said:'说（过去式）', there:'那里', use:'使用',
  each:'每个', which:'哪一个', she:'她', how:'怎样', their:'他们的', time:'时间', will:'将要', way:'方法；道路',
  about:'关于；大约', many:'许多', then:'然后', them:'他们（宾格）', i:'我', am:'是', is:'是', it:'它',
  in:'在……里', of:'……的', to:'到；向', as:'作为；如同', at:'在', on:'在……上', we:'我们', he:'他',
  rises:'升起', east:'东方', sets:'落下；设置', west:'西方', every:'每一个', morning:'早晨', sky:'天空',
  turns:'变成；转动', dark:'黑暗的；深色的', bright:'明亮的', birds:'鸟（复数）', begin:'开始', sing:'唱歌',
  city:'城市', slowly:'慢慢地', wakes:'醒来；唤醒', up:'向上', new:'新的', day:'一天', always:'总是', brings:'带来',
  chances:'机会（复数）', learn:'学习', grow:'成长', golden:'金色的', shines:'闪耀', hall:'大厅', like:'像；喜欢',
  small:'小的', escape:'逃离', now:'现在', do:'做', look:'看', back:'向后；背部', order:'订单；下单',
  customer:'顾客', payment:'付款', delivery:'配送；交付', invoice:'发票', discount:'折扣', refund:'退款', product:'产品',
  price:'价格', market:'市场', brand:'品牌', supply:'供应', chain:'链条', 'supply chain':'供应链', warehouse:'仓库',
  logistics:'物流', service:'服务', quality:'质量', contract:'合同', negotiate:'协商；谈判', profit:'利润',
  "they're":'他们是', "that's":'那是', "isn't":'不是', "aren't":'不是', "doesn't":'不', "didn't":'没有',
  "won't":'将不会', "let's":'让我们', "i'll":'我将', "i've":'我已经', "he's":'他是', "she's":'她是',
  fox:'狐狸', jumps:'跳跃', brown:'棕色', lazy:'懒惰的', over:'越过；在……上方', love:'爱；喜爱',
  good:'好的；优秀的', books:'书籍', book:'书；预订', right:'正确的；右边', left:'左边；离开了', hello:'你好', world:'世界', school:'学校', teacher:'教师', student:'学生', keyboard:'键盘', typing:'打字', practice:'练习',
  apple:'苹果', banana:'香蕉', orange:'橙子；橙色', computer:'计算机', english:'英语', china:'中国', chinese:'中文；中国的',
  "don't":'不；不要', "can't":'不能', "i'm":'我是', "it's":'它是', "we're":'我们是', "you're":'你是；你们是',
}
const sentences = {
  'good morning': '早上好！',
  'how are you': '你好吗？',
  'i love you': '我爱你。',
  'the quick brown fox jumps over the lazy dog': '敏捷的棕色狐狸跳过了那只懒狗。',
  'the sun rises in the east and sets in the west': '太阳从东方升起，在西方落下。',
  'every morning the sky turns from dark blue to bright gold': '每天早晨，天空从深蓝色渐渐变成明亮的金色。',
  'birds begin to sing and the city slowly wakes up': '鸟儿开始歌唱，城市也慢慢苏醒。',
  'a new day always brings new chances to learn and to grow': '新的一天总会带来学习和成长的新机会。',
  'the golden key shines in the dark hall like a small sun': '金钥匙在昏暗的大厅里闪闪发光，像一颗小太阳。',
  'escape now run fast do not look back': '快逃，快跑，别回头！',
  'hello world': '你好，世界！',
}
export const normalize = s => s.trim().toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ')
export const sentenceMeaning = s => own(sentences, normalize(s).replace(/[.!?]+$/, ''))
const own = (map, key) => map && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : ''
const parts = {}
const pending = {}
export async function loadGlossary(words) {
  const letters = new Set()
  for (const value of words) {
    for (const word of normalize(value).match(/[a-z]+(?:'[a-z]+)*/g) || []) {
      if (!own(core, word) && !parts[word[0]]) letters.add(word[0])
    }
  }
  await Promise.all([...letters].map(letter => {
    if (!pending[letter]) {
      pending[letter] = fetch('/dictionary/' + letter + '.json')
        .then(r => { if (!r.ok) throw new Error(); return r.json() })
        .then(dict => { parts[letter] = dict })
        .catch(() => { delete pending[letter] })
    }
    return pending[letter]
  }))
}
export function gloss(value, map) {
  const word = normalize(value)
  const direct = own(map, value) || own(map, word) || own(core, word)
  if (direct) return direct
  if (/[- ]/.test(word)) {
    const meanings = word.split(/[- ]+/).filter(Boolean).map(w => gloss(w, map))
    return meanings.every(Boolean) ? meanings.join(' · ') : ''
  }
  const dictionary = parts[word[0]]
  const base = word.replace(/'s$/, '')
  return own(dictionary, word) || own(core, base) || own(dictionary, base) || ''
}

// 预先定位单词和句子，输入过程中只按光标二分查找。
export function englishTokens(text, map) {
  const phrases = new Map()
  for (const key of [...Object.keys(core), ...Object.keys(map || {})]) {
    if (!key.includes(' ')) continue
    const first = key.split(' ')[0]
    if (!phrases.has(first)) phrases.set(first, [])
    phrases.get(first).push(key)
  }
  const tokens = []
  for (const line of text.matchAll(/[^.!?。！？\n]+[.!?]*/g)) {
    const sentence = line[0].trim()
    for (const m of line[0].matchAll(/[a-z]+(?:['’-][a-z]+)*/gi)) {
      const start = line.index + m.index
      const prev = tokens[tokens.length - 1]
      if (prev && start < prev.start + prev.word.length) continue
      let word = m[0]
      for (const phrase of phrases.get(normalize(word)) || []) {
        const part = line[0].slice(m.index, m.index + phrase.length)
        if (part.length > word.length && normalize(part) === phrase && !/[a-z]/i.test(line[0][m.index + part.length] || '')) word = part
      }
      tokens.push({ start, word, sentence })
    }
  }
  return tokens
}
export function currentToken(tokens, pos) {
  let lo = 0, hi = tokens.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (tokens[mid].start <= pos) lo = mid + 1
    else hi = mid
  }
  const token = tokens[lo - 1]
  return token && pos <= token.start + token.word.length + 1 ? token : null
}
