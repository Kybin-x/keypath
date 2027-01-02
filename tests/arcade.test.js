import {expect,it} from 'vitest'
import {acceptMove,createDuel,decide,gameForCode,startIssue,targets} from '../src/lib/duel'
import {classicWorld,botDelay,sceneIndex} from '../src/lib/arcade'

function setup(hero=0,campaign=false){
  return createDuel('arcade',[{key:'a',hero},{key:campaign?'bot':'b',hero:1}],'en',{seconds:120,scene:4},100,'match')
}
function answer(r,i=0){
  const {key,hits}=r.players[i]
  return {key,hits,id:r.id,...targets(r,key)[0]}
}
function hit(r,i=0,n=1){
  for(let j=0;j<n;j++)expect(acceptMove(r,answer(r,i),110)).toBe(true)
}

it('擂台使用独立房间码，只允许双人对战，迟到和重复答案不造成伤害',()=>{
  expect(gameForCode('A11223')).toBe('arcade')
  expect(startIssue('arcade',2)).toBe('')
  expect(startIssue('arcade',3)).toBeTruthy()
  const r=setup()
  const a=answer(r)
  expect(acceptMove(r,a,99)).toBe(false)
  hit(r)
  expect(acceptMove(r,a,112)).toBe(false)
  expect(acceptMove(r,answer(r),r.end)).toBe(false)
  expect(r.players[1].hp).toBe(90)
  expect(answer(r,1).word).toBe(a.word)
})
it('每四词触发一次角色技能，护盾抵消下一次伤害',()=>{
  const r=setup()
  hit(r,0,3)
  expect(r.players[0].charge).toBe(3)
  hit(r)
  expect(r.last).toMatchObject({special:true,title:'冰晶护盾',damage:22})
  expect(r.players[0].shield).toBe(6)
  hit(r,1)
  expect(r.players[0]).toMatchObject({shield:0,hp:96,charge:0})
  const h=setup(2)
  hit(h,1,4)
  expect(h.players[0].hp).toBe(42)
  hit(h,0,4)
  expect(h.players[0].hp).toBe(52)
  expect(h.players[1].hp).toBe(52)
})
it('闯关保留个人进度、分数和总时间，每关恢复体力、切换角色场景并提速',()=>{
  const r=setup(0,true)
  const initialScene=sceneIndex(r.game,r.level,r.scene)
  hit(r,1)
  hit(r,0,4)
  expect(r.level).toBe(2)
  expect(r.players[0]).toMatchObject({hp:100,points:8,hits:4,charge:0,shield:0})
  expect(r.players[1]).toMatchObject({hp:72,hero:2})
  expect(sceneIndex(r.game,r.level,r.scene)).not.toBe(initialScene)
  expect(botDelay(2)).toBeLessThan(botDelay(1))
  hit(r,0,6)
  expect(r.level).toBe(3)
  expect(r.end).toBe(120100)
  hit(r,0,8)
  expect(r.last.ko).toBe(true)
  expect(r.result).toMatchObject({winner:0,reason:'三关全胜'})
  expect(targets(r,'a')).toEqual([])
})
it('超时双人比剩余体力，单人未通关判负，绝杀结果不能被超时覆盖',()=>{
  const r=setup(1), draw=setup(), solo=setup(0,true), ko=setup(1)
  hit(r,1)
  hit(solo)
  hit(ko,0,8)
  for (const game of [r,draw,solo,ko]) decide(game,game.end)
  expect(r.result.winner).toBe(1)
  expect(draw.result.winner).toBeNull()
  expect(solo.result.winner).toBe(1)
  expect(ko.result).toMatchObject({winner:0,reason:'绝杀'})
})
it('传统游戏相邻关卡显示不同场景',()=>{
  for (const game of ['reef','space','orbit','garden','mole','race','crush','bomb','quest']){
    for(let i=1;i<16;i++) expect(classicWorld(game,i).name).not.toBe(classicWorld(game,i+1).name)
  }
})

it('月影兔大招无视护盾，下一次普攻仍需消耗护盾',()=>{
  const r=setup(3)
  hit(r,0,3)
  r.players[1].shield=6
  hit(r)
  expect(r.last).toMatchObject({title:'弦月穿盾',damage:26})
  expect(r.players[1].shield).toBe(6)
  hit(r)
  expect(r.last.damage).toBe(4)
})
it('雷霆虎只强化下一击，过关后清空蓄雷',()=>{
  const r=setup(4)
  hit(r,0,4)
  expect(r.last.damage).toBe(20)
  hit(r)
  expect(r.last).toMatchObject({damage:18,thunder:true})
  hit(r)
  expect(r.last.damage).toBe(10)
  const solo=setup(4,true)
  solo.players[1].hp=50
  hit(solo,0,4)
  expect(solo.level).toBe(2)
  expect(solo.players[0].bonus).toBe(0)
})
it('星羽松鼠在命中前判定半血并触发追击',()=>{
  for(const [hp,damage] of [[51,24],[50,32]]){
    const r=setup(5)
    hit(r,0,3)
    r.players[1].hp=hp
    hit(r)
    expect(r.last.damage).toBe(damage)
  }
})
