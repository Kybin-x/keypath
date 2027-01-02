import { articles } from '../data/gameArticles'
import { prepareFighters, heroIndex, initArcade, strike, timeOut } from './arcade'
import { duelWords, meanings } from '../data/duelWords'

// 房间以双方已核对的资料索引同步题序，不传班级私有词库、文稿或输入过程。
export const duelCodes = { arcade:'A', tug:'T', blitz:'B', flags:'F' }
export const gameForCode = code => /^[ATBF]\d{5}$/.test(code)
  ? Object.keys(duelCodes).find(k => duelCodes[k] === code[0]) : null
export const teamName = i => ['蓝队','橙队'][i]
export const isTeam = game => game === 'tug' || game === 'flags'
export const capacity = game => game==='arcade' ? 2 : 6
export const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]
export const starValue = turn => turn % 4 === 3 ? 2 : 1

export function startIssue(game, count) {
  if (count < 2) return '等待同学加入'
  if (count > capacity(game)) return '房间最多容纳 '+capacity(game)+' 人'
  if (isTeam(game) && count % 2) return '两队人数需相同，再邀请一位同学吧'
  return ''
}

export function duelSeconds(settings,campaign=false) {
  const scale = settings.article ? 3 : 1
  return Math.round(settings.seconds*scale*(campaign && settings.rounds===5 ? 5/3 : 1))
}

// 本地资料不可枚举，广播和序列化快照时仅保留题序。
export function attachMaterial(match,material) {
  if(material) Object.defineProperty(match,'material',{value:material,configurable:true})
  return match
}
export function createDuel(game, players, lang, settings, start, id,material) {
  const article = game==='flags' ? null : material?.article || articles.find(a=>a.id===settings.article)
  const deck = article ? [] : (material?.entries || duelWords[lang]).map((_,i) => i)
  for (let i=deck.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1))
    ;[deck[i],deck[j]] = [deck[j],deck[i]]
  }
  const match = {
    article:article?.custom?'library':article?.id, scene:settings.scene, id, game, lang, start, goal:settings.goal,
    players:players.map(({key,name,hero},i) => ({key,name,hero:heroIndex(hero),team:isTeam(game) ? i%2 : i,hits:0,points:0,chars:0})),
    deck, cells:Array(9).fill(null), turn:0, last:null, result:null,
  }
  if (game==='arcade') initArcade(match)
  match.rounds = settings.rounds===5 ? 5 : (match.campaign || game==='flags' || settings.rounds===3) ? 3 : 1
  const boardMs = duelSeconds({...settings,article:match.article},match.campaign)*1000
  match.end=start+boardMs
  if (!match.campaign && match.rounds>1) {
    Object.assign(match,{level:1,boardStart:start,boardMs,history:[],
      wins:Array(isTeam(game)?2:players.length).fill(0)})
    if (game==='flags') match.owners=Array(9).fill(null)
  }
  return attachMaterial(match,material)
}
export function targets(match, key) {
  const player = match.players.find(p=>p.key===key)
  if (!player || match.result) return []
  const {deck,game,lang,turn,cells} = match
  const indexes = game==='flags' ? cells.flatMap((owner,i)=>owner===null ? [i] : []) : [game==='blitz' ? turn : player.hits]
  return indexes.map(index => {
    if (match.article) {
      const segments = match.material?.article?.segments || articles.find(a=>a.id===match.article).segments
      const part = segments[index%segments.length]
      return {index,level:match.level,word:part[lang].toLowerCase(),meaning:lang==='en'?part.zh:''}
    }
    const offset = game==='flags' ? (match.level-1)*9 : 0
    const position=deck[(offset+index)%deck.length]
    const entry=match.material?.entries?.[position]
    if(entry) return {index,level:match.level,word:entry.word,meaning:entry.meaning}
    const word = duelWords[lang][position]
    return {index,word,level:match.level,meaning:lang==='en' ? meanings[word] : ''}
  })
}
export function standings(match, boardOnly=false) {
  const points = Array(isTeam(match.game) ? 2 : match.players.length).fill(0)
  for (const p of match.players) points[p.team]+=p.points-(boardOnly ? p.baseline || 0 : 0)
  return points
}
// 只在整场结束时写 result。个人累计分跨局保留，单局胜负仅看当前棋盘。
function decideFlags(m, now) {
  const line = lines.find(([a,b,c])=>m.cells[a]!==null && m.cells[a]===m.cells[b] && m.cells[a]===m.cells[c])
  const full = !m.cells.includes(null)
  if (!line && !full && now<m.end) return
  const counts = [0,1].map(side=>m.cells.filter(c=>c===side).length)
  const winner = line ? m.cells[line[0]] : counts[0]===counts[1] ? null : Number(counts[1]>counts[0])
  const reason = line ? '三旗连线' : full ? '九格已满' : '时间到'
  finishBoard(m,winner,counts,reason,now,line)
}

