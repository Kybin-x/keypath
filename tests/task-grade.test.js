import { it, expect } from 'vitest'
import { compareGrade, gradeLabel, preferRecord } from '../src/lib/taskGrade'

const full = { completed: true, cpm: 60, score: 100, submitted_at: '2026-12-20' }
const fast = { completed: true, cpm: 90, score: 90, submitted_at: '2026-12-21' }
const partial = { completed: false, cpm: 300, score: null, submitted_at: '2026-12-22' }

it('最高分和最后一次分别按成绩和提交时间选择', () => {
  expect(preferRecord(fast, full, 'best')).toBe(false)
  expect(preferRecord(fast, full, 'last')).toBe(true)
  expect([partial, fast, full].sort(compareGrade)).toEqual([full, fast, partial])
})
it.each(['last', 'best'])('%s 未完成记录不能挤掉有效成绩', rule => {
  expect(preferRecord(partial, fast, rule)).toBe(false)
  expect(preferRecord(fast, partial, rule)).toBe(true)
})
it('区分未完成、旧记录和零分', () => {
  expect(gradeLabel(partial)).toBe('未完成')
  expect(gradeLabel({})).toBe('未评分')
  expect(gradeLabel({ score: 0 })).toBe('0 分')
})
