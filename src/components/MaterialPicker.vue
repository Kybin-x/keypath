<script setup>
import { computed, ref, watch } from 'vue'
import { NButton, NInput, NModal, NSelect, NPopconfirm } from 'naive-ui'
import { textLanguage } from '../lib/textLanguage'
import { useUserStore } from '../stores/user'
import { supabase } from '../lib/supabase'
import { gameEntries, publicLists, listCategory, loadLibrary, prepareList, readMaterial, saveMaterial, wordEntries } from '../lib/materials'
import { LOCAL_TEXTS } from '../data/texts'

const props=defineProps({kind:{type:String,default:'words'},lang:String,game:String,library:Array,stories:Array,disabled:Boolean,placeholder:String})
const selected=defineModel()
const emit=defineEmits(['saved'])
const user=useUserStore()
const owner=computed(()=>user.user?.id)
const rows=ref([])
const loading=ref(false), error=ref(''), modal=ref(false), saving=ref(false), problem=ref('')
const title=ref(''),content=ref(''),editing=ref(null)
const words=computed(()=>props.kind==='words')
const english=computed(()=>props.lang==='en')
const allowed=computed(()=>(props.library || rows.value).filter(r=>r.kind===props.kind && (!props.lang || r.lang===props.lang)))
const practice=computed(()=>!words.value && !props.lang)
const languages={zh:'中文',en:'英文',mix:'混合',num:'数字符号'}
const stories=computed(()=>practice.value ? (props.stories||[]).flatMap(a=>['zh','en'].map(lang=>({
  id:'story-'+a.id+'-'+lang,storyId:a.id,lang,title:a.title,kind:'story',
}))) : [])
const key=computed(()=>typeof selected.value==='string'?selected.value:selected.value?.id||(practice.value?null:'default'))
const options=computed(()=>{
  const result=practice.value?[]:[{label:props.placeholder || (english.value?'网站与班级 · 英文单词':'网站 · 中文词语'),value:'default'}]
  if(words.value && english.value && props.game!=='reef') result.push({label:'网站与班级 · 英文短语',value:'phrases'})
  if(words.value && english.value && ['tug','blitz','flags','arcade'].includes(props.game)){
    for(const [value,label] of Object.entries(publicLists)) result.push({label,value})
  }
  for(const r of allowed.value){
    const source=r.temporary?'临时':r.mine?'我的':r.is_global===false?'教师':'网站'
    const suffix=words.value ? r.content.split('\n').length+' 条' : (props.lang?'':languages[r.lang]+' · ')+r.content.length+' 字'
    const category=practice.value && r.category ? ' · '+r.category : ''
    result.push({label:source+' · '+r.title+'（'+suffix+category+'）',value:r.id})
  }
  for(const story of stories.value){
    result.push({label:'游戏故事 · '+story.title+'（'+languages[story.lang]+'）',value:story.id})
  }
  return result
})
let request=0
watch([owner,words],async([id,only],prev)=>{
  const ticket=++request
  if(prev?.length && id!==prev[0]){selected.value=null;rows.value=[]}
  error.value=''
  if(props.library || (only && !id)){loading.value=false;return}
  loading.value=true
  try{
    const data=await loadLibrary(id,only)
    if(ticket===request) rows.value=[...rows.value.filter(r=>r.temporary),...data]
  }catch{
    if(ticket===request){
      error.value='在线资料加载失败，请重试'
      rows.value=only?[]:LOCAL_TEXTS.map(t=>({...t,kind:'text'}))
    }
  }finally{ if(ticket===request) loading.value=false }
},{immediate:true})
watch(()=>[props.lang,props.kind],([lang,kind])=>{
  if(typeof selected.value==='string'?lang!=='en'||kind!=='words':selected.value && (selected.value.kind!==kind || lang && selected.value.lang!==lang)) selected.value=null
})
watch(()=>selected.value,r=>{
  if(r?.temporary && !rows.value.some(x=>x.id===r.id))rows.value.unshift(r)
},{immediate:true})
function choose(id){
  const item=allowed.value.find(r=>r.id===id) || stories.value.find(r=>r.id===id)
  error.value=''
  if(item && words.value && !gameEntries(wordEntries(null,item.lang,item),props.game).length){
    error.value='这份词库没有适合当前玩法的词条，请换一份'
    return
  }
  selected.value=item || (id==='phrases' || Object.hasOwn(publicLists,id) ? id : null)
}
function open(row){
  editing.value=row||null
  title.value=row?.title||''
  content.value=row?.content||''
  problem.value=''
  modal.value=true
}
async function read(event){
  const file=event.target.files[0]
  if(!file)return
  event.target.value=''
  saving.value=true;problem.value=''
  try{
    content.value=await readMaterial(file,words.value,props.lang)
    title.value ||= file.name.replace(/\.[^.]+$/,'')
  }catch(e){problem.value=e.message}
  finally{saving.value=false}
}
async function save(){
  const id=owner.value
  saving.value=true;problem.value=''
  try{
    const raw=content.value.trim()
    if(!raw) throw Error('请先输入内容或选择文件')
    if(props.lang && !words.value && (english.value?!/[a-z]/i.test(raw):!/[\u3400-\u9fff]/.test(raw))) throw Error('请检查正文与所选语言是否一致')
    const text=words.value ? await prepareList(raw,props.lang) : raw
    if(id!==owner.value) return
    const row=await saveMaterial({id:editing.value?.id,title:title.value.trim() || (words.value?'我的词库':'我的文稿'),
      content:text,kind:props.kind,lang:props.lang || textLanguage({lang:'zh',content:text})},id)
    if(id!==owner.value) return
    rows.value=[row,...rows.value.filter(r=>r.id!==row.id && (!editing.value || r.id!==editing.value.id))]
    modal.value=false
    emit('saved',row)
    if(props.library) selected.value=row
    else { selected.value=null; choose(row.id) }
  }catch(e){problem.value=e.message}
  finally{saving.value=false}
}
async function remove(){
  const row=selected.value
  if(!row?.mine || !words.value)return
  if(!row.temporary){
    const res=await supabase.from('texts').delete().eq('id',row.id).eq('category',listCategory).eq('owner_id',owner.value).eq('source','user').select('id')
    if(!res.data?.length){error.value='删除失败，请重试';return}
  }
  rows.value=rows.value.filter(r=>r.id!==row.id)
  selected.value=null
}
const restrictions={reef:'选用 3–10 个字母的单词',flags:'每条最多 14 字符，至少 9 条',mole:'选用最多 16 字符的词条',space:'选用最多 24 字符的词条',crush:'选用最多 24 字符的词条'}
</script>

