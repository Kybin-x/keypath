import { expect, it } from 'vitest'
import { gameSettings, mergeGame, gameFields, gamePreset } from '../src/lib/gameConfig'
import { games } from '../src/data/games'
import { studentProgress, studentBadges } from '../src/lib/studentProgress'
import { parseEntries, inspectEntries, mergeEntries, planWordChanges } from '../src/lib/wordEditor'

it('按语言筛选最佳速度，只统计练习和已完成任务，跨月比较两个七天', () => {
  const now = new Date(2026, 2, 2, 10)
  const logs = [
    { kind:'practice', lang:'zh', cpm:45, wpm:9, accuracy:94, duration_sec:120, created_at:now },
    { kind:'practice', lang:'en', cpm:200, wpm:40, accuracy:99, duration_sec:100, created_at:new Date(2026,1,23,15) },
    { kind:'game', lang:'zh', cpm:300, score:100, duration_sec:60, created_at:now },
  ]
  const task = { submitted_at:now, completed:true, lang:'en', wpm:44, cpm:220, accuracy:98, duration_sec:60 }
  const stats = studentProgress(logs, [task, { ...task, completed:false, wpm:90 }], [{day:'2026-02-28'}, {day:'2026-03-01'}], now)
  expect(stats).toMatchObject({ today:3, streak:2, seconds:180, previous:100, accuracy:'96.0',
    best:{ zh:{speed:45,accuracy:94}, en:{speed:44,accuracy:98} } })
  expect(stats.week).toHaveLength(7)
  expect(stats.week[6].count).toBe(2)
})
it('无记录时不显示虚构成绩，徽章目标保留未达标的公开成就', () => {
  const stats = studentProgress([], [], [], new Date())
  expect(stats).toMatchObject({ best:{zh:null,en:null}, accuracy:null, streak:0, today:0 })
  const a = { id:'a', rule_type:'cpm', threshold:30 }
  const badges = studentBadges([a, { ...a,id:'b', hidden:true }, { ...a,id:'c', threshold:40 }],
    [{achievement_id:'a'}], {zh:{speed:20}})
  expect(badges.earned).toEqual([a])
  expect(badges.next).toMatchObject({id:'c', fraction:0.5})
})
it('导入跳过表头，保留 word 单词和逗号释义，合并同词不同释义', () => {
  const rows = parseEntries('单词,中文释义\nword,单词\nWord，话语\ncat,"猫,猫科动物"\ndog\n12,异常',true)
  expect(rows).toHaveLength(5)
  const checked = inspectEntries(rows,true)
  expect(checked.filter(r=>r.duplicate)).toHaveLength(2)
  expect(checked[3].missing).toBe(true)
  expect(checked[4].invalid).toBe(true)
  expect(mergeEntries(rows).slice(0,2)).toEqual([{word:'word', meaning:'单词；话语'}, {word:'cat',meaning:'猫,猫科动物'}])
  expect(parseEntries('你好\n键盘',false)).toHaveLength(2)
})
it('词库只写修改项，保留原 ID，重试复用新增 ID', () => {
  const before = ['cat','dog','hat'].map((word,id)=>({id, word, meaning:word}))
  const rows = parseEntries('cat,cat\ndog,狗\nrain,雨',true)
  const ids = new Map()
  const plan = () => planWordChanges(before, rows, 'teacher', false, ids)
  const diff = plan()
  expect(diff.removed).toEqual([2])
  expect(diff.writes).toHaveLength(2)
  expect(diff.writes[0]).toMatchObject({id:1,word:'dog', meaning:'狗',owner_id:'teacher', is_global:false})
  expect(plan()).toEqual(diff)
})
it('所有游戏均有配置，损坏的参数回退，修改单款保留其他游戏及旧版字段', () => {
  expect(games).toHaveLength(13)
  for (const {id} of games) {
    for (const f of gameFields[id]) expect(gameSettings(id)[f.key]).toBe(f.initial)
  }
  const legacy = { spaceType:{baseSpeed:0.15}, racePinnedTextId:'abc', garden:{seconds:-12, bonus:0} }
  expect(gameSettings('garden',legacy)).toEqual({seconds:60,bonus:0})
  const cfg = mergeGame(legacy,'orbit',{stages:4,lives:1,flash:450})
  expect(gameSettings('race',cfg).textId).toBe('abc')
  expect(gameSettings('space',cfg).baseSpeed).toBe(0.15)
  expect(gameSettings('orbit',cfg).stages).toBe(4)
  expect(cfg.garden).toEqual(legacy.garden)
})

it('三档游戏预设均在允许范围内，切换竞速难度保留指定文稿', () => {
  for (const {id} of games) {
    for (const level of ['easy','default','hard']) {
      const preset = gamePreset(id, level, {textId:'chosen'})
      if (id === 'race') expect(preset.textId).toBe('chosen')
      expect(gameSettings(id,mergeGame({},id,preset))).toEqual(preset)
    }
  }
})
