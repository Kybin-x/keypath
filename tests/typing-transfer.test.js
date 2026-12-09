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