<template>
  <div v-if="lang!=='letters'" class="materials">
    <div class="tools">
      <b v-if="practice">打字练习文稿 <small>{{ loading?'加载中…':allowed.length+' 篇' }}</small></b>
      <b v-else>{{words?'选择词库':'选择文稿'}}</b>
      <template v-if="selected?.mine && words">
        <n-button text size="small" :disabled="disabled" @click="open(selected)">编辑</n-button>
        <n-popconfirm @positive-click="remove">
          <template #trigger><n-button size="small" text type="error" :disabled="disabled">删除</n-button></template>
          确认删除这份个人词库？
        </n-popconfirm>
      </template>
      <n-button v-if="!disabled && (lang || !words)" size="small" text type="primary" :disabled="disabled||loading" @click="open()">＋ 上传{{words?'词库':'文稿'}}</n-button>
    </div>
    <n-select filterable :clearable="practice" :placeholder="practice ? (placeholder || '搜索文稿标题、分类或来源') : undefined" :loading="loading" :disabled="disabled" :options="options" :value="key" @update:value="choose"/>
    <div v-if="practice && !disabled && !selected && allowed.length" class="suggestions">
      <button v-for="doc in allowed.slice(0,3)" type="button" :key="doc.id" :title="doc.title" @click="choose(doc.id)">{{doc.title}}</button>
    </div>
    <small v-if="error" role="alert">{{error}}</small>
    <small v-else-if="words && restrictions[game]">{{restrictions[game]}}</small>
    <small v-else-if="practice && !disabled">可选网站、教师和我的文稿，语言随文稿切换{{stories.length?'，列表末尾还有双语故事':''}}。</small>
    <small v-else-if="!words && !disabled">可搜索网站、老师发布和自己保存的文稿</small>
    <n-modal v-model:show="modal" preset="card" style="width:min(530px,94vw)" :mask-closable="!saving" :closable="!saving" :close-on-esc="!saving"
      :title="(editing?'编辑':'导入')+(!lang?'':english?'英文':'中文')+(words?'词库':'文稿')">
      <div class="import-form">
        <n-input v-model:value="title" :maxlength="80" :placeholder="words?'词库名称':'文稿标题'"/>
        <label>选择 {{words?'Excel、CSV 或 TXT':'Word 或 TXT'}} 文件
          <input type="file" :accept="words?'.xlsx,.csv,.txt':'.txt,.docx'" :disabled="saving" @change="read">
        </label>
        <span v-if="words">{{english?'每行一个单词或短语，逗号后写中文释义。未填写时尝试查词典。':'每行一个中文词语。'}}重复词条自动合并。</span>
        <n-input type="textarea" v-model:value="content" :rows="8" :placeholder="!words?'粘贴文稿正文':english?'apple,苹果\ntake care,保重':'春天\n阳光'"/>
        <small>{{owner?'保存后可在本账号的练习和游戏中使用。':'访客仅本次使用，登录后可保存到个人资料库。'}}</small>
        <span v-if="problem" role="alert">{{problem}}</span>
        <n-button type="primary" :loading="saving" @click="save">{{owner?'保存并选用':'本次使用'}}</n-button>
      </div>
    </n-modal>
  </div>
</template>

<style scoped>
.materials {margin:10px auto;width:100%;min-width:0;text-align:left;display:grid;grid-template-columns:minmax(0,1fr);gap:6px}
.tools {display:flex;align-items:center;gap:10px;font-size:14px;flex-wrap:wrap}
.tools b {margin-right:auto}
.suggestions {display:flex;gap:6px;min-width:0}
.suggestions button {min-width:0;max-width:45%;font:inherit;font-size:12px;padding:5px 9px;border-radius:8px;background:var(--kp-subtle);border:1px solid var(--kp-line);color:var(--kp-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
.suggestions button:hover {border-color:var(--kp-primary);color:var(--kp-primary)}
small {font-size:12px;color:var(--kp-muted)}
.import-form {display:grid;gap:12px;color:var(--kp-text)}
.import-form label {padding:14px;background:var(--kp-subtle);border-radius:12px}
.import-form input {display:block;margin-top:8px;max-width:100%}
[role=alert] {color:#cf493a}
</style>
