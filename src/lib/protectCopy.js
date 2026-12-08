// 仅保护展示文稿；不在全站拦截按键，也不触碰打字输入框。
const cleanup = new WeakMap()

function install(el, enabled) {
  cleanup.get(el)?.()
  cleanup.delete(el)
  if (!enabled) return
  const doc = el.ownerDocument
  const previous = { userSelect: el.style.userSelect, webkitUserSelect: el.style.webkitUserSelect }
  el.style.userSelect = 'none'
  el.style.webkitUserSelect = 'none'
  const prevent = event => event.preventDefault()
  const guardSelection = event => {
    if (el.contains(event.target)) { event.preventDefault(); return }
    const selection = doc.getSelection()
    for (let i = 0; i < (selection?.rangeCount || 0); i++) {
      if (selection.getRangeAt(i).intersectsNode(el)) { event.preventDefault(); return }
    }
  }
  const events = ['copy', 'cut', 'contextmenu', 'dragstart', 'selectstart']
  events.forEach(event => el.addEventListener(event, prevent))
  // Ctrl+A 全页选中后复制，事件可能落在 body 上，同样检查选择范围。
  doc.addEventListener('copy', guardSelection)
  doc.addEventListener('cut', guardSelection)
  cleanup.set(el, () => {
    events.forEach(event => el.removeEventListener(event, prevent))
    doc.removeEventListener('copy', guardSelection)
    doc.removeEventListener('cut', guardSelection)
    Object.assign(el.style, previous)
  })
}

export const vProtectCopy = {
  mounted: (el, binding) => install(el, binding.value !== false),
  updated: (el, binding) => { if (binding.value !== binding.oldValue) install(el, binding.value !== false) },
  beforeUnmount: el => { cleanup.get(el)?.(); cleanup.delete(el) },
}
