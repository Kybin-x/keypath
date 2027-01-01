import { expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import KeyDrills from '../src/components/KeyDrills.vue'
import { KEY_DRILLS } from '../src/data/texts'

it('所有键位入口均可启动对应练习，左右手指法按列配对', async () => {
  const wrapper = mount(KeyDrills)
  const buttons = wrapper.findAll('button')
  expect(buttons).toHaveLength(21)
  for (const button of buttons) await button.trigger('click')
  const drills = wrapper.emitted('start').map(([drill]) => drill)
  expect(new Set(drills)).toEqual(new Set(KEY_DRILLS))
  for (const d of drills) expect(d.gen().length).toBeGreaterThan(0)

  const [left, right] = wrapper.findAll('.hand').map(hand =>
    hand.findAll('button').map(button => button.attributes('aria-label').split(' ')[0].slice(1)))
  expect(left).toEqual(['小指', '无名指', '中指', '食指主行', '食指扩展'])
  expect(right).toEqual(left)
  wrapper.unmount()
})
