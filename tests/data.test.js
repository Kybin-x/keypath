import { describe, expect, it, vi } from 'vitest'
import { fetchAllRows } from '../src/lib/pagination'
import { acceptProgress, liveStudent, selectTaskRecord } from '../src/lib/taskLive'

describe('完整成绩读取', () => {
  it('读取超过1000条的成绩及名单，即使服务端每页小于请求数量', async () => {
    const rows = Array.from({ length: 1463 }, (_, id) => ({ id }))
    const range = vi.fn((from, to) => Promise.resolve({ data: rows.slice(from, Math.min(to + 1, from + 300)), error: null }))
    expect(await fetchAllRows(() => ({ range }))).toEqual(rows)
    expect(range).toHaveBeenLastCalledWith(1463, 1962)
  })
  it('中途请求失败不能把不完整数据当作全部成绩', async () => {
    const range = vi.fn().mockResolvedValueOnce({ data: [{ id: 1 }] }).mockResolvedValueOnce({ error: new Error('断网') })
    await expect(fetchAllRows(() => ({ range }))).rejects.toThrow('断网')
  })
})

const progress = (overrides = {}) => ({
  protocol: 2,
  sid: 'student', attemptId: 'attempt1', attemptStartedAt: 1000, sequence: 1, state: 'typing',
  chars: 2, typedChars: 2, elapsedSec: 0.1, idleSec: 0, accuracy: 100, errors: 0, cpm: 999999, ...overrides,
})
describe('教师大屏', () => {
  it('旧版广播不参与排名，并提示刷新', () => {
    const s = { needsRefresh: true, cpm: 600 }
    expect(acceptProgress(s, progress({ protocol: undefined }))).toBe(false)
    expect(liveStudent(s, 1000, 60)).toMatchObject({ cpm: 0, done: false, needsRefresh: true })
    expect(acceptProgress(s, progress())).toBe(true)
    expect(s.needsRefresh).toBe(false)
  })
  it('不使用广播的速度；断流后按流逝时间衰减并标记暂停', () => {
    const s = {}
    expect(acceptProgress(s, progress(), 1000)).toBe(true)
    expect(liveStudent(s, 1000, 60).cpm).toBe(120)
    expect(liveStudent(s, 11000, 60)).toMatchObject({ cpm: 12, idle: true, done: false })
  })
  it('未输入的学生始终零速；广播完成不等于成绩入库', () => {
    const s = {}
    acceptProgress(s, progress({ chars: 0, typedChars: 0, state: 'saved', done: true }), 1000)
    expect(liveStudent(s, 11000, 60)).toMatchObject({ cpm: 0, started: false, done: false, pending: true })
  })
  it('忽略名单外、无效和乱序数据', () => {
    const s = {}
    expect(acceptProgress(undefined, progress())).toBe(false)
    expect(acceptProgress(s, progress({ chars: NaN }))).toBe(false)
    acceptProgress(s, progress({ sequence: 3 }))
    expect(acceptProgress(s, progress({ sequence: 2 }))).toBe(false)
    expect(acceptProgress(s, progress({ attemptId: 'old', attemptStartedAt: 999 }))).toBe(false)
  })
  it('最佳/最后规则一致，重练时不沿用旧成绩完成状态', () => {
    const older = { cpm: 100, submitted_at: '2026-12-01T00:00:00Z' }
    const newer = { cpm: 80, submitted_at: '2026-12-02T00:00:00Z' }
    expect(selectTaskRecord(older, newer, 'best')).toBe(older)
    expect(selectTaskRecord(older, newer, 'last')).toBe(newer)
    const s = { record: older }
    acceptProgress(s, progress())
    expect(liveStudent(s, Date.now(), 60).done).toBe(false)
    s.savedAttempt = true
    expect(liveStudent(s, Date.now(), 60)).toMatchObject({ done: true, cpm: 100 })
  })
})
