import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import DuelPlay from '../src/views/games/DuelPlay.vue'
import { createDuel, acceptMove, targets } from '../src/lib/duel'

const save = vi.hoisted(()=>vi.fn())
vi.mock('../src/lib/records',()=>({ saveLog:save }))
vi.mock('../src/stores/user',()=>({ useUserStore:()=>({isLogin:true}) }))
vi.mock('../src/lib/sound',()=>({ playFx:vi.fn() }))
vi.mock('../src/lib/confetti',()=>({ confetti:vi.fn() }))

let wrapper, round, net
function open(game, solo=false) {
  round = createDuel(game,[{key:'a',name:'甲'},{key:'bot',name:'乙'}],'zh',
    {seconds:60,goal:2},Date.now()+1000,'test')
  net = {key:'a',now:Date.now,submit:vi.fn(),expire:vi.fn(),host:{value:false},code:{value:'T12345'}}
  wrapper = mount(DuelPlay,{props:{round,net,botInterval:solo ? 4 : 0,rules:'规则'}})
}
async function update() {
  await wrapper.setProps({round:JSON.parse(JSON.stringify(round))})
}
beforeEach(()=>{
  vi.useFakeTimers()
  save.mockReset().mockResolvedValue({saved:true,unlocked:[]})
})
afterEach(()=>{
  wrapper?.unmount()
  vi.useRealTimers()
})

it('等待倒计时完毕，中文输入法上屏仅提交一次，重复快照仅记录一次个人成绩', async()=>{
  open('tug')
  const input = wrapper.get('input')
  expect(input.element.disabled).toBe(true)
  await vi.advanceTimersByTimeAsync(1100)
  expect(input.element.dispatchEvent(new Event('paste',{cancelable:true}))).toBe(false)
  await input.trigger('compositionstart')
  await input.setValue('pinyin')
  expect(net.submit).not.toHaveBeenCalled()
  input.element.value = targets(round,'a')[0].word
  await input.trigger('compositionend')
  await input.trigger('input')
  expect(net.submit).toHaveBeenCalledTimes(1)
  expect(acceptMove(round,net.submit.mock.calls[0][0],Date.now())).toBe(true)
  await update()
  await input.setValue(targets(round,'a')[0].word)
  expect(acceptMove(round,net.submit.mock.calls[1][0],Date.now())).toBe(true)
  await update()
  await update()
  await flushPromises()
  expect(wrapper.text()).toContain('胜利')
  expect(save).toHaveBeenCalledTimes(1)
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    game:'tug',lang:'zh',result:expect.objectContaining({score:20,accuracy:100,errors:0}),
  }))
})

it('抢同一格失败可以立刻改答别格，中途取消不写成绩',async()=>{
  open('flags')
  await vi.advanceTimersByTimeAsync(1100)
  const input = wrapper.get('input')
  await input.setValue(targets(round,'a')[0].word)
  expect(acceptMove(round,{...net.submit.mock.calls[0][0],key:'bot'},Date.now())).toBe(true)
  await update()
  expect(wrapper.text()).toContain('已被抢占')
  await input.setValue(targets(round,'a')[0].word)
  expect(net.submit).toHaveBeenCalledTimes(2)
  expect(net.submit.mock.calls[1][0].index).toBe(1)
  wrapper.unmount()
  wrapper = null
  await vi.advanceTimersByTimeAsync(65000)
  expect(save).not.toHaveBeenCalled()
})
it('电脑抢答后切换题目，玩家零分不写入游戏榜',async()=>{
  open('blitz',true)
  await vi.advanceTimersByTimeAsync(1100)
  const input = wrapper.get('input')
  await input.setValue(targets(round,'a')[0].word[0])
  await vi.advanceTimersByTimeAsync(4100)
  expect(input.element.value).toBe('')
  await vi.advanceTimersByTimeAsync(4100)
  expect(wrapper.text()).toContain('惜败')
  expect(save).not.toHaveBeenCalled()
})

it('夺旗换局清空输入，累计两局得分，最终重复快照只保存一次',async()=>{
  open('flags')
  await vi.advanceTimersByTimeAsync(1100)
  const input = wrapper.get('input')
  for(let level=1; level<=2; level++){
    for(let i=0; i<3; i++){
      await input.setValue(targets(round,'a')[0].word)
      const move=net.submit.mock.calls.at(-1)[0]
      expect(move.level).toBe(level)
      expect(acceptMove(round,move,Date.now())).toBe(true)
      await update()
    }
    if(level===1){
      expect(save).not.toHaveBeenCalled()
      expect(input.element.disabled).toBe(true)
      expect(wrapper.text()).toContain('上局蓝队获胜')
      await vi.advanceTimersByTimeAsync(2700)
      expect(input.element.disabled).toBe(false)
      expect(input.element.value).toBe('')
    }
  }
  await update()
  await flushPromises()
  expect(save).toHaveBeenCalledTimes(1)
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    game:'flags',result:expect.objectContaining({score:60,durationSec:1}),
  }))
})
