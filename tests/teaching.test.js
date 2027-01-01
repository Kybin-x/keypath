import { expect, it } from 'vitest'
import { summarizeClasses, taskProgress } from '../src/lib/teaching'

it('未完成任务和其他班级的练习不参与班级均值，空班级无虚假统计', () => {
  const stats = summarizeClasses([{ id: 'a' }, { id: 'b' }], [{ id: 'one', class_id: 'a' }, { id: 'two', class_id: 'a' }],
    [{ student_id: 'one', cpm: 600, completed: false }, { student_id: 'two', cpm: 45, accuracy: 99 }],
    [{ user_id: 'one', cpm: 55, accuracy: 91 }, { user_id: 'other', cpm: 90 }], new Set(['two', 'other']))
  expect(stats[0]).toMatchObject({ count: 2, avgCpm: 50, avgAcc: '95.0', checkRate: 0.5 })
  expect(stats[1]).toMatchObject({ count: 0, avgCpm: null, avgAcc: null, checkRate: 0 })
})
it('任务完成人数按名单和学生去重，所有提交仍可查询', () => {
  const assignments = ['a','b'].map(student_id => ({ task_id: 't', student_id }))
  const records = [...assignments, assignments[0], { task_id: 't', student_id: 'removed' }].map(r => ({ ...r, completed: r.student_id !== 'b' }))
  expect(taskProgress(assignments, records).t).toEqual({ total: 2, done: 1, submissions: 4 })
})
