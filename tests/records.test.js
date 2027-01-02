import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useUserStore } from '../src/stores/user'
import { saveTaskRecord, saveLog } from '../src/lib/records'

const { from, dbAvailable } = vi.hoisted(() => ({ from: vi.fn(), dbAvailable: vi.fn() }))
vi.mock('../src/lib/supabase', () => ({ supabase: { from }, dbAvailable }))
const result = { cpm: 30, wpm: 6, accuracy: 100, activeSec: 10, durationSec: 60, errors: 0 }
const options = { id: 'attempt', studentId: 'student' }
beforeEach(() => {
  localStorage.clear(); setActivePinia(createPinia())
  useUserStore().setUser({ id: 'student' })
  from.mockReset(); dbAvailable.mockReset(); dbAvailable.mockResolvedValue(false)
})
function query(response) {
  const q = { single: vi.fn().mockResolvedValue(response) }
  for (const name of ['insert', 'select', 'eq']) q[name] = vi.fn(() => q)
  return q
}
it('数据库写入失败必须报错，不能提示保存成功', async () => {
  from.mockReturnValue(query({ error: { code: '42501', message: '写入被拒绝' } }))
  await expect(saveTaskRecord('task', result, 'zh', options)).rejects.toMatchObject({ message: '写入被拒绝' })
  expect(dbAvailable).not.toHaveBeenCalled()
})
it('响应丢失后的重试按原ID读回记录，不生成第二份成绩', async () => {
  const record = { id: 'attempt', task_id: 'task', student_id: 'student', cpm: 30 }
  const insert = query({ error: { code: '23505' } })
  const read = query({ data: record, error: null })
  from.mockReturnValueOnce(insert).mockReturnValueOnce(read)
  await expect(saveTaskRecord('task', result, 'zh', options)).resolves.toMatchObject({ saved: true, record })
  expect(insert.insert).toHaveBeenCalledWith(expect.objectContaining({ id: 'attempt' }))
  expect(read.eq).toHaveBeenCalledWith('student_id', 'student')
})
it('附属成就服务失败不影响已经确认保存的成绩', async () => {
  from.mockReturnValue(query({ data: { id: 'attempt' } }))
  dbAvailable.mockRejectedValue(new Error('成就服务离线'))
  await expect(saveTaskRecord('task', result, 'zh', options)).resolves.toMatchObject({ saved: true, unlocked: [] })
})
it('更换账号或无效数值时不把成绩写给其他学生', async () => {
  await expect(saveTaskRecord('task', result, 'zh', { ...options, studentId: 'other' })).rejects.toThrow('登录状态')
  await expect(saveTaskRecord('task', { ...result, cpm: Infinity }, 'zh', options)).rejects.toThrow('无效')
  expect(from).not.toHaveBeenCalled()
})
it('暂停到截止保存未完成记录，不触发成就', async () => {
  const insert = query({ data: { completed: false, score: null } })
  from.mockReturnValue(insert)
  const saved = await saveTaskRecord('task', { ...result, endedPaused: true, correctChars: 30 }, 'zh', options)
  expect(insert.insert).toHaveBeenCalledWith(expect.objectContaining({ correct_chars: 30, ended_paused: true }))
  expect(saved).toMatchObject({ saved: true, record: { completed: false }, unlocked: [] })
  expect(from).toHaveBeenCalledTimes(1)
})
it('游戏写入被拒绝时不显示保存成功也不打卡', async () => {
  dbAvailable.mockResolvedValue(true)
  from.mockReturnValue({ insert: vi.fn().mockResolvedValue({ error: { message: '写入失败' } }) })
  expect(await saveLog({ kind: 'game', game: 'garden', result: { ...result, activeSec: 60 } })).toEqual({ saved: false, unlocked: [] })
  expect(from).toHaveBeenCalledTimes(1)
})
it('粘贴的自由练习不写入成绩、打卡或成就', async () => {
  dbAvailable.mockResolvedValue(true)
  expect(await saveLog({result:{...result,usedTransfer:true}})).toMatchObject({saved:false})
  expect(from).not.toHaveBeenCalled()
})
