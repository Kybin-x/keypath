import { expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { NSelect } from 'naive-ui'
import MaterialPicker from '../src/components/MaterialPicker.vue'
import { articles } from '../src/data/gameArticles'
import { listCategory, visibleLibrary, textAdventure } from '../src/lib/materials'

vi.mock('../src/stores/user',()=>({useUserStore:()=>({user:{id:'me'}})}))
vi.mock('../src/lib/supabase',()=>({supabase:{}}))

const library=visibleLibrary([
  {id:'school',source:'builtin',title:'晨光',lang:'zh',content:'清晨。'},
  {id:'class',source:'builtin',is_global:false,title:'The Sun',lang:'en',content:'Hello.',category:'英语短文'},
  {id:'mine',source:'user',owner_id:'me',title:'数字',lang:'num',content:'1.5+1.5=3!'},
  {id:'words',source:'user',owner_id:'me',title:'词库',category:listCategory,lang:'zh',content:'清晨'},
  {id:'other',source:'user',owner_id:'someone',title:'私人',lang:'zh',content:'私有文稿'},
],'me')

it('文章入口按练习文稿顺序列出各语言，再提供双语故事',async()=>{
  const picker=mount(MaterialPicker,{props:{library,kind:'text',stories:articles}})
  const select=picker.getComponent(NSelect)
  const options=select.props('options')
  expect(options.slice(0,3).map(o=>o.value)).toEqual(['school','class','mine'])
  expect(options[1].label).toContain('英语短文')
  expect(options.length).toBe(3+articles.length*2)
  select.vm.$emit('update:value','class')
  select.vm.$emit('update:value',options[4].value)
  expect(picker.emitted('update:modelValue')[0][0]).toMatchObject({id:'class',lang:'en',kind:'text'})
  expect(picker.emitted('update:modelValue')[1][0]).toMatchObject({storyId:articles[0].id,lang:'en'})
  await picker.setProps({lang:'zh'})
  expect(select.props('options').map(o=>o.value)).toEqual(['default','school'])
  picker.unmount()
})
it('数字符号文稿在逐句对战中保留小数点和符号',()=>{
  expect(textAdventure(library[2]).segments.map(s=>s.num)).toEqual(['1.5+1.5=3!'])
})
