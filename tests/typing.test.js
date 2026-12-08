import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { nextTick } from 'vue'
import TypingEngine from '../src/components/TypingEngine.vue'

vi.mock('../src/lib/sound', () => ({ playKey: vi.fn() }))
vi.mock('../src/lib/supabase', () => ({ supabase: {} }))

let wrapper
beforeEach(() => { vi.useFakeTimers(); localStorage.clear() })
afterEach(() => { wrapper?.unmount(); document.body.replaceChildren(); vi.useRealTimers() })
function engine(props = {}) {
  wrapper = mount(TypingEngine, { attachTo: document.body, props: { text: '你好世界abc', durationSec: 60, showKeyboard: false, ...props }, global: { plugins: [createPinia()] } })
  return wrapper.vm.$.setupState
}
// jsdom 的事件没有 isTrusted；以原生浏览器相同的字段调用真实组件处理器。
function input(vm, value, extra = {}) {
  const event = { isTrusted: true, target: { value }, inputType: 'insertText', ...extra }
  vm.onInput(event)
  return event
}

describe('任务计时和输入', () => {
  it.each([
    { text: 'abcdef', selector: '.kb-toggle' },
    { text: '你好世界', selector: '.py-close', reopen: '.py-reopen-btn' },
  ])('切换提示控件后输入焦点回到原生输入区：$text', async ({ text, selector, reopen }) => {
    engine({ text, showKeyboard: true })
    await nextTick()
    const field = wrapper.get('textarea[aria-label="打字输入区"]')
    expect(document.activeElement).toBe(field.element)
    const button = wrapper.get(selector)
    // 模拟浏览器点击按钮时先转移焦点，再执行 click 的顺序。
    button.element.focus()
    expect(document.activeElement).toBe(button.element)
    await button.trigger('click')
    expect(document.activeElement).toBe(field.element)
    const second = wrapper.get(reopen || selector)
    second.element.focus()
    await second.trigger('click')
    expect(document.activeElement).toBe(field.element)
  })
  it('失焦后点击文稿可恢复输入，Tab可正常离开输入区', async () => {
    const vm = engine({ autoFocus: false })
    const field = wrapper.get('textarea')
    await wrapper.get('.textarea-wrap').trigger('click')
    expect(document.activeElement).toBe(field.element)
    const tab = { key: 'Tab', isTrusted: true, preventDefault: vi.fn() }
    vm.onKeydown(tab)
    expect(tab.preventDefault).not.toHaveBeenCalled()
    expect(wrapper.vm.stats().typedChars).toBe(0)
  })
  it.each([false, true])('自由练习/任务均接受超过32字的中文整句：任务=%s', preventPaste => {
    const sentence = '中文整句录入应该符合平常的输入习惯，长句中也可以包含逗号、句号和省略号……无需刻意分成短词。'
    const vm = engine({ preventPaste, text: sentence, loop: false })
    vm.onCompStart({ isTrusted: true })
    vi.advanceTimersByTime(10000)
    input(vm, 'zhongwen', { inputType: 'insertCompositionText', isComposing: true })
    vm.onCompEnd({ isTrusted: true, data: sentence, target: { value: sentence } })
    expect(wrapper.emitted('finish')[0][0]).toMatchObject({ correctChars: sentence.length, errors: 0, accuracy: 100 })
  })
  it.each(['insertText', 'insertReplacementText'])('标点、成对括号和输入法替换事件正常计数：%s', inputType => {
    const punctuation = '，。！？；：“”‘’（）【】《》……——,.!?()[]{}'
    const vm = engine({ preventPaste: true, text: punctuation, loop: false })
    const event = { isTrusted: true, inputType, preventDefault: vi.fn() }
    vm.onBeforeInput(event)
    expect(event.preventDefault).not.toHaveBeenCalled()
    input(vm, punctuation, { inputType })
    expect(wrapper.emitted('finish')[0][0]).toMatchObject({ correctChars: punctuation.length, errors: 0 })
  })
  it('输入法确认后补发input不重复计分，下一次正常输入不丢字', () => {
    const vm = engine({ text: '你好你好', loop: false })
    vm.onCompStart({ isTrusted: true })
    vm.onCompEnd({ isTrusted: true, data: '你好', target: { value: '你好' } })
    input(vm, '你好', { inputType: 'insertFromComposition', data: '你好' })
    expect(wrapper.vm.stats().correctChars).toBe(2)
    vm.onKeydown({ key: 'n', isTrusted: true })
    input(vm, '你好')
    expect(wrapper.emitted('finish')[0][0].correctChars).toBe(4)
  })
  it('取消输入不把拼音计入正文，缺少compositionstart的已确认文字仍可输入', () => {
    const vm = engine()
    vm.onCompStart({ isTrusted: true })
    vm.onCompEnd({ isTrusted: true, data: '', target: { value: 'nihao' } })
    expect(wrapper.vm.stats().typedChars).toBe(0)
    vm.onCompEnd({ isTrusted: true, data: '你好', target: { value: '' } })
    expect(wrapper.vm.stats().correctChars).toBe(2)
  })
  it('输入法确认键和退格不被当成正文换行或删字', () => {
    const vm = engine()
    input(vm, '你')
    for (const key of ['Enter', 'Backspace']) {
      const event = { isTrusted: true, key, keyCode: 229, isComposing: true, repeat: true, preventDefault: vi.fn() }
      vm.onKeydown(event)
      expect(event.preventDefault).not.toHaveBeenCalled()
    }
    expect(wrapper.vm.stats()).toMatchObject({ correctChars: 1, errors: 0 })
  })
  it('整句跨越短文循环边界不丢字', () => {
    const vm = engine({ text: '你好', loop: true })
    vm.onCompStart({ isTrusted: true })
    vm.onCompEnd({ isTrusted: true, data: '你好你好你', target: { value: '你好你好你' } })
    expect(wrapper.vm.stats()).toMatchObject({ correctChars: 5, errors: 0, loops: 2 })
  })
  it('自由练习允许粘贴和替换文字，任务仍拒绝明确的剪贴板输入', () => {
    const vm = engine()
    const event = { isTrusted: true, inputType: 'insertFromPaste', preventDefault: vi.fn() }
    vm.onBeforeInput(event)
    expect(event.preventDefault).not.toHaveBeenCalled()
    input(vm, '你好', { inputType: 'insertFromPaste' })
    expect(wrapper.vm.stats().correctChars).toBe(2)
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
  it('任务拦截明确的粘贴、拖放和脚本输入，不产生计数', () => {
    const vm = engine({ preventPaste: true })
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
  it('长按退格正常删除，不会被反作弊限制阻止', () => {
    const vm = engine()
    input(vm, '你好')
    const event = { key: 'Backspace', repeat: true, isTrusted: true, preventDefault: vi.fn() }
    vm.onKeydown(event)
    vm.onKeydown(event)
    expect(wrapper.vm.stats().typedChars).toBe(0)
  })
})
