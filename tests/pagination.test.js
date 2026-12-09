import { expect, it, vi } from 'vitest'
import { fetchAllRows } from '../src/lib/pagination'

it('成绩超过1000条也全部读取，且包含最后一条新任务成绩', async () => {
  const rows = Array.from({ length: 1371 }, (_, id) => ({ id, task_id: id === 1370 ? 'latest' : 'old' }))
  const range = vi.fn((from, to) => Promise.resolve({ data: rows.slice(from, to + 1) }))
  const result = await fetchAllRows(() => ({ range }))
  expect(result).toEqual(rows)
  expect(result.at(-1).task_id).toBe('latest')
  expect(range.mock.calls).toEqual([[0, 499], [500, 999], [1000, 1499], [1371, 1870]])
})

it('服务端返回少于请求数量时仍读取后续页', async () => {
  const rows = Array.from({ length: 12 }, (_, id) => ({ id }))
  const range = (from, to) => Promise.resolve({ data: rows.slice(from, Math.min(to + 1, from + 3)) })
  expect(await fetchAllRows(() => ({ range }), 5)).toEqual(rows)
})

it('后续页读取失败必须报错，不能把部分记录当成全部成绩', async () => {
  const range = vi.fn().mockResolvedValueOnce({ data: [{ id: 1 }] })
    .mockResolvedValueOnce({ error: new Error('网络断开') })
  await expect(fetchAllRows(() => ({ range }))).rejects.toThrow('网络断开')
})
