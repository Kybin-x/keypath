import PearlDive from '../src/views/games/PearlDive.vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { nextTick } from 'vue'
import GlowGarden from '../src/views/games/GlowGarden.vue'
import StarOrbit from '../src/views/games/StarOrbit.vue'
import { reviewDrill, reviewKeys } from '../src/lib/review'
import { useGameRound } from '../src/lib/gameRound'

const save = vi.hoisted(() => vi.fn())
vi.mock('../src/lib/gameWords', () => ({ getGameWords: async () => ({ en: ['cat'], zh: ['练习'] }) }))
vi.mock('../src/lib/records', () => ({ saveLog: save }))
vi.mock('../src/stores/user', () => ({ useUserStore: () => ({ isLogin: true }) }))
vi.mock('../src/lib/sound', () => ({ playKey: vi.fn(), playFx: vi.fn(), getMuted: () => true }))
vi.mock('vue-router', () => ({ useRouter: () => ({}) }))

let wrapper
beforeEach(() => {
  vi.useFakeTimers()
  save.mockReset().mockResolvedValue({ saved: true, unlocked: [] })
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.restoreAllMocks()
  vi.useRealTimers()
})
async function click(text) {
  await wrapper.findAll('button').find(b => b.text().includes(text)).trigger('click')
  await flushPromises()
}
it('花园完整拼词、连击、重开计时及保存', async () => {
  wrapper = mount(GlowGarden)
  await click('开始种花')
  const input = wrapper.get('input')
  await input.setValue('x')
  await input.setValue('cat')
  await input.setValue('cat')
  await vi.advanceTimersByTimeAsync(60000)
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    game: 'garden', result: expect.objectContaining({ score: 32, errors: 1, accuracy: 86, durationSec: 60 }),
  }))
  await click('再来一局')
  expect(wrapper.text()).toContain('已开花 0 朵')
  await vi.advanceTimersByTimeAsync(60000)
  expect(save).toHaveBeenCalledTimes(1)
})
it('中文输入法只统计上屏文字，粘贴被拦截', async () => {
  wrapper = mount(GlowGarden)
  await wrapper.findAll('input[type=radio]')[1].setValue(true)
  await click('开始种花')
  const input = wrapper.get('.garden input')
  expect(input.element.dispatchEvent(new Event('paste', { cancelable: true }))).toBe(false)
  input.element.value = 'lian'
  input.element.dispatchEvent(new InputEvent('input', { isComposing: true }))
  input.element.value = '练习'
  await input.trigger('compositionend')
  await input.trigger('input')
  expect(wrapper.text()).toContain('已开花 1 朵')
  await vi.advanceTimersByTimeAsync(60000)
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ lang: 'zh', result: expect.objectContaining({ errors: 0, score: 20 }) }))
})
it('星图只在回忆阶段计分，三次失误后只提交一次', async () => {
  wrapper = mount(StarOrbit)
  vi.spyOn(Math, 'random').mockReturnValue(0)
  await click('开始记忆')
  const press = key => window.dispatchEvent(new KeyboardEvent('keydown', { key }))
  press('s')
  await vi.advanceTimersByTimeAsync(3000)
  for (let i = 0; i < 3; i++) press('a')
  await nextTick()
  expect(wrapper.text()).toContain('得分 45')
  for (let i = 0; i < 3; i++) {
    await vi.advanceTimersByTimeAsync(4000)
    press('s')
  }
  await flushPromises()
  expect(save).toHaveBeenCalledTimes(1)
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ game: 'orbit', result: expect.objectContaining({ errors: 3, score: 45 }) }))
  await click('再来一局')
  expect(wrapper.text()).toContain('得分 0')
})
it('上一局迟到的保存确认不会覆盖新一局状态', async () => {
  const r = useGameRound('garden')
  let resolve
  save.mockImplementationOnce(() => new Promise(done => { resolve = done }))
  r.begin()
  const first = r.finish('en', { accuracy: 90 })
  r.begin()
  save.mockResolvedValueOnce({ saved: false, unlocked: [] })
  await r.finish('en', { accuracy: 85 })
  resolve({ saved: true, unlocked: [] })
  await first
  expect(r.status.value).toContain('未能保存')
})
it('复练按错误次数选择前五个可见字符并保留中文标点', () => {
  const keys = reviewKeys({ ' ': 8, '错': 7, '字': 3, '，': 6, 'a': 4, '3': 5, 'x': 2, 'abc': 9 })
  expect(keys).toEqual(['错','，','3','a','字'])
  expect(reviewDrill(keys).gen()).toMatch(/^错错错错 ，，，， 3333 aaaa 字字字字/)
  expect(reviewDrill(['学','习']).gen()).not.toContain(' ')
})
it('寻珠必须实际拼写，提示和错误扣分，通关只保存一次并列出复习词', async () => {
  wrapper = mount(PearlDive)
  await click('开始潜水')
  const input = wrapper.get('input')
  expect(wrapper.text()).toContain('猫')
  expect(wrapper.get('.letters').text()).toBe('c')
  expect(input.element.dispatchEvent(new Event('paste', { cancelable: true }))).toBe(false)
  await click('提示')
  expect(wrapper.get('.letters').text()).toBe('ca')
  await input.setValue('x')
  for (let i = 0; i < 8; i++) {
    await input.setValue('cat')
    await input.setValue('cat')
    await vi.advanceTimersByTimeAsync(900)
  }
  expect(wrapper.get('.review').text()).toContain('cat')
  expect(save).toHaveBeenCalledTimes(1)
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    game: 'reef', lang:'en', result: expect.objectContaining({ errors:1, accuracy:96, score:194 }),
  }))
  await click('再来一局')
  expect(wrapper.text()).toContain('珍珠 0 / 8')
  expect(wrapper.text()).toContain('得分 0')
})
it('花园按管理端设置的短局时长和连击上限计算成绩', async () => {
  wrapper = mount(GlowGarden,{ props:{ settings:{ seconds:30, bonus:0 } } })
  await click('开始种花')
  await wrapper.get('input').setValue('cat')
  await wrapper.get('input').setValue('cat')
  await vi.advanceTimersByTimeAsync(30000)
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    game:'garden', result:expect.objectContaining({ cpm:12, durationSec:30, score:30 }),
  }))
})
it('深海寻珠按自定义目标结算，免费提示仍会加入复习', async () => {
  wrapper = mount(PearlDive, {props:{settings:{total:15, hintCost:0}}})
  await click('开始潜水')
  expect(wrapper.get('.pearls').findAll('i')).toHaveLength(15)
  await click('提示免费')
  for (let i = 0; i < 15; i++) {
    await wrapper.get('input').setValue('cat')
    await vi.advanceTimersByTimeAsync(900)
  }
  expect(wrapper.get('.sub').element.style.left).toBe('95%')
  expect(wrapper.get('.review').text()).toContain('cat')
  expect(save).toHaveBeenCalledTimes(1)
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    game:'reef', result:expect.objectContaining({ score:375, accuracy:100 }),
  }))
})

it('寻珠五层远征跨层保留积分，最后一层完成才保存',async()=>{
  wrapper=mount(PearlDive,{props:{settings:{total:3,hintCost:4}}})
  await wrapper.findAll('input[type=radio]')[2].setValue(true)
  await click('开始潜水')
  for(let i=1;i<=15;i++){
    expect(save).not.toHaveBeenCalled()
    await wrapper.get('.reef input').setValue('cat')
    await vi.advanceTimersByTimeAsync(900)
    if(i===3)expect(wrapper.get('.pilot').text()).toContain('第 2 关')
  }
  expect(wrapper.get('.result-stage').text()).toContain('胜利')
  expect(save).toHaveBeenCalledTimes(1)
  expect(save).toHaveBeenCalledWith(expect.objectContaining({game:'reef',result:expect.objectContaining({score:375})}))
  await click('重新选择')
  expect(wrapper.get('.settings').text()).toContain('五层远征')
})
