import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import TypingEngine from '../src/components/TypingEngine.vue'

vi.mock('../src/lib/sound', () => ({ playKey: vi.fn() }))
vi.mock('../src/lib/supabase', () => ({ supabase: {} }))
let wrapper
beforeEach(() => { localStorage.clear() })
afterEach(() => { wrapper?.unmount() })
function setup(preventPaste = true, text = 'abc中文，。123!') {
  wrapper = mount(TypingEngine, { props: { text, preventPaste, showKeyboard: false }, global: { plugins: [createPinia()] } })
  return wrapper.get('input').element
}
function input(el, value, inputType = 'insertText') {
  el.value = value
  el.dispatchEvent(new InputEvent('input', { bubbles: true, data: value, inputType }))
}

it.each(['paste', 'drop', 'dragover'])('任务输入区阻止原生%s事件', type => {
  const el = setup()
  const event = new Event(type, { bubbles: true, cancelable: true })
  el.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  expect(wrapper.vm.stats().typedChars).toBe(0)
})
it.each(['insertFromPaste', 'insertFromPasteAsQuotation', 'insertFromDrop'])('粘贴后备事件%s不能计入成绩', inputType => {
  const el = setup()
  const event = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data: 'abc' })
  el.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  input(el, 'abc', inputType)
  expect(wrapper.vm.stats().typedChars).toBe(0)
  expect(el.value).toBe('')
})
it('拒绝粘贴之后，普通字母、数字和标点仍正常计数', () => {
  const el = setup(true, 'abc123,.!')
  input(el, 'abc123', 'insertFromPaste')
  for (const ch of 'abc123,.!') input(el, ch)
  expect(wrapper.emitted('finish')[0][0]).toMatchObject({ typedChars: 9, correctChars: 9, errors: 0 })
})
it('任务中的中文整句输入法不受防粘贴限制', () => {
  const sentence = '中文长句输入应该保持原来的习惯，正常选词和标点不能被当成复制粘贴，所以这段长句应当完整录入。'
  const el = setup(true, sentence)
  el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
  const before = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertCompositionText', data: sentence })
  el.dispatchEvent(before)
  expect(before.defaultPrevented).toBe(false)
  input(el, sentence, 'insertCompositionText')
  expect(wrapper.vm.stats().typedChars).toBe(0)
  el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: sentence }))
  expect(wrapper.emitted('finish')[0][0]).toMatchObject({ correctChars: sentence.length, errors: 0 })
})
it('自由练习保留原有输入与粘贴行为', () => {
  const el = setup(false)
  const event = new Event('paste', { bubbles: true, cancelable: true })
  el.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(false)
  input(el, 'abc', 'insertFromPaste')
  expect(wrapper.vm.stats().correctChars).toBe(3)
})

it('默认不能暂停，允许后暂停冻结计时并阻止输入，继续后按剩余时长结束', async () => {
  vi.useFakeTimers()
  try {
    const el = setup()
    expect(wrapper.find('.pause-toggle').exists()).toBe(false)
    await wrapper.setProps({ allowPause: true, durationSec: 10 })
    expect(wrapper.get('.pause-toggle').element.disabled).toBe(true)
    input(el, 'a')
    await vi.advanceTimersByTimeAsync(4000)
    await wrapper.get('.pause-toggle').trigger('click')
    expect(el.disabled).toBe(true)
    expect(wrapper.get('.textarea-outer').element.style.display).toBe('none')
    input(el, 'b')
    await wrapper.get('input').trigger('keydown', { key: 'Backspace' })
    await vi.advanceTimersByTimeAsync(20000)
    expect(wrapper.vm.stats()).toMatchObject({ durationSec: 4, correctChars: 1, typedChars: 1 })
    expect(wrapper.emitted('finish')).toBeUndefined()
    await wrapper.get('.pause-toggle').trigger('click')
    input(el, 'b')
    await vi.advanceTimersByTimeAsync(6000)
    expect(wrapper.emitted('finish')[0][0]).toMatchObject({ durationSec: 10, correctChars: 2 })
    expect(wrapper.emitted('pause-change').map(e => e[1])).toEqual([true, false])
  } finally { vi.useRealTimers() }
})
it('教师关闭暂停会立即恢复计时，暂停时仍可由任务截止强制结束', async () => {
  vi.useFakeTimers()
  try {
    const el = setup()
    await wrapper.setProps({ allowPause: true, durationSec: 10 })
    input(el, 'a')
    await vi.advanceTimersByTimeAsync(1000)
    await wrapper.get('.pause-toggle').trigger('click')
    await wrapper.setProps({ allowPause: false })
    expect(el.disabled).toBe(false)
    await vi.advanceTimersByTimeAsync(2000)
    await wrapper.setProps({ allowPause: true })
    await wrapper.get('.pause-toggle').trigger('click')
    await vi.advanceTimersByTimeAsync(10000)
    wrapper.vm.finish()
    expect(wrapper.emitted('finish')[0][0]).toMatchObject({ durationSec: 3, typedChars: 1, endedPaused: true })
  } finally { vi.useRealTimers() }
})

it('课堂打字同步显示释义，支持退格、暂停和短文循环', async () => {
  const el = setup(true, 'Cat dog')
  await wrapper.setProps({ allowPause:true, durationSec:60, meanings:{ cat:'小猫' } })
  const hint = () => wrapper.get('.english-hint').text()
  expect(hint()).toContain('小猫')
  input(el, 'Cat ')
  await wrapper.vm.$nextTick()
  expect(hint()).toContain('狗')
  await wrapper.get('input').trigger('keydown', { key: 'Backspace' })
  expect(hint()).toContain('小猫')
  await wrapper.get('.pause-toggle').trigger('click')
  expect(wrapper.find('.english-hint').exists()).toBe(false)
  await wrapper.get('.pause-toggle').trigger('click')
  input(el, ' dog')
  await wrapper.vm.$nextTick()
  expect(hint()).toContain('小猫')
  expect(wrapper.vm.stats().typedChars).toBe(7)
})
it('键位练习不显示误导性的单词释义', async () => {
  setup(false, 'asdf jkl;')
  expect(wrapper.find('.english-hint').exists()).toBe(false)
  await wrapper.setProps({ translateEnglish:false, text:'cat' })
  expect(wrapper.find('.english-hint').exists()).toBe(false)
})

it('不限时练习按最后输入的准确时间结算，CPM 与 WPM 保留两位小数', () => {
  vi.useFakeTimers()
  try {
    const el = setup(false,'abc')
    input(el,'a')
    vi.advanceTimersByTime(1150)
    input(el,'bc')
    expect(wrapper.emitted('finish')[0][0]).toMatchObject({
      durationSec:1.15, cpm:156.52, wpm:31.3, accuracy:100, usedTransfer:false,
    })
  } finally { vi.useRealTimers() }
})
it.each(['insertFromPaste','insertFromDrop'])('自由练习 %s 标记为非竞榜输入，再来一次清除标记', type => {
  const el = setup(false,'abc')
  input(el,'ab',type)
  input(el,'c')
  expect(wrapper.emitted('finish')[0][0].usedTransfer).toBe(true)
  wrapper.vm.reset()
  input(el,'abc')
  expect(wrapper.emitted('finish')[1][0].usedTransfer).toBe(false)
})
