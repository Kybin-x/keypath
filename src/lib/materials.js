import { supabase } from './supabase'
import { fetchAllRows } from './pagination'
import { checkedText } from './textLanguage'
import { getGameWords } from './gameWords'
import { gloss, loadGlossary, normalize, sentenceMeaning } from './english'
import { parseEntries, mergeEntries } from './wordEditor'
import { LOCAL_TEXTS, GAME_WORDS } from '../data/texts'
import { parseXlsxRows, readZipEntryText } from './zip'

// 个人词库复用个人文稿的所有权、会话和行权限，不写入教师维护的公共词表。
export const listCategory = 'keypath:word-list:v1'
export const isList = row=>row.source==='user' && row.category===listCategory
export function visibleLibrary(rows,owner){
  return rows.filter(r=>r.content?.trim() && (r.source==='builtin' ||
    (owner && r.source==='user' && r.owner_id===owner))).map(r=>({
      ...checkedText(r),kind:isList(r)?'words':'text', mine:r.source==='user',
    }))
}
export async function loadLibrary(owner,listsOnly=false){
  const rows=await fetchAllRows(()=>{
    let q=supabase.from('texts').select('id,title,content,category,lang,source,owner_id,is_global,difficulty')
    if(listsOnly) q=q.eq('source','user').eq('owner_id',owner).eq('category',listCategory)
    else q=owner ? q.or('source.eq.builtin,owner_id.eq.'+owner) : q.eq('source','builtin')
    return q.order('created_at').order('id')
  })
  if(!listsOnly && !rows.some(t=>t.source==='builtin')) rows.push(...LOCAL_TEXTS)
  return visibleLibrary(rows,owner)
}
export async function readMaterial(file,words,lang){
  if(/\.docx$/i.test(file.name) && !words){
    const xml=await readZipEntryText(file,'word/document.xml')
    if(!xml) throw Error('未找到 Word 正文')
    const doc=new DOMParser().parseFromString(xml,'application/xml')
    return Array.from(doc.getElementsByTagNameNS('*','p'),p=>p.textContent.trim()).filter(Boolean).join('\n')
  }
  if(/\.xlsx$/i.test(file.name) && words){
    return (await parseXlsxRows(file)).map(([a,b])=>lang==='en'?a+'\t'+b:a).join('\n')
  }
  if(!/\.(txt|csv)$/i.test(file.name)) throw Error('请按提示选择文件格式')
  return file.text()
}