function leader(scores) {
  const high = Math.max(...scores)
  return scores.indexOf(high)===scores.lastIndexOf(high) ? scores.indexOf(high) : null
}

function finishBoard(m,winner,counts,reason,now,line) {
  const at = Math.min(now,m.end)
  if (!m.history) {
    m.result = {winner,reason,at}
    return
  }
  if (winner!==null) m.wins[winner]++
  m.history.push({winner,counts,reason,line,elapsedMs:at-m.boardStart})
  if (Math.max(...m.wins)>m.rounds/2 || m.level===m.rounds) {
    m.result = {winner:leader(m.wins),line,at,
      reason:m.wins.length===2 ? '总比分 '+m.wins.join(' 比 ') : '最高胜场 '+Math.max(...m.wins)+' 局'}
    return
  }
  m.level++
  m.boardStart = now+2600
  m.end = m.boardStart+m.boardMs
  for (const p of m.players) p.baseline = p.points
  if (m.game==='flags') {
    m.cells = Array(9).fill(null)
    m.owners = Array(9).fill(null)
  }
  if (m.game==='arcade') prepareFighters(m)
  m.turnStart = m.turn
  m.last = null
}

export const boardTurn = m=>m.turn-(m.turnStart || 0)

function settleArcade(m,outcome) {
  if (!outcome) return
  finishBoard(m,outcome.winner,m.players.map(p=>p.hp),outcome.reason,outcome.at)
}

export function decide(match, now) {
  if (match.result) return
  if (match.game==='arcade') {
    if (now>=match.end) {
      settleArcade(match,timeOut(match))
    }
    return
  }
  if (match.game==='flags') return decideFlags(match,now)
  const totals = standings(match,true)
  const high = Math.max(...totals)
  let reason = ''
  if (match.game==='tug' && Math.abs(totals[0]-totals[1])>=match.goal) reason='拉过终点'
  if (match.game==='blitz' && high>=match.goal) reason='集齐星星'
  if (!reason && now<match.end) return
  finishBoard(match,leader(totals),totals,reason || '时间到',now)
}

// 只有房主结算。抢星按题号、夺旗按格子、拔河按个人进度判重。
export function acceptMove(match, move, now) {
  if (!match || match.result || move?.id!==match.id || now<match.start || now>=match.end) return false
  if (match.history && (now<match.boardStart || move.level!==match.level)) return false
  const player = match.players.find(p=>p.key===move.key)
  if (!player || player.hits!==move.hits) return false
  const target = targets(match,move.key).find(t=>t.index===move.index && t.word===move.word)
  if (!target) return false
  const value = match.game==='blitz' ? starValue(boardTurn(match)) : 1
  player.hits++
  player.chars+=target.word.length
  match.turn++
  if (match.game==='arcade') {
    settleArcade(match,strike(match,player,now))
    return true
  }
  player.points+=value
  if (match.game==='flags') {
    match.cells[target.index]=player.team
    match.owners[target.index]=player.key
  }
  match.last = {key:player.key,value,index:target.index}
  decide(match,now)
  return true
}

export function flagOpportunities(cells, team) {
  const moves = {}
  for (const side of [1-team,team]) {
    for (const line of lines) {
      const open = line.find(i=>cells[i]===null)
      if (open!==undefined && line.filter(i=>cells[i]===side).length===2) {
        moves[open] = side===team ? '连线' : '封堵'
      }
    }
  }
  return moves
}

export function botTarget(match) {
  const choices = targets(match,'bot')
  if (match.game!=='flags') return choices[0]
  const moves = flagOpportunities(match.cells,1)
  return choices.find(t=>moves[t.index]==='连线') || choices.find(t=>moves[t.index]==='封堵') ||
    choices.find(t=>t.index===4) || choices[Math.floor(Math.random()*choices.length)]
}
