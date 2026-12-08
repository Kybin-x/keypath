import { afterEach, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { vProtectCopy } from '../src/lib/protectCopy'

let wrapper
afterEach(() => {
  wrapper?.unmount()
  document.getSelection().removeAllRanges()
  document.body.innerHTML = ''
})
function setup() {
  wrapper = mount({
    directives: { protectCopy: vProtectCopy },
    template: '<div><div v-protect-copy class="passage">任务文稿不可复制</div><input value="正常输入" /></div>',
  }, { attachTo: document.body })
  return wrapper.find('.passage').element
}
function dispatch(target, type) {
  const event = new Event(type, { bubbles: true, cancelable: true })
  target.dispatchEvent(event)
  return event.defaultPrevented
}
it('展示文稿禁止选中、复制、剪切、右键复制和拖出', () => {
  const el = setup()
  expect(el.style.userSelect).toBe('none')
  for (const event of ['copy', 'cut', 'contextmenu', 'dragstart', 'selectstart']) expect(dispatch(el, event)).toBe(true)
})
it('全页选中包含文稿时不能绕过，离开任务后恢复正常复制', () => {
  const el = setup()
  const range = document.createRange()
  range.selectNodeContents(el)
  document.getSelection().addRange(range)
  expect(dispatch(document.body, 'copy')).toBe(true)
  wrapper.unmount()
  expect(dispatch(document.body, 'copy')).toBe(false)
})
it('不拦截输入框的文字选择、复制、标点和粘贴', () => {
  setup()
  const input = wrapper.find('input').element
  for (const event of ['copy', 'cut', 'selectstart', 'paste', 'beforeinput', 'keydown']) expect(dispatch(input, event)).toBe(false)
})
