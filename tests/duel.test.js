import { expect, it } from 'vitest'
import { createDuel, flagOpportunities, acceptMove, botTarget, decide, gameForCode, standings, startIssue, targets, lines } from '../src/lib/duel'
import { duelWords } from '../src/data/duelWords'
import { gameSettings } from '../src/lib/gameConfig'

function game(mode, n=2, lang='en') {
  const players = ['a','bot','b','c','d','e'].slice(0,n).map(key=>({key,name:key}))
  return createDuel(mode,players,lang,gameSettings(mode),100,'round-1')
}
function answer(r,key='a',i=0) {
  const {hits} = r.players.find(p=>p.key===key)
  return {id:r.id,key,hits,...targets(r,key)[i]}
}
function hit(r,key='a',i) {
  expect(acceptMove(r,answer(r,key,i),r.boardStart || 200)).toBe(true)
}
it('识别房间，限制组队人数',()=>{
  expect(['T12345','B00001','F44444','X22222','T1234'].map(gameForCode)).toEqual(['tug','blitz','flags',null,null])
  for (const id of ['tug','flags','blitz']) {
    for (let n=1;n<=7;n++) expect(!startIssue(id,n)).toBe(n>=2 && n<=6 && (id==='blitz' || n%2===0))
  }
})
it('拒绝提前、过期、重复、越局、错词、非法题号及非参赛者的答案',()=>{
  const r=game('tug'), a=answer(r)
  for (const time of [99,r.end]) expect(acceptMove(r,a,time)).toBe(false)
  for (const patch of [{id:'past'},{index:2},{word:'wrong'},{key:'visitor'}]) {
    expect(acceptMove(r,{...a,...patch},200)).toBe(false)
  }
  expect(acceptMove(r,a,r.start)).toBe(true)
  expect(acceptMove(r,a,200)).toBe(false)
  expect(standings(r)).toEqual([1,0])
})
it('拔河共享题序，个人进度独立，按两队差值判定',()=>{
  const r=game('tug',4,'zh')
  const first=answer(r)
  hit(r)
  expect(answer(r,'b').word).toBe(first.word)
  expect(answer(r).word).not.toBe(first.word)
  for (const key of ['bot','b','b','a','a']) hit(r,key)
  expect(standings(r)).toEqual([5,1])
  expect(r.result).toBeNull()
  hit(r,'b')
  expect(r.result.winner).toBe(0)
  expect(acceptMove(r,answer(r,'bot'),201)).toBe(false)
})
it('抢星每题仅第一人得星，每四题双倍，个人星数达到目标获胜',()=>{
  const r=game('blitz',6)
  const late=answer(r,'bot')
  hit(r,'e')
  expect(acceptMove(r,late,201)).toBe(false)
  for (let i=0;i<6;i++) hit(r,'e')
  expect(standings(r)).toEqual([0,0,0,0,0,8])
  expect(r.result.winner).toBe(5)
})
it('夺旗不能覆盖已占位置，队友可一起完成八种连线',()=>{
  for (const line of lines) {
    const r=game('flags',6)
    const i=line[0]
    const late=answer(r,'bot',i)
    hit(r,'a',i)
    expect(acceptMove(r,late,201)).toBe(false)
    for (const [j,key] of [[1,'b'],[2,'d']]) hit(r,key,targets(r,key).findIndex(t=>t.index===line[j]))
    expect(r.history[0]).toMatchObject({winner:0,line})
    expect(r.result).toBeNull()
    expect(r.wins).toEqual([1,0])
  }
})
it('夺旗电脑先占中心，能挡线和优先取胜',()=>{
  const r=game('flags')
  expect(botTarget(r).index).toBe(4)
  hit(r);hit(r)
  expect(botTarget(r).index).toBe(2)
  hit(r,'bot',1);hit(r,'bot',1)
  expect(botTarget(r).index).toBe(5)
})
it('同时到时按比分判定，平局不强判胜负，结算不重复',()=>{
  for (const id of ['tug','blitz']) {
    const r=game(id)
    hit(r);hit(r,'bot')
    decide(r,r.end+10)
    expect(r.result).toEqual({winner:null,reason:'时间到',at:r.end})
    const s=game(id)
    hit(s,'bot')
    decide(s,s.end)
    decide(s,s.end+100)
    expect(s.result.winner).toBe(1)
  }
})
it('英文题库每题都有释义，九宫格不重复，题库用尽可循环',()=>{
  const r=game('tug')
  const first=answer(r).word
  for (let i=0;i<r.deck.length;i++) {
    expect(answer(r).meaning).toMatch(/[\u4e00-\u9fff]/)
    hit(r);hit(r,'bot')
  }
  expect(answer(r).word).toBe(first)
  expect(new Set(targets(game('flags'),'a').map(t=>t.word)).size).toBe(9)
})

it('九宫格词条互不重复，打出短词不会提前提交长词',()=>{
  for (const pool of Object.values(duelWords)) {
    expect(new Set(pool).size).toBe(pool.length)
    expect(pool.some(a=>pool.some(b=>a!==b && b.startsWith(a)))).toBe(false)
  }
})
it('夺旗提示按双方视角区分连线和封堵，同一格可取胜时优先连线',()=>{
  const cells=[0,0,null,null,1,1,null,null,null]
  expect(flagOpportunities(cells,0)).toMatchObject({2:'连线',3:'封堵'})
  expect(flagOpportunities(cells,1)).toMatchObject({2:'封堵',3:'连线'})
  cells[3]=1
  cells[4]=null
  cells[8]=1
  expect(flagOpportunities(cells,0)[2]).toBe('连线')
})

