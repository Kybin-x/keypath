import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useUserStore } from '../src/stores/user'
import TaskRun from '../src/views/TaskRun.vue'
import TypingEngine from '../src/components/TypingEngine.vue'
import ResultCard from '../src/components/ResultCard.vue'

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), save: vi.fn(), send: vi.fn(), success: vi.fn(), error: vi.fn(), callbacks: [] }))
vi.mock('../src/lib/records', () => ({ saveTaskRecord: mocks.save }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: 'task' } }), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('naive-ui', () => ({
  NCard: { template: '<div><slot /></div>' }, NSpin: { template: '<div><slot /></div>' },
  NSpace: { template: '<div><slot /></div>' }, NTag: { template: '<span><slot /></span>' },
  NButton: { template: '<button><slot /></button>' },
  useMessage: () => ({ success: mocks.success, error: mocks.error, warning: vi.fn(), info: vi.fn() }),
}))
vi.mock('../src/lib/supabase', () => ({ supabase: {
  rpc: mocks.rpc, from: mocks.from, removeChannel: vi.fn(), channel: () => {
    const channel = { send: mocks.send, subscribe: () => channel, on: (_kind, _filter, callback) => { mocks.callbacks.push(callback); return channel } }
    return channel
  },
} }))
let wrapper
const result = { cpm: 10, wpm: 2, accuracy: 100, errors: 0, correctChars: 10, typedChars: 10, durationSec: 60, activeSec: 30 }
const cacheKey = 'keypath_pending_task:student:task'
beforeEach(() => {
  localStorage.clear(); setActivePinia(createPinia()); useUserStore().setUser({ id: 'student', name: '测试学生' })
  mocks.save.mockReset(); mocks.callbacks.length = 0; mocks.send.mockResolvedValue('ok')
  mocks.rpc.mockReset().mockImplementation(async () => ({
    data: { task: (await mocks.from('tasks')).data, now: '2026-01-01', available: true }
  }))
  mocks.from.mockImplementation(table => {
    const data = table === 'tasks' ? { id: 'task', title: '测试任务', text_id: 'text', duration_sec: 60,
      start_at: '2020-01-01', deadline: '2099-01-01', status: 'open', allow_retry: false }
      : table === 'texts' ? { content: '测试内容', lang: 'zh' } : []
    const q = { then: resolve => resolve({ data, error: null }) }
    for (const name of ['select', 'eq', 'single', 'order', 'limit']) q[name] = () => q
    q.upsert = row => { mocks.send(row); return q }
    return q
  })
})
afterEach(() => wrapper?.unmount())
async function mountTask() {
  wrapper = shallowMount(TaskRun, { global: { renderStubDefaultSlot: true } })
  await flushPromises()
  return wrapper.vm.$.setupState
}
it('写入失败显示未保存并保留备份；重试沿用同一ID，成功后才广播完成', async () => {
  mocks.save.mockRejectedValueOnce(new Error('网络断开')).mockResolvedValueOnce({ unlocked: [], record: { id: 'record', cpm: 10 } })
  const vm = await mountTask()
  vm.startAttempt(); await flushPromises()
  wrapper.findComponent(TypingEngine).vm.$emit('finish', result)
  await flushPromises()
  expect(wrapper.findComponent(ResultCard).props()).toMatchObject({ saved: false, saveStatus: 'error', retryAllowed: false })
  expect(JSON.parse(localStorage.getItem(cacheKey)).result).toEqual(result)
  expect(mocks.send.mock.calls.some(([event]) => event.payload.done)).toBe(false)
  wrapper.findComponent(ResultCard).vm.$emit('resubmit')
  await flushPromises()
  expect(mocks.save.mock.calls[0][3].id).toBe(mocks.save.mock.calls[1][3].id)
  expect(wrapper.findComponent(ResultCard).props()).toMatchObject({ saved: true, saveStatus: 'saved' })
  expect(localStorage.getItem(cacheKey)).toBeNull()
  expect(mocks.send.mock.calls.at(-1)[0].payload.done).toBe(true)
})
it('刷新后恢复并提交未保存的成绩，不能丢失原记录ID', async () => {
  localStorage.setItem(cacheKey, JSON.stringify({ id: 'original-id', result, lang: 'zh', attemptStartedAt: 1000 }))
  mocks.save.mockResolvedValue({ unlocked: [], record: { id: 'original-id' } })
  await mountTask()
  expect(mocks.save).toHaveBeenCalledWith('task', result, 'zh', { id: 'original-id', studentId: 'student' })
  expect(wrapper.findComponent(ResultCard).props('saved')).toBe(true)
})
it('提交期间重复结束/重复提交不创建并发写入', async () => {
  let resolve
  mocks.save.mockImplementation(() => new Promise(r => { resolve = r }))
  const vm = await mountTask()
  vm.startAttempt(); await flushPromises()
  vm.onFinish(result)
  vm.onFinish(result)
  vm.submitResult()
  expect(mocks.save).toHaveBeenCalledTimes(1)
  expect(mocks.success).not.toHaveBeenCalled()
  resolve({ unlocked: [], record: { id: 'record' } }); await flushPromises()
  expect(mocks.success).toHaveBeenCalledTimes(1)
})

it('预览禁复制，只有任务输入区启用防粘贴，沿用原有打字引擎', async () => {
  const vm = await mountTask()
  const preview = wrapper.get('.task-passage').element
  expect(preview.style.userSelect).toBe('none')
  const copy = new Event('copy', { bubbles: true, cancelable: true })
  preview.dispatchEvent(copy)
  expect(copy.defaultPrevented).toBe(true)
  vm.startAttempt(); await flushPromises()
  expect(wrapper.findComponent(TypingEngine).props('preventPaste')).toBe(true)
})

it('未到服务器开始时间时不读取文稿，直接点击也不能开始', async () => {
  mocks.rpc.mockResolvedValue({ data: { task: { start_at: '2026-01-02', deadline: '2026-01-03', status: 'open', text_id: 'text' }, now: '2026-01-01', available: false } })
  const vm = await mountTask()
  expect(vm.blocked).toBe('任务尚未开始')
  expect(wrapper.find('.task-passage').exists()).toBe(false)
  await vm.startAttempt()
  expect(vm.phase).toBe('preview')
  expect(mocks.from).not.toHaveBeenCalledWith('texts')
})
it('预览后教师改期，开始前再次向服务器确认并收起文稿', async () => {
  const vm = await mountTask()
  mocks.rpc.mockResolvedValue({ data: { task: vm.task, now: '2099-01-02', available: false } })
  await vm.startAttempt()
  expect(vm.phase).toBe('preview')
  expect(vm.text).toBeNull()
  expect(vm.blocked).toBe('任务已结束')
})