export async function prepareList(raw,lang){
  const en=lang==='en'
  const rows=parseEntries(raw,en)
  if(!en && /^(词语|中文词语|word)$/i.test(rows[0]?.word)) rows.shift()
  const entries=mergeEntries(rows.map(r=>({word:normalize(r.word),meaning:en?r.meaning.trim():''})))
  if(!entries.length) throw Error('请至少添加一个词条')
  if(en) await loadGlossary(entries.filter(e=>!e.meaning).map(e=>e.word))
  for(const e of entries){
    if(!(en?/^[a-z]+(?:[' -][a-z]+)*$/:/^[\u3400-\u9fff]+$/).test(e.word))
      throw Error('请检查词条「'+e.word+'」，每行一个'+(en?'英文单词或短语':'中文词语'))
    if(en){
      e.meaning ||= sentenceMeaning(e.word) || phrases.find(([word])=>word===e.word)?.[1] || gloss(e.word)
      if(!/[\u3400-\u9fff]/.test(e.meaning)) throw Error('请为「'+e.word+'」补充中文释义')
    }
  }
  return entries.map(e=>e.word+(en?'\t'+e.meaning:'')).join('\n')
}
export async function saveMaterial(row,owner){
  const payload={title:row.title,content:row.content,lang:row.lang,source:'user',owner_id:owner,
    category:row.kind==='words'?listCategory:'',difficulty:1,is_global:false}
  if(!owner) return {...row,mine:true,id:'temp-'+crypto.randomUUID(),temporary:true}
  const q=row.id ? supabase.from('texts').update({title:payload.title,content:payload.content})
    .eq('id',row.id).eq('owner_id',owner).eq('source','user').eq('category',listCategory)
    : supabase.from('texts').insert(payload)
  const {data,error}=await q.select('id').single()
  if(error || !data) throw Error('保存失败，请检查登录状态后重试')
  return {...row,id:data.id,mine:true}
}

const phrases=[
  ['good morning','早上好'],['thank you','谢谢你'],['see you later','回头见'],['take care','保重'],
  ['get up','起床'],['go to school','去上学'],['read a book','读书'],['do homework','做作业'],
  ['a little','一点儿'],['on time','准时'],['look for','寻找'],['play sports','做运动'],
  ['at home','在家'],['have lunch','吃午饭'],['take a break','休息一下'],['keep going','继续加油'],
]
export const publicLists = {publicWords:'仅网站 · 英文单词（跨班）',publicPhrases:'仅网站 · 英文短语（跨班）'}
export function wordEntries(bank,lang,source='site'){
  if(source?.mine) return parseEntries(source.content,lang==='en')
  if(lang==='zh') return [...new Set(bank.zh.map(w=>w.trim()).filter(Boolean))].map(word=>({word,meaning:''}))
  if(Object.hasOwn(publicLists,source)) bank=bank.site || bank
  const phrasesOnly=source==='phrases' || source==='publicPhrases'
  const list=[...new Set(bank.en.map(normalize))].filter(w=>w.includes(' ')===phrasesOnly)
    .map(word=>({word,meaning:gloss(word,bank.enMap)})).filter(r=>r.meaning)
  if(list.length) return list
  return phrasesOnly ? phrases.map(([word,meaning])=>({word,meaning})) :
    GAME_WORDS.en.map(word=>({word,meaning:gloss(word)}))
}
export function gameEntries(entries,game){
  const allowed=entries.filter(e=>game==='reef' ? /^[a-z]{3,10}$/.test(e.word) :
    game==='flags' ? e.word.length<=14 : game==='mole' ? e.word.length<=16 :
    ['space','crush'].includes(game) ? e.word.length<=24 : true)
  return allowed
}
export async function selectedBank(material,lang,game){
  const bank=material?.mine?GAME_WORDS:await getGameWords().catch(()=>GAME_WORDS)
  if(lang==='letters') return bank
  const entries=gameEntries(wordEntries(bank,lang,material),game)
  if(!entries.length) return null
  const words=entries.map(e=>e.word)
  return {...bank,[lang]:words,arcade:words,enMap:Object.fromEntries(entries.map(e=>[e.word,e.meaning]))}
}

// 全文只规范空白。闯关按自然句分段，超长句在词边界拆分。
function chunks(text,max){
  const parts=[]
  let rest=text.trim()
  while(rest.length>max){
    const boundary=rest.lastIndexOf(' ',max)
    const cut=boundary>max/2 ? boundary : max
    parts.push(rest.slice(0,cut))
    rest=rest.slice(cut).trimStart()
  }
  if(rest) parts.push(rest)
  return parts
}
export function textAdventure(row){
  const content=row.content.replace(/\s+/g,' ').trim()
  const en=row.lang==='en'
  const lines=(content.match(/[^。！？!?\.]+[。！？!?\.]*|[。！？!?\.]+/g)||[])
  const segments=row.lang==='num' ? chunks(content,24) :
    lines.flatMap(line=>chunks(line,en?64:24)).map(s=>s.replace(/[。！？!?.]+$/,'').trim()).filter(Boolean)
  const paragraphs=[]
  const max=en?180:85
  for(const part of lines.flatMap(l=>chunks(l,max))){
    const prev=paragraphs.at(-1)
    // 使用原文位置保留句间空格，不能把相邻英文单词粘连。
    const start=content.indexOf(part,prev?.end||0)
    const end=start+part.length
    if(prev && end-prev.start<=max){
      prev.end=end
      prev[row.lang]=content.slice(prev.start,end)
    }else paragraphs.push({name:'第 '+(paragraphs.length+1)+' 段',start,end,[row.lang]:part})
  }
  return {...row,paragraphs,segments:segments.map(s=>({[row.lang]:s,name:'文稿练习'})),custom:true}
}

export async function materialHash(value){
  const data=new TextEncoder().encode(JSON.stringify(value))
  const bytes=await crypto.subtle.digest('SHA-256',data)
  return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('')
}

// 联机仅传来源、可见文稿编号和内容校验值。个人资料需要对方也选用相同内容。
export async function duelMaterial(game,lang,selection,descriptor,owner){
  let source=selection
  if(descriptor){
    if(descriptor.mode==='published'){
      source=(await loadLibrary(owner)).find(r=>!r.mine && r.id===descriptor.id && r.lang===lang)
      if(!source) throw Error('没有这篇文稿的访问权限，请联系老师确认共享范围')
    }else if(descriptor.mode==='personal'){
      if(!source?.mine || source.lang!==lang || source.kind!==descriptor.kind)throw Error('请先选择与房主相同的个人资料，再加入房间')
    }else source=descriptor.mode==='phrases' || Object.hasOwn(publicLists,descriptor.mode) ? descriptor.mode : null
  }
  const mode=source?.mine?'personal':source?.kind==='text'?'published':typeof source==='string'?source:'site'
  const article=source?.kind==='text' ? textAdventure(source) : null
  let entries
  if(article){
    if(game==='flags'||!article.segments.length) throw Error('这篇文稿没有适合当前玩法的句子')
  }else{
    const bank=source?.mine ? null : await getGameWords().catch(()=>GAME_WORDS)
    entries=gameEntries(wordEntries(bank,lang,source),game)
    if(!entries.length || (game==='flags' && entries.length<9)) throw Error('当前词库可用词条不足，请切换词库')
  }
  const hash=await materialHash([lang,article?.content || entries])
  if(descriptor && hash!==descriptor.hash) throw Error('双方资料不一致，请选择相同资料。跨班对战可选「仅网站」词库')
  return {article,entries,title:source?.title || publicLists[mode] || (mode==='phrases'?'网站与班级短语':'网站与班级词库'),
    descriptor:{mode,hash,kind:article?'text':'words',id:mode==='published'?source.id:undefined}}
}
