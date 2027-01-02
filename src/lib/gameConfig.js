// 管理表单和游戏共用一份规则，旧版的太空射击和赛跑配置保留原键名。
function field(key, label, initial, min, max, step = 1, unit = '') {
  return { key, label, initial, min, max, step, unit, precision: step < 1 ? 2 : 0 }
}
const duration = field('seconds', '每局时长', 60, 30, 180, 15, '秒')
const bot = field('interval', '电脑答题间隔', 4, 1, 10, 1, '秒')
export const gameFields = {
  arcade: [{...duration,initial:120},bot],
  tug: [duration,field('goal','获胜领先词数',5,2,15,1,'词'),bot],
  blitz: [duration,field('goal','获胜星数',8,3,30,1,'颗'),bot],
  flags: [duration,bot],
  space: [
    field('baseSpeed', '初始速度', 0.35, 0.1, 2, 0.05),
    field('speedIncrement', '每关速度增量', 0.12, 0, 1, 0.01),
    field('spawnBase', '基础生成间隔', 2000, 500, 5000, 100, '毫秒'),
    field('levelScoreStep', '升级积分', 100, 20, 500, 10, '分'),
    field('maxLives', '初始生命', 3, 1, 10, 1, '颗'),
  ],
  race: [field('slow', '陪练小键', 80, 10, 300, 10, 'CPM'), field('fast', '陪练阿途', 140, 10, 300, 10, 'CPM')],
  reef: [field('total', '集齐珍珠数', 8, 3, 15, 1, '颗'), field('hintCost', '每次提示扣分', 4, 0, 10, 1, '分')],
  garden: [duration, field('bonus', '连击加分上限', 20, 0, 40, 2, '分')],
  orbit: [field('stages', '关卡数量', 10, 3, 15, 1, '关'), field('lives', '容错次数', 3, 1, 6, 1, '次'), field('flash', '基础闪烁时长', 500, 400, 1000, 50, '毫秒')],
  mole: [duration, field('interval', '地鼠出现间隔', 700, 350, 1800, 50, '毫秒')],
  crush: [field('lives', '初始生命', 5, 1, 10, 1, '颗'), field('speed', '基础下落速度', 0.3, 0.1, 1, 0.05), field('levelStep', '升级积分', 150, 50, 500, 10, '分')],
  bomb: [field('burn', '引线消耗倍率', 1, 0.5, 2, 0.1, '倍'), field('refill', '过关补充引线', 35, 0, 100, 5, '%')],
  quest: [field('entry', '金钥匙速度', 60, 10, 200, 5, 'CPM'), field('final', '完美结局速度', 80, 10, 240, 5, 'CPM'), field('accuracy', '完美结局准确率', 95, 60, 100, 1, '%')],
}
export const configKey = id => id === 'space' ? 'spaceType' : id
export function gameSettings(id, config) {
  const stored = config?.[configKey(id)]
  const values = {}
  for (const f of gameFields[id]) {
    const n = stored?.[f.key]
    values[f.key] = Number.isFinite(n) && n >= f.min && n <= f.max && (f.precision || Number.isInteger(n)) ? n : f.initial
  }
  if (id === 'race') values.textId = config?.racePinnedTextId || null
  return values
}
export function mergeGame(config, id, values) {
  const { textId, ...fields } = values
  const key = configKey(id)
  return { ...config, [key]: { ...config?.[key], ...fields }, ...(id === 'race' ? { racePinnedTextId: textId || null } : {}) }
}

// 只替换难度相关参数，保留教师指定的竞速文稿。
const presets = {
  arcade: { easy:{seconds:180,interval:6}, hard:{seconds:90,interval:2} },
  tug: { easy:{seconds:90, goal:3, interval:7}, hard:{seconds:45,goal:7,interval:2} },
  blitz: { easy:{seconds:90,goal:5,interval:7}, hard:{seconds:45,goal:12,interval:2} },
  flags: { easy:{seconds:90,interval:7}, hard:{seconds:30,interval:2} },
  space: {
    easy: { baseSpeed:0.15, speedIncrement:0.02, spawnBase:4500, levelScoreStep:100, maxLives:5 },
    hard: { baseSpeed:0.55, speedIncrement:0.16, spawnBase:1500, levelScoreStep:80, maxLives:2 },
  },
  race: { easy:{slow:40, fast:70}, hard:{slow:130, fast:200} },
  reef: { easy:{total:5, hintCost:0}, hard:{total:12, hintCost:8} },
  garden: { easy:{seconds:45, bonus:10}, hard:{seconds:120, bonus:30} },
  orbit: { easy:{stages:5, lives:5, flash:750}, hard:{stages:15, lives:2, flash:400} },
  mole: { easy:{seconds:45, interval:1200}, hard:{seconds:90, interval:450} },
  crush: { easy:{lives:8, speed:0.2, levelStep:250}, hard:{lives:3, speed:0.5, levelStep:100} },
  bomb: { easy:{burn:0.7, refill:50}, hard:{burn:1.4, refill:20} },
  quest: { easy:{entry:35, final:50, accuracy:85}, hard:{entry:90, final:110, accuracy:98} },
}
export function gamePreset(id, level, current) {
  return { ...gameSettings(id), ...presets[id][level], ...(id === 'race' ? { textId:current.textId } : {}) }
}
