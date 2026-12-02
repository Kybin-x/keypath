import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import TypingEngine from '../src/components/TypingEngine.vue'

vi.mock('../src/lib/sound', () => ({ playKey: vi.fn() }))
vi.mock('../src/lib/supabase', () => ({ supabase: {} }))

let wrapper
beforeEach(() => { vi.useFakeTimers(); localStorage.clear() })
afterEach(() => { wrapper?.unmount(); vi.useRealTimers() })
function engine(props = {}) {
  wrapper = mount(TypingEngine, { props: { text: '你好世界abc', durationSec: 60, showKeyboard: false, ...props }, global: { plugins: [createPinia()] } })
  return wrapper.vm.$.setupState
}
// jsdom 的事件没有 isTrusted；以原生浏览器相同的字段调用真实组件处理器。
function input(vm, value, extra = {}) {
  const event = { isTrusted: true, target: { value }, inputType: 'insertText', ...extra }
  vm.onInput(event)
  return event
}

describe('任务计时和输入', () => {
  it('课堂模式拒绝可信的批量填入和输入法长文本快捷上屏', () => {
    const vm = engine({ strictInput: true, text: '你'.repeat(100) })
    input(vm, '你'.repeat(100))
    expect(wrapper.vm.stats().correctChars).toBe(0)
    vm.onCompStart({ isTrusted: true })
    vm.onCompEnd({ isTrusted: true, target: { value: '你'.repeat(100) } })
    expect(wrapper.vm.stats().correctChars).toBe(0)
    expect(vm.inputWarning).toContain('32')
    vm.onCompStart({ isTrusted: true })
    vm.onCompEnd({ isTrusted: true, target: { value: '你你' } })
    expect(wrapper.vm.stats().correctChars).toBe(2)
    input(vm, '你')
    expect(wrapper.vm.stats().correctChars).toBe(3)
  })
  it('未输入也会到时提交零分，且只结束一次', () => {
    engine({ autoStart: true, durationSec: 3 })
    vi.advanceTimersByTime(4000)
    const results = wrapper.emitted('finish')
    expect(results).toHaveLength(1)
    expect(results[0][0]).toMatchObject({ cpm: 0, correctChars: 0, accuracy: 0, durationSec: 3 })
  })
  it('停手后持续上报下降的速度，不把首批两个字放大到 240 CPM', () => {
    const vm = engine({ autoStart: true })
    input(vm, '你好')
    expect(wrapper.vm.stats().cpm).toBe(120)
    vi.advanceTimersByTime(10000)
    expect(wrapper.emitted('progress').at(-1)[0]).toMatchObject({ cpm: 12, correctChars: 2, durationSec: 10 })
  })
  it('拦截粘贴、拖放和脚本输入，不产生计数', () => {
    const vm = engine()
    input(vm, '你好世界', { inputType: 'insertFromPaste' })
    input(vm, '你好世界', { inputType: 'insertFromDrop' })
    input(vm, '你好世界', { isTrusted: false })
    expect(wrapper.vm.stats().correctChars).toBe(0)
    const event = { isTrusted: true, inputType: 'insertFromPaste', preventDefault: vi.fn() }
    vm.onBeforeInput(event)
    expect(event.preventDefault).toHaveBeenCalled()
  })
  it('正常中文组合输入按一次提交计数，组合期间也计时', () => {
    const vm = engine()
    vm.onCompStart({ isTrusted: true })
    vi.advanceTimersByTime(2000)
    input(vm, 'nihao', { inputType: 'insertCompositionText' })
    expect(wrapper.vm.stats().correctChars).toBe(0)
    const target = { value: '你好' }
    vm.onCompEnd({ isTrusted: true, target })
    input(vm, target.value)
    expect(wrapper.vm.stats()).toMatchObject({ correctChars: 2, cpm: 60, durationSec: 2 })
  })
  it('教师提前结束按准确流逝时间统计，后续输入不再计分', () => {
    const vm = engine({ autoStart: true })
    input(vm, '你')
    vi.advanceTimersByTime(1550)
    wrapper.vm.finish()
    input(vm, '好')
    wrapper.vm.finish()
    expect(wrapper.emitted('finish')).toHaveLength(1)
    expect(wrapper.emitted('finish')[0][0]).toMatchObject({ correctChars: 1, durationSec: 1.6, cpm: 39 })
  })
  it('重置后不会沿用上一轮计数或计时', () => {
    const vm = engine({ autoStart: true })
    input(vm, '你好')
    vi.advanceTimersByTime(10000)
    wrapper.vm.reset()
    vi.advanceTimersByTime(1000)
    expect(wrapper.vm.stats()).toMatchObject({ correctChars: 0, cpm: 0, durationSec: 1 })
  })
  it('教师缩短限时时不倒拨时钟抬高成绩', async () => {
    const vm = engine({ autoStart: true })
    input(vm, '你好')
    vi.advanceTimersByTime(20000)
    await wrapper.setProps({ durationSec: 5 })
    vi.advanceTimersByTime(200)
    expect(wrapper.emitted('finish')[0][0]).toMatchObject({ durationSec: 20.2, cpm: 6 })
  })
  it('按住按键重复输入不能继续刷字', () => {
    const vm = engine({ autoStart: true })
    const event = { key: 'a', repeat: true, isTrusted: true, preventDefault: vi.fn() }
    vm.onKeydown(event)
    expect(event.preventDefault).toHaveBeenCalled()
    expect(wrapper.vm.stats().typedChars).toBe(0)
  })
})