it('夺旗换局换词与倒计时，拒绝上一局迟到的答案，两连胜仅结算一次',()=>{
  const r=game('flags')
  const words=targets(r,'a').map(t=>t.word)
  const delayed=answer(r,'bot')
  hit(r); hit(r); hit(r)
  expect(r.level).toBe(2)
  expect(r.cells.every(c=>c===null)).toBe(true)
  expect(r.owners.every(c=>c===null)).toBe(true)
  expect(targets(r,'a').every(t=>!words.includes(t.word))).toBe(true)
  expect(acceptMove(r,answer(r),r.boardStart-1)).toBe(false)
  expect(acceptMove(r,delayed,r.boardStart)).toBe(false)
  expect(acceptMove(r,{...answer(r,'bot'),level:1},r.boardStart)).toBe(false)
  hit(r); hit(r); hit(r)
  expect(r.wins).toEqual([2,0])
  expect(r.result).toMatchObject({winner:0,line:[0,1,2]})
  expect(standings(r)).toEqual([6,0])
  decide(r,r.end)
  expect(r.history).toHaveLength(2)
})
it('夺旗按小局独立计旗，决胜局满格时以当局多数取胜',()=>{
  const r=game('flags')
  for(let i=0;i<3;i++)hit(r)
  hit(r,'bot')
  decide(r,r.end)
  expect(r.wins).toEqual([1,1])
  expect(r.result).toBeNull()
  for(const side of [0,1,0,0,1,1,1,0,1])hit(r,side?'bot':'a')
  expect(r.history[2]).toMatchObject({counts:[4,5],reason:'九格已满'})
  expect(r.result.winner).toBe(1)
  expect(standings(r)).toEqual([7,6])
})
it('三局超时同分可平局，倒计时不重复结算',()=>{
  const r=game('flags')
  for(let i=0;i<3;i++){
    hit(r); hit(r,'bot')
    const end=r.end
    decide(r,end)
    decide(r,end+50)
    expect(r.history).toHaveLength(i+1)
  }
  expect(r.result.winner).toBeNull()
})

function series(mode,options={},keys=['a','b']){
  return createDuel(mode,keys.map(key=>({key,name:key})),'en',
    {seconds:60,goal:2,rounds:3,...options},100,'series')
}

it('五局拔河按单局领先判胜，跨局累计积分，拒收上局迟到的答案',()=>{
  const r=series('tug',{rounds:5,article:'cloud'})
  expect(r.boardMs).toBe(180000)
  const old=answer(r,'b')
  expect(old.meaning).toBe('清晨的风推开了窗')
  expect(old.word).toBe('the wind opened my window')
  hit(r); hit(r)
  expect(standings(r,true)).toEqual([0,0])
  expect(acceptMove(r,old,r.boardStart)).toBe(false)
  expect(acceptMove(r,answer(r,'b'),r.boardStart-1)).toBe(false)
  for (const key of ['b','a','b','a']) {
    expect(r.result).toBeNull()
    hit(r,key);hit(r,key)
  }
  expect(r.wins).toEqual([3,2])
  expect(r.history).toHaveLength(5)
  expect(r.result.winner).toBe(0)
  expect(standings(r)).toEqual([6,4])
})

it('三人抢星每局重新计双倍星，题序连续，三人各胜一场算平局',()=>{
  const r=series('blitz',{goal:5,article:'kite'},['a','b','c'])
  const words=[]
  for(const key of ['a','b','c']){
    for(let i=0;i<4;i++){
      words.push(answer(r,key).word)
      hit(r,key)
    }
  }
  expect(new Set(words).size).toBe(12)
  expect(r.wins).toEqual([1,1,1])
  expect(r.result.winner).toBeNull()
  expect(standings(r)).toEqual([5,5,5])
})

it('双人擂台绝杀只赢一局，体力、蓄力和护盾重置，最后按胜局结算',()=>{
  const r=series('arcade')
  for(let i=0;i<8;i++)hit(r)
  expect(r.wins).toEqual([1,0])
  expect(r.result).toBeNull()
  for (const p of r.players) expect(p).toMatchObject({hp:100,charge:0,shield:0,bonus:0})
  hit(r,'b')
  decide(r,r.end)
  expect(r.wins).toEqual([1,1])
  hit(r)
  decide(r,r.end)
  expect(r.result).toMatchObject({winner:0,reason:'总比分 2 比 1'})
})

it('五关擂台每关换对手，文章循环并保留逐句中文翻译',()=>{
  const r=series('arcade',{rounds:5,article:'whale'},['a','bot'])
  const rivals=new Set()
  const first=answer(r)
  expect(r.end-r.start).toBe(300000)
  while(!r.result && r.turn<60){
    rivals.add(r.players[1].hero)
    expect(answer(r).meaning).toMatch(/[一-龥]/)
    if(r.turn===20)expect(answer(r).word).toBe(first.word)
    hit(r)
  }
  expect(rivals.size).toBe(5)
  expect(r.result).toMatchObject({winner:0,reason:'五关全胜'})
})

it('夺旗可打五局，第三胜才结束，固定九格不加载文章',()=>{
  const r=series('flags',{rounds:5,article:'cloud'})
  expect(r.article).toBeUndefined()
  for(let i=0;i<3;i++){
    expect(r.result).toBeNull()
    hit(r);hit(r);hit(r)
  }
  expect(r.result.reason).toBe('总比分 3 比 0')
})
