// 游戏大厅和排行榜使用同一套标识，旧记录保持可用。
export const games = [
  { id: 'arcade', cover: '/art/arcade.webp?v=team6', icon: '🥊', name: '萌宠擂台', skill: '同学 PK', desc: '词语或文章都能出招。单人连闯三关或五关，也能和同学打多局擂台。', color: '#7047d9', fresh: true },
  { id: 'tug', cover: '/art/tug.webp?v=team6', icon: '🪢', name: '萌宠拔河', skill: '同学 PK', desc: '打对一个词或一句话就拉一把，和队友一起把彩带拉过终点。', color: '#1675c2', fresh: true },
  { id: 'blitz', cover: '/art/blitz.webp?v=team6', icon: '⚡', name: '闪电抢星', skill: '同学 PK', desc: '全场抢答同一个词或同一句话，每四题出现一颗双倍金星。', color: '#7546d5', fresh: true },
  { id: 'flags', cover: '/art/flags.webp?v=team6', icon: '🚩', name: '九宫夺旗', skill: '同学 PK', desc: '三局两胜或五局三胜，每局换词换场景。打对词语插旗，横竖斜三旗连线赢一局。', color: '#00866d', fresh: true },
  { id: 'reef', icon: '🐚', name: '深海寻珠', skill: '词语', desc: '看中文拼英文，驾驶潜艇逐层下潜，挑战五层海域。', color: '#007c99' },
  { id: 'garden', icon: '🌷', name: '萤火花园', skill: '词语', desc: '用中英文词语点亮花田，连续拼对收获更多萤火。', color: '#078469' },
  { id: 'orbit', icon: '🌌', name: '星图记忆', skill: '键位', desc: '记住星星闪烁的顺序，用键盘连出星座。', color: '#7951cf' },
  { id: 'mole', icon: '🎯', name: '打地鼠', skill: '键位', desc: '敲出地鼠头顶的字母，练习快速找键。', color: '#c46b24' },
  { id: 'race', icon: '🏃', name: '赛跑竞速', skill: '竞速', desc: '选择文章或随机文稿，用打字速度和同学竞速。', color: '#3874d8' },
  { id: 'space', icon: '🚀', name: '太空射击', skill: '词语', desc: '输入字母或单词击落敌机，挑战更高关卡。', color: '#5764d5' },
  { id: 'crush', icon: '🌊', name: '文字消消乐', skill: '词语', desc: '消除下落的文字块，连续命中获得奖励。', color: '#098cb5' },
  { id: 'bomb', icon: '💣', name: '拆弹游戏', skill: '竞速', desc: '在引线燃尽前输入正确字符，越准越安全。', color: '#cc5360' },
  { id: 'quest', icon: '🐍', name: '文字冒险', skill: '文章', desc: '打字决定故事结局，或选择中英文文章，连续完成五章冒险。', color: '#388345' },
]
