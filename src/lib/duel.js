import { heroIndex, initArcade, strike, timeOut } from './arcade'
import { duelWords, meanings } from '../data/duelWords'

// 房间以内置题库的索引同步题序，不传班级私有词库、文稿或输入过程。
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

export function createDuel(game, players, lang, settings, start, id) {
  const deck = duelWords[lang].map((_,i) => i)
  for (let i=deck.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1))
    ;[deck[i],deck[j]] = [deck[j],deck[i]]
  }
  const match = {
    scene:settings.scene, id, game, lang, start, end:start+settings.seconds*1000, goal:settings.goal,
    players:players.map(({key,name,hero},i) => ({key,name,hero:heroIndex(hero),team:isTeam(game) ? i%2 : i,hits:0,points:0,chars:0})),
    deck, cells:Array(9).fill(null), turn:0, last:null, result:null,
  }
  if (game==='arcade') initArcade(match)
  return match
}
export function targets(match, key) {
  const player = match.players.find(p=>p.key===key)
  if (!player || match.result) return []
  const {deck,game,lang,turn,cells} = match
  const indexes = game==='flags' ? cells.flatMap((owner,i)=>owner===null ? [i] : []) : [game==='blitz' ? turn : player.hits]
  return indexes.map(index => {
    const word = duelWords[lang][deck[index%deck.length]]
    return {index,word,meaning:lang==='en' ? meanings[word] : ''}
  })
}
export function standings(match) {
  const points = Array(isTeam(match.game) ? 2 : match.players.length).fill(0)
  for (const p of match.players) points[p.team]+=p.points
  return points
}
export function decide(match, now) {
  if (match.result) return
  if (match.game==='arcade') {
    if (now>=match.end) timeOut(match)
    return
  }
  const totals = standings(match)
  const high = Math.max(...totals)
  const leaders = totals.flatMap((n,i) => n===high ? [i] : [])
  let reason = ''
  if (match.game==='flags') {
    const line = lines.find(([a,b,c])=>match.cells[a]!==null && match.cells[a]===match.cells[b] && match.cells[a]===match.cells[c])
    if (line) {
      match.result = {winner:match.cells[line[0]],line,reason:'三旗连线',at:now}
      return
    }
    if (match.turn===9) reason='九格已满'
  }
  if (match.game==='tug' && Math.abs(totals[0]-totals[1])>=match.goal) reason='拉过终点'
  if (match.game==='blitz' && high>=match.goal) reason='集齐星星'
  if (!reason && now<match.end) return
  match.result = {winner:leaders.length===1 ? leaders[0] : null,reason:reason || '时间到',at:Math.min(now,match.end)}
}

// 只有房主结算。抢星按题号、夺旗按格子、拔河按个人进度判重。
export function acceptMove(match, move, now) {
  if (!match || match.result || move?.id!==match.id || now<match.start || now>=match.end) return false
  const player = match.players.find(p=>p.key===move.key)
  if (!player || player.hits!==move.hits) return false
  const target = targets(match,move.key).find(t=>t.index===move.index && t.word===move.word)
  if (!target) return false
  const value = match.game==='blitz' ? starValue(match.turn) : 1
  player.hits++
  player.chars+=target.word.length
  match.turn++
  if (match.game==='arcade') {
    strike(match,player,now)
    return true
  }
  player.points+=value
  if (match.game==='flags') match.cells[target.index]=player.team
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
