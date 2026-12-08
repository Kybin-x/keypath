import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useUserStore } from '../src/stores/user'
import TaskRun from '../src/views/TaskRun.vue'
import TypingEngine from '../src/components/TypingEngine.vue'
import ResultCard from '../src/components/ResultCard.vue'

const mocks = vi.hoisted(() => ({ from: vi.fn(), save: vi.fn(), send: vi.fn(), success: vi.fn(), error: vi.fn(), callbacks: [] }))
vi.mock('../src/lib/records', () => ({ saveTaskRecord: mocks.save }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: 'task' } }), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('naive-ui', () => ({
  NCard: { template: '<div><slot /></div>' }, NSpin: { template: '<div><slot /></div>' },
  NSpace: { template: '<div><slot /></div>' }, NTag: { template: '<span><slot /></span>' },
  NButton: { template: '<button><slot /></button>' },
  useMessage: () => ({ success: mocks.success, error: mocks.error, warning: vi.fn(), info: vi.fn() }),
}))
vi.mock('../src/lib/supabase', () => ({ supabase: {
  from: mocks.from, removeChannel: vi.fn(), channel: () => {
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
  mocks.from.mockImplementation(table => {
    const data = table === 'tasks' ? { id: 'task', title: '测试任务', text_id: 'text', duration_sec: 60,
      start_at: '2020-01-01', deadline: '2099-01-01', status: 'open', allow_retry: false }
      : table === 'texts' ? { content: '测试内容', lang: 'zh' } : []
    const q = { then: resolve => resolve({ data, error: null }) }
    for (const name of ['select', 'eq', 'single', 'order', 'limit']) q[name] = () => q
    return q
  })
})
afterEach(() => wrapper?.unmount())
async function mountTask() {
  wrapper = shallowMount(TaskRun, { global: {
    renderStubDefaultSlot: true,
    stubs: { TypingEngine: { name: 'TypingEngine', props: TypingEngine.props, template: '<div />', methods: { stats: () => result } } },
  } })
  await flushPromises()
  return wrapper.vm.$.setupState
}
it('进入任务的文稿预览不能复制，练习使用正常输入规则', async () => {
  const vm = await mountTask()
  const passage = wrapper.find('.task-passage')
  const copy = new Event('copy', { cancelable: true, bubbles: true })
  passage.element.dispatchEvent(copy)
  expect(copy.defaultPrevented).toBe(true)
  expect(passage.element.style.userSelect).toBe('none')
  vm.startAttempt(); await flushPromises()
  expect(wrapper.findComponent(TypingEngine).props()).toMatchObject({ preventPaste: true, protectText: true })
})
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
