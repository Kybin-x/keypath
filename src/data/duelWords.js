import { GAME_WORDS, EN_MEANINGS } from './texts'

// 对战双方共用固定词表。九宫格会在完全匹配时提交，词条之间不能有前缀关系。
const pairs = {
  tiger:'老虎',panda:'熊猫',horse:'马匹',lion:'狮子',mouse:'老鼠',sheep:'绵羊',
  whale:'鲸鱼',shark:'鲨鱼',zebra:'斑马',goose:'家鹅',koala:'考拉',camel:'骆驼',
  lake:'湖泊',river:'河流',beach:'海滩',ocean:'海洋',earth:'地球',isle:'小岛',
  grass:'青草',leaf:'树叶',stone:'石头',snow:'白雪',night:'夜晚',sky:'天空',
  apple:'苹果',peach:'桃子',lemon:'柠檬',grape:'葡萄',mango:'芒果',melon:'甜瓜',
  bread:'面包',milk:'牛奶',juice:'果汁',rice:'米饭',sugar:'食糖',cake:'蛋糕',
  book:'书本',paper:'纸张',desk:'书桌',chair:'椅子',class:'班级',music:'音乐',
  train:'火车',plane:'飞机',bike:'单车',road:'道路',wheel:'车轮',city:'城市',
  race:'竞赛',team:'团队',flag:'旗帜',prize:'奖品',score:'得分',match:'比赛',
  smile:'微笑',dance:'跳舞',read:'阅读',write:'书写',think:'思考',share:'分享',
}
export const meanings = {...EN_MEANINGS,...pairs}
export const duelWords = {
  en:Object.keys(meanings),
  zh:[...GAME_WORDS.zh,...Object.values(pairs)],
}
