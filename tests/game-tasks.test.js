import { expect, it, vi } from 'vitest'
import { games } from '../src/data/games'
import { assignmentSnapshot, gameDefaults, gameResult, gameRoster, gameStatus } from '../src/lib/gameTasks'
import { reachedGoal } from '../src/lib/gameAssignment'
import { preferRecord } from '../src/lib/taskGrade'
import { eligible } from '../src/lib/ranking'

vi.mock('../src/lib/supabase',()=>({supabase:{}}))
const article = {title:'课堂短文',lang:'zh',content:'春天来了。',owner_id:'teacher'}
const words = {mine:true,kind:'words',title:'问候',lang:'en',content:'good morning\t早上好',owner_id:'teacher'}
it('全部游戏都能按默认玩法发布，快照不带上传者信息',async()=>{
  expect(games.length).toBe(13)
  for (const {id} of games) {
    const form=gameDefaults(id)
    if (form.mode==='text') form.selection=article
    if (form.mode==='words') form.selection=form.lang==='zh'
      ? {...words,lang:'zh',content:'山川\n大地\n江河\n海洋\n星星\n太阳\n月亮\n森林\n小溪'}
      : {...words,content:'cat\t猫'}
    const {config,material}=await assignmentSnapshot(form)
    expect(config.settings).toBeDefined()
    expect(config).not.toHaveProperty('selection')
    expect(material.kind).toBe(form.mode)
    expect(material).not.toHaveProperty('owner_id')
  }
})
it('保留教师指定的短语、释义和已存草稿，不受源词库更新影响',async()=>{
  const source={...words}
  const {config,material}=await assignmentSnapshot({...gameDefaults(),lang:'en',selection:source})
  source.content='thank you\t谢谢你'
  expect(material.content).toBe(words.content)
  const updated=await assignmentSnapshot({...config,stored:material,level:'hard'})
  expect(updated.material).toEqual(material)
  expect(updated.config.settings.goal).toBeGreaterThan(config.settings.goal)
})
it('拒绝不匹配的文稿、无效积分、词条不足和高于关卡上限的要求',async()=>{
  const q=gameDefaults('quest')
  const hard=await assignmentSnapshot({...q,selection:article,level:'hard'})
  expect(hard.config.settings.segmentAccuracy).toBe(95)
  await expect(assignmentSnapshot({...q,selection:article,lang:'en'})).rejects.toThrow('语言')
  await expect(assignmentSnapshot({...q,selection:article,minScore:0})).rejects.toThrow('积分')
  await expect(assignmentSnapshot({...q,selection:article,minScore:101})).rejects.toThrow('100 分')
  await expect(assignmentSnapshot({...gameDefaults('flags'),lang:'en',selection:words})).rejects.toThrow('词条不足')
})
it('按指派名单列出三种状态，重试未达标不抹去已达标成绩',()=>{
  const success={student_id:1,completed:true,game_score:50,submitted_at:'2027-01-01'}
  const miss={...success,completed:false,game_score:100,submitted_at:'2027-01-02'}
  const other={...miss,student_id:2}
  for(const rule of ['best','last']){
    expect(preferRecord(miss,success,rule)).toBe(false)
    expect(preferRecord(success,miss,rule)).toBe(true)
  }
  const rows=gameRoster([1,2,3].map(student_id=>({student_id})),[success,miss,other],{},[success,other])
  expect(rows.map(r=>[gameStatus(r.record),r.count])).toEqual([['已达标',2],['未达标',1],['未提交',0]])
})
it('无尽游戏只在达到全部要求时自动结束，游戏分数不进入速度榜',()=>{
  const task={config:{minScore:50,minAccuracy:80}}
  expect(reachedGoal(null,50,4,1)).toBe(false)
  expect(reachedGoal(task,50,3,1)).toBe(false)
  expect(reachedGoal(task,49,4,1)).toBe(false)
  expect(reachedGoal(task,50,4,1)).toBe(true)
  const result=gameResult(50,{accuracy:80,durationSec:20,won:false})
  expect(result).toMatchObject({gameScore:50,gameWon:false,cpm:0,wpm:0})
  expect(eligible({...result,completed:true})).toBe(false)
})
