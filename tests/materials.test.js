import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { attachMaterial, createDuel, targets } from '../src/lib/duel'
import { duelMaterial, listCategory, prepareList, saveMaterial, selectedBank, textAdventure, visibleLibrary, wordEntries } from '../src/lib/materials'
import { supabase } from '../src/lib/supabase'

vi.mock('../src/lib/supabase',()=>({supabase:{from:vi.fn()}}))
beforeEach(()=>vi.stubGlobal('crypto',webcrypto))
afterEach(()=>vi.unstubAllGlobals())

const text={id:'doc',title:'班级文稿',content:'Hello world. Good morning!',lang:'en',source:'builtin',is_global:false}
const personal={...text,source:'user',owner_id:'a',id:'mine',kind:'text',mine:true}
const words={...personal,kind:'words',category:listCategory,id:'words',content:'good morning\t早上好'}

it('分开网站文稿、教师文稿、自己的文稿和词库，排除其他账号的私人资料',()=>{
  const rows=[text,personal,words,{...personal,owner_id:'b'}, {...text,content:'  '}]
  expect(visibleLibrary(rows,'a').map(r=>[r.kind,r.mine])).toEqual([['text',false],['text',true],['words',true]])
  expect(visibleLibrary(rows,null).map(r=>r.id)).toEqual(['doc'])
})
it('上传时保存为自己的非公开资料，访客不写数据库',async()=>{
  const insert=vi.fn().mockReturnValue({select:()=>({single:async()=>({data:{id:'saved'}})})})
  supabase.from.mockReturnValue({insert})
  expect(await saveMaterial(words,null)).toMatchObject({temporary:true})
  expect(insert).not.toHaveBeenCalled()
  for(const row of [words,personal]){
    const saved=await saveMaterial({...row,id:null},'a')
    expect(saved.id).toBe('saved')
    expect(insert).toHaveBeenLastCalledWith(expect.objectContaining({
      is_global:false,source:'user',owner_id:'a',category:row===words?listCategory:'',lang:'en',content:row.content,
    }))
  }
})
it('词库导入兼容制表符和中英文逗号，保留短语，自动去重和查词',async()=>{
  const raw='word,meaning\nRead  a book，读书\nread a book\t阅读\nhello\ngood morning'
  expect(await prepareList(raw,'en')).toBe('read a book\t读书；阅读\nhello\t你好\ngood morning\t早上好！')
  expect(await prepareList('中文词语\n春天\n春天\n晴天','zh')).toBe('春天\n晴天')
  await expect(prepareList('hello,abc','en')).rejects.toThrow('中文释义')
  await expect(prepareList('hello','zh')).rejects.toThrow('中文词语')
})
it('网站单词和短语分开展示，个人词库不掺入默认词条',async()=>{
  const bank={en:['RUN','run','run away'],enMap:{run:'跑','run away':'逃跑'}}
  expect(wordEntries(bank,'en')).toEqual([{word:'run',meaning:'跑'}])
  expect(wordEntries(bank,'en','phrases')).toEqual([{word:'run away',meaning:'逃跑'}])
  const site={en:['run'],enMap:{run:'跑步'}}
  expect(wordEntries({...bank,site},'en','publicWords')).toEqual([{word:'run',meaning:'跑步'}])
  expect(wordEntries({...bank,site},'en','publicPhrases').some(e=>e.word==='run away')).toBe(false)
  expect(await selectedBank(words,'en','reef')).toBeNull()
  expect(await selectedBank(words,'en','practice')).toMatchObject({en:['good morning'],enMap:{'good morning':'早上好'}})
  await expect(duelMaterial('flags','en',words)).rejects.toThrow('词条不足')
})
it('长文逐段保留原文，逐句对战不丢字',()=>{
  for (const [lang,content] of [['zh','春天来了。'+'风'.repeat(200)+'！'],['en','Good morning! '+'Hello world. '.repeat(30)+'Take care.']]){
    const {segments,paragraphs}=textAdventure({lang,content})
    expect(paragraphs.length).toBeGreaterThan(1)
    expect(paragraphs.map(p=>p[lang]).join(lang==='en'?' ':'')).toBe(content)
    expect(segments.map(s=>s[lang]).join('').replace(/\s/g,'')).toBe(content.replace(/[。！.!\s]/g,''))
  }
})
it('房间快照不带个人词句，双方各自加载相同内容，资料不符不进入比赛',async()=>{
  for(const source of [personal,words]){
    const host=await duelMaterial('tug','en',source)
    const peer=await duelMaterial('tug','en',{...source,id:'other-id'},host.descriptor)
    const m=createDuel('tug',[{key:'a'},{key:'b'}],'en',{seconds:60,goal:5},0,'test',host)
    const packet=JSON.stringify({m,source:host.descriptor})
    expect(packet).not.toMatch(/hello|morning|早上好|班级文稿|mine/i)
    const restored=attachMaterial(JSON.parse(packet).m,peer)
    expect(targets(restored,'b')).toEqual(targets(m,'a'))
    expect(targets(m,'a')[0].word).toBe(source===words?'good morning':'hello world')
    await expect(duelMaterial('tug','en',null,host.descriptor)).rejects.toThrow('个人资料')
    await expect(duelMaterial('tug','en',{...source,content:'Hello'},host.descriptor)).rejects.toThrow('不一致')
  }
})
