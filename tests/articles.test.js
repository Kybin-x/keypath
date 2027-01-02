import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { articles } from '../src/data/gameArticles'
import TypeQuest from '../src/views/games/TypeQuest.vue'

const save=vi.hoisted(()=>vi.fn().mockResolvedValue({unlocked:[]}))
vi.mock('../src/lib/records',()=>({saveLog:save}))
vi.mock('../src/lib/sound',()=>({getMuted:()=>true,playFx:vi.fn()}))
vi.mock('../src/lib/confetti',()=>({confetti:vi.fn()}))
vi.mock('vue-router',()=>({useRoute:()=>({query:{}}),useRouter:()=>({})}))
vi.mock('naive-ui',async load=>({...await load(),useMessage:()=>({info:vi.fn()})}))

it('逐句对战与冒险全文一致，每条英文均有中文释义',()=>{
  for(const a of articles){
    expect(a.paragraphs).toHaveLength(5)
    expect(a.segments.map(s=>s.en+'.').join(' ')).toBe(a.paragraphs.map(p=>p.en).join(' '))
    expect(a.segments.map(s=>s.zh+'。').join('')).toBe(a.paragraphs.map(p=>p.zh).join(''))
    for(const s of a.segments){
      expect(s.zh).toMatch(/[一-龥]/)
      expect(s.en).toMatch(/^[A-Za-z ]{1,80}$/)
    }
  }
})
it('五章文章未达标重练本章，英文显示中文译文，过关仅保存一次',async()=>{
  const w=mount(TypeQuest,{global:{stubs:{MaterialPicker:true,TypingEngine:{name:'TypingEngine',props:{text:String,preventPaste:Boolean},template:'<div>{{text}}</div>'}}}})
  await w.findAll('.books button')[1].trigger('click')
  await w.findAll('input[type=radio]')[1].setValue(true)
  await w.get('.settings .n-button').trigger('click')
  async function complete(accuracy){
    const engine=w.findComponent({name:'TypingEngine'})
    expect(engine.props('preventPaste')).toBe(true)
    engine.vm.$emit('finish',{accuracy,correctChars:accuracy,errors:100-accuracy,durationSec:60,activeSec:54})
    await flushPromises()
  }
  await complete(80)
  expect(w.get('.chapter').text()).toContain('再试一次')
  for(const p of articles[0].paragraphs){
    expect(w.get('.chapter').text()).toContain(p.zh)
    expect(w.get('.typing-zone').text()).toContain(p.en)
    expect(save).not.toHaveBeenCalled()
    await complete(90)
  }
  expect(w.get('.over-card').text()).toContain('全文完成')
  expect(save).toHaveBeenCalledTimes(1)
  expect(save).toHaveBeenCalledWith(expect.objectContaining({lang:'en',result:expect.objectContaining({accuracy:90,score:450,wpm:18})}))
  w.unmount()
})
