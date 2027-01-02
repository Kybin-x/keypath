// 角色技能只由已确认的正确答案驱动，主客端共用同一份结算状态。
export const fighters = [
  { name:'霜翼猫', color:'#3dd9ff', skill:'冰晶护盾', desc:'22 点伤害，获得 6 点护盾', damage:22 },
  { name:'赤焰狐', color:'#ff8946', skill:'烈焰连击', desc:'集中爆发，造成 28 点伤害', damage:28 },
  { name:'青竹熊', color:'#59e6b5', skill:'竹风回春', desc:'18 点伤害，回复 10 点体力', damage:18 },
  { name:'月影兔', color:'#cf92ff', skill:'弦月穿盾', desc:'26 点伤害，无视对方护盾', damage:26 },
  { name:'雷霆虎', color:'#ffdd40', skill:'蓄雷重击', desc:'20 点伤害，下一次普攻额外造成 8 点伤害', damage:20 },
  { name:'星羽松鼠', color:'#ff74b2', skill:'流星追击', desc:'24 点伤害，对手体力不超过一半时追加 8 点', damage:24 },
]
export const scenes = [
  { name:'星云之巅', art:'galaxy', glow:'#be8cff' },
  { name:'月光秘境', art:'meadow', glow:'#55ffd0' },
  { name:'珊瑚王国', art:'lagoon', glow:'#51dfff' },
  { name:'晴空海岸', art:'beach', glow:'#ffdb65' },
  { name:'翡翠森林', art:'grass', glow:'#b3ff72' },
]
export const sceneIndex = (game, level=1, start) =>
  ((start ?? ({tug:3,flags:1,space:0,crush:2,bomb:1,mole:4,reef:2,garden:1,race:3,quest:1}[game] ?? 0))+level-1)%scenes.length
export const heroIndex = id => Number.isInteger(id) && fighters[id] ? id : 0
export const botDelay = level => [1.25,1,.8,.74,.68][level-1] ?? .68

export function prepareFighters(r) {
  const [left,right] = r.players
  if (r.campaign) right.hero = (left.hero+r.level)%fighters.length
  for (const p of r.players) {
    p.maxHp = r.campaign && p===right ? 32+20*r.level : 100
    p.hp = p.maxHp
    p.shield = 0
    p.bonus = 0
    p.charge = 0
  }
}
export function initArcade(r) {
  r.campaign = r.players[1].key==='bot'
  r.level = 1
  prepareFighters(r)
}
export function strike(r, p, now) {
  const target = r.players[1-p.team]
  const hero = fighters[p.hero]
  p.charge = (p.charge+1)%4
  const special = p.charge===0
  const chase = special && p.hero===5 && target.hp*2<=target.maxHp
  const thunder = p.bonus>0
  const hit = special ? hero.damage+(chase ? 8 : 0) : 10+p.bonus
  p.bonus = special && p.hero===4 ? 8 : 0
  const absorbed = special && p.hero===3 ? 0 : Math.min(hit,target.shield)
  const damage = Math.min(hit-absorbed,target.hp)
  target.shield -= absorbed
  target.hp -= damage
  if (special && p.hero===0) p.shield = 6
  if (special && p.hero===2) p.hp = Math.min(p.maxHp,p.hp+10)
  const ko = !target.hp
  const value = 1 + Number(special) + (ko ? 3 : 0)
  p.points += value
  r.last = {targetHero:target.hero,key:p.key,side:p.team,hero:p.hero,special,ko,damage,value,chase,thunder,
    title:ko ? '绝杀' : special ? hero.skill : thunder ? '雷电追加' : '普攻'}
  if (!ko) return
  if (r.campaign && p.team===0 && r.level<r.rounds) {
    r.level++
    prepareFighters(r)
    return
  }
  return {winner:p.team,reason:r.campaign && p.team===0 ? (r.rounds===5?'五关全胜':'三关全胜') : '绝杀',at:now}
}
export function timeOut(r) {
  const diff = r.players[0].hp-r.players[1].hp
  const winner = r.campaign ? 1 : diff===0 ? null : diff>0 ? 0 : 1
  return {winner,reason:r.campaign ? '时间到，未通关' : '时间到',at:r.end}
}

// 传统游戏保持原有主题。每个世界按关卡推进切换地点或光照。
const paths = {
  reef:[['浅水珊瑚',2,0],['蓝鲸海沟',2,44],['紫晶深海',2,84],['海底金城',2,158],['极光海渊',2,-42]],
  space:[['星云前哨',0,0],['翡翠星环',0,-94],['赤红星核',0,100],['冰蓝星海',0,-40]],
  orbit:[['晨星轨迹',0,-45],['月湖星图',1,0],['紫云星座',0,26],['银河极光',0,-90]],
  garden:[['月下花田',1,0],['萤光林地',4,30],['紫藤瀑布',1,60]],
  mole:[['森林营地',4,0],['月光山丘',1,0],['秋日草甸',4,-47]],
  race:[['海风赛道',3,0],['森林弯道',4,0],['星光终点',1,0]],
}
export function classicWorld(game,level) {
  const path = paths[game]
  if (!path) return scenes[sceneIndex(game,level)]
  const [name,index,hue] = path[(level-1)%path.length]
  return {...scenes[index],name,hue}
}
