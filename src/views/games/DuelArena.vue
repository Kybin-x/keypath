<script setup>
import { useGameAssignment } from '../../lib/gameAssignment'

import MaterialPicker from '../../components/MaterialPicker.vue'
import { useUserStore } from '../../stores/user'
import { duelMaterial,textAdventure } from '../../lib/materials'
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { NButton, NRadioGroup, NRadioButton, useMessage } from 'naive-ui'
import { games } from '../../data/games'
import ArenaHero from './ArenaHero.vue'
import DuelScene from './DuelScene.vue'
import FocusButton from './FocusButton.vue'
import {fighters,scenes,sceneIndex,heroIndex} from '../../lib/arcade'
import { articles } from '../../data/gameArticles'
import { duelSeconds, capacity, createDuel, duelCodes, isTeam, teamName } from '../../lib/duel'
import { useDuelRoom } from '../../lib/duelRoom'
import { getMuted, setMuted } from '../../lib/sound'
import DuelPlay from './DuelPlay.vue'

const props = defineProps({ game:String, settings:Object })
const game = props.game
const info = games.find(g=>g.id===game)
const user=useUserStore()
const selection=ref(null)
const preparing=ref(false)
const resolveMaterial=(language,source)=>duelMaterial(game,language,selection.value,source,user.user?.id)
const net = useDuelRoom(game,props.settings,resolveMaterial)
const { key, room, code, host, error, issue, me } = net
const busy=computed(()=>preparing.value||net.busy.value)
const message = useMessage()
const invite = ref(String(useRoute().query.room || '').toUpperCase())
const name = ref(['蓝莓猫','闪电兔','星星狐','小海豹'][Math.floor(Math.random()*4)]+Math.floor(10+Math.random()*90))
const wordLang = ref('zh')
const lang = computed(()=>selection.value?.lang || wordLang.value)
const langNames={zh:'中文',en:'英文',mix:'混合',num:'数字符号'}
const muted = ref(getMuted())
const solo = ref(null)
const round = computed(()=>solo.value || net.match.value)
const fight = game==='arcade'
const hero = ref(({arcade:4,tug:2,blitz:5,flags:0})[game])
const scene = ref(sceneIndex(game))
const opponent = computed(()=>{
  const rival = {tug:1,blitz:0,flags:4}[game]
  return fight || hero.value===rival ? (hero.value+1)%fighters.length : rival
})
const preview = computed(()=>[room.value?.players[0].hero ?? hero.value,room.value?.players[1]?.hero ?? opponent.value])
const rounds = ref(3)
const reading = ref(game!=='flags' && useRoute().query.mode==='article')
const article = computed(()=>reading.value ? selection.value?.storyId || 'library' : '')
watch([wordLang,reading],()=>{selection.value=null},{flush:'sync'})
const options = computed(()=>({rounds:rounds.value,article:article.value,scene:scene.value}))
const config = computed(()=>room.value?.settings || {...props.settings,...options.value})
const passage = computed(()=>config.value.article==='library'
  ? room.value ? net.material.value?.article : selection.value?.kind==='text' && textAdventure(selection.value)
  : articles.find(a=>a.id===config.value.article))
const rules = computed(()=>{
  const {goal,rounds:n} = config.value
  const seconds = duelSeconds(config.value,!!solo.value && fight)
  if (fight && solo.value) return seconds+' 秒内打通 '+n+' 关，每关恢复体力，电脑逐关加快。'
  const format = n===1 ? '快速单局' : n===3 ? '三局两胜' : '五局三胜'
  const rule = {arcade:'击败对手或到时体力领先赢一局',flags:'三旗连线、满格或到时旗多者赢一局',
    tug:'领先 '+goal+(passage.value?' 句':' 词')+' 或到时领先赢一局',blitz:'集齐 '+goal+' 颗星或到时领先赢一局'}[game]
  return format+' · 每局 '+seconds+' 秒。'+rule+'。'+(n>1?'打满比胜场，并列算平局。':'')
})
async function launch(online){
  if(busy.value)return
  if(article.value==='library' && selection.value?.kind!=='text')return message.warning('请先选择文稿')
  preparing.value=true
  try {
    const material=article.value && article.value!=='library' ? null : await resolveMaterial(lang.value)
    if(online) return await net.connect(true,'',name.value,lang.value,hero.value,scene.value,{...options.value,material})
    solo.value = createDuel(game,[{key,hero:hero.value,name:name.value.trim() || '我'},{key:'bot',hero:opponent.value,name:'小键 · 电脑'}],
    lang.value,config.value,net.now()+3000,String(Date.now()),material)
  }catch(e){message.error(e.message||'读取资料失败')}
  finally{preparing.value=false}
}
function exit() {
  solo.value = null
  net.leave()
}
async function copy(link) {
  const value = link ? location.origin+location.pathname+'#/games/'+game+'?room='+code.value : code.value
  try {
    await navigator.clipboard.writeText(value)
    message.success(link ? '已复制邀请链接' : '已复制房间码')
  } catch { window.prompt('请手动复制',value) }
}
const assignment=useGameAssignment((g,row)=>{
  wordLang.value=g.lang
  rounds.value=g.rounds
  reading.value=g.mode==='text'
  selection.value=row
  launch(false)
})
</script>

<template>
  <div class="arena">
    <header>
      <img :src="'/art/icons/'+game+'.webp'" alt=""/>
      <div><h1>{{ info.name }}</h1><small>{{ fight ? '街机闯关 · 1v1 对战' : solo ? '电脑陪练' : isTeam(game) ? '组队对战 · 1v1 / 2v2 / 3v3' : '个人抢答 · 2–6 人' }}</small></div>
      <div class="controls">
        <FocusButton/>
        <n-button size="small" quaternary @mousedown.prevent @click="muted=!muted; setMuted(muted)">{{ muted ? '开启音效' : '静音' }}</n-button>
        <n-button v-if="!assignment && (room || solo || busy)" size="small" @click="exit">{{ busy ? '取消连接' : solo ? (fight?'退出闯关':'退出陪练') : '退出房间' }}</n-button>
        <n-button v-else-if="!assignment" size="small" @click="$router.push('/games')">返回大厅</n-button>
      </div>
    </header>

    <DuelPlay v-if="round" :key="round.id" :round="round" :net="net" :bot-interval="solo ? settings.interval : 0"
      :rules="rules" @again="solo ? launch(false) : net.rematch()" @exit="exit"/>
    <p v-else-if="assignment">{{busy?'正在载入任务…':'无法开始游戏，请退出并重试'}}</p>
    <div v-else class="split">
      <section class="brief">

        <DuelScene :game="game" :scene="room?.settings.scene ?? scene" :heroes="preview"/>
        <div class="detail">
          <h2>{{ {arcade:'打对出招，蓄力绝杀',tug:'齐心协力，拉过终点',blitz:'同题竞速，抢先摘星',flags:'选词占格，三旗连线'}[game] }}</h2>
          <p v-if="fight">每打对一题出招一次，第 4 击自动放大招。单人 {{ duelSeconds(config,true) }} 秒内连闯 {{config.rounds}} 关，过关恢复体力。</p>
          <p v-else>{{ info.desc }}{{ isTeam(game) ? '按进房顺序交替加入蓝橙两队。' : '' }}</p>
          <p v-if="passage && room" class="excerpt">
            <b>《{{ passage.title }}》 · 逐句挑战</b><br>
            {{ passage.paragraphs[0][room?.lang || lang] }}
            <small v-if="(room?.lang || lang)==='en' && !passage.custom">{{passage.paragraphs[0].zh}}</small>
          </p>
          <template v-if="!room">
            <strong>选择角色 <small>· {{fighters[hero].name}}</small></strong>
        <div class="pick">
          <div class="heroes">
            <button v-for="(f,i) in fighters" :key="i" :aria-pressed="hero===i" :disabled="busy" @click="hero=i">
              <ArenaHero :hero="i" still/>{{ f.name }}
            </button>
          </div>
          <small v-if="fight" class="ability"><b>{{ fighters[hero].skill }}</b> · {{ fighters[hero].desc }}</small>
          <small v-else>{{ rules }}</small>
        </div>
            <strong>开局场景 <small>· {{ scenes[scene].name }}</small></strong>
            <div class="maps">
              <button v-for="(place,i) in scenes" :key="place.art" :aria-pressed="scene===i" :disabled="busy" @click="scene=i">
                <img :src="'/art/'+place.art+'.webp'" alt=""/>{{ place.name }}
              </button>
            </div>
          </template>
          <p v-else>{{ scenes[room.settings.scene ?? scene].name }} · {{rules}}</p>
        </div>
      </section>
      <section v-if="!room" class="panel">
        <h2>{{ invite ? '加入同学的对战' : '发起对战' }}</h2>

        <label>对战昵称<input v-model="name" maxlength="10" placeholder="取个昵称吧" autocomplete="off" :disabled="busy"/></label>
        <form @submit.prevent="net.connect(false,invite,name,lang,hero,scene)">
          <input v-model="invite" aria-label="房间码" maxlength="6" :placeholder="'房间码 · '+duelCodes[game]+' 加 5 位数字'" autocomplete="off" :disabled="busy"/>
          <n-button type="primary" attr-type="submit" :disabled="busy || !invite.trim()">加入房间</n-button>
        </form>
        <small>每人自选角色，加入后跟随房主的赛制、内容和场景。</small>
        <hr/>
        <div class="row" v-if="game!=='flags'">练习内容
          <n-radio-group v-model:value="reading" :disabled="busy" aria-label="练习内容">
            <n-radio-button :value="false">词库</n-radio-button><n-radio-button :value="true">文章</n-radio-button>
          </n-radio-group>
        </div>
        <div class="row" v-if="!reading">开局语言
          <n-radio-group v-model:value="wordLang" :disabled="busy">
            <n-radio-button value="zh">中文</n-radio-button><n-radio-button value="en">英文</n-radio-button>
          </n-radio-group>
        </div>
        <MaterialPicker v-model="selection" :disabled="busy" :lang="reading?undefined:wordLang"
          :kind="reading?'text':'words'" :game="game" :stories="articles"/>
        <div v-if="passage" class="excerpt">
          <b>{{langNames[lang]}} · 逐句挑战 · 共 {{passage.segments.length}} 句</b>
          <div>{{passage.paragraphs[0][lang]}}</div>
          <small v-if="lang==='en' && !passage.custom">{{passage.paragraphs[0].zh}}</small>
        </div>
        <small v-if="selection?.mine">个人资料可直接陪练。联机时同学须先选用相同内容，房间不会发送原文。</small>
        <div class="row">{{fight?'局数 / 关数':'对战局数'}}
          <n-radio-group v-model:value="rounds" :disabled="busy" size="small">
            <n-radio-button v-if="!fight && game!=='flags'" :value="1">单局</n-radio-button>
            <n-radio-button :value="3">三局两胜</n-radio-button>
            <n-radio-button :value="5">五局三胜</n-radio-button>
          </n-radio-group>
        </div>
        <small v-if="fight">单人 {{rounds}} 关 · 双人每局 {{duelSeconds(config)}} 秒</small>
        <div class="actions">
          <n-button type="primary" :disabled="busy" @click="launch(true)">创建房间</n-button>
          <n-button :disabled="busy" @click="launch(false)">{{fight?'单人闯关':'电脑陪练'}}</n-button>
        </div>
        <small v-if="busy">正在连接房间…</small>
        <span v-if="error" role="alert">{{ error }}</span>
      </section>
      <section v-else class="panel">
        <div class="row"><strong>{{ host ? '邀请同学' : '等待开局' }}</strong><small>{{langNames[room.lang]}} · {{ room.players.length }} / {{ capacity(game) }} 人</small></div>
        <small v-if="net.material.value">练习内容 · {{net.material.value.title}}</small>
        <div class="row ticket">
          <button title="复制房间码" @click="copy(false)">{{ code }}</button>
          <n-button size="small" @click="copy(true)">复制邀请链接</n-button>
        </div>
        <div v-for="(p,i) in room.players" :key="p.key" class="player">
          <ArenaHero class="portrait" :hero="p.hero" still/>
          <b :class="isTeam(game) && i%2 ? 'orange':'blue'">{{ (isTeam(game) ? teamName(i%2)+' · ' : '')+fighters[heroIndex(p.hero)].name }}</b>
          <strong>{{ p.name }}{{ p.key===key ? '（我）' : '' }}</strong>
          <small>{{ p.key===room.owner ? '房主' : p.ready ? '已准备' : '未准备' }}</small>
        </div>
        <span v-if="room.notice" role="alert">{{ room.notice }}</span>
        <small>{{ issue || '全员就绪，房主可以开始了' }}</small>
        <n-button v-if="host" type="primary" :disabled="!!issue" @click="net.start">开始对战</n-button>
        <n-button v-else type="primary" @click="net.ready">{{ me.ready ? '取消准备' : '准备' }}</n-button>
      </section>
    </div>
  </div>
</template>

<style scoped>
.arena {max-width:1040px;margin:auto;color:var(--kp-text);container-type:inline-size}
header,.row,form,.controls,.player,.actions {display:flex;align-items:center;gap:10px}
header {margin-bottom:18px;flex-wrap:wrap}
header img {width:56px;border-radius:14px}
.controls,.player small {margin-left:auto}
h1,h2,p {margin:0}
h1 {font-size:24px;line-height:1.3}
h2 {font-size:20px}
small,p {color:var(--kp-muted);font-size:13px}
p {font-size:15px;margin:8px 0 12px}
.split {display:grid;grid-template-columns:1.15fr 1fr;gap:20px;align-items:stretch}
section {border-radius:20px;overflow:hidden;background:var(--kp-surface);border:1px solid var(--kp-line)}
.brief {display:flex;flex-direction:column}
.detail {display:flex;flex-direction:column;gap:3px}
.detail strong {margin-top:6px}
.pick {margin:4px 0 8px}
.detail p {margin:3px 0 7px}
.brief:has(.pick) .detail {flex:1;justify-content:space-evenly}
.brief:not(:has(.pick)) .detail {margin:auto 0}
.maps,.heroes {display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin-top:8px}
.heroes {grid-template-columns:repeat(3,minmax(0,1fr));margin:0 0 5px}
.maps img {width:100%;aspect-ratio:1.6;display:block;border-radius:7px;object-fit:cover;margin-bottom:4px}
.heroes svg {height:53px;flex-shrink:0}
.portrait {width:38px;flex-shrink:0}
.ability b {color:var(--kp-primary)}
.pick small {display:block;line-height:1.5}
.heroes button {display:flex;align-items:center;justify-content:center;gap:3px}
@container(max-width:930px){.heroes button {flex-direction:column;gap:0}}
button[aria-pressed] {border:2px solid transparent;cursor:pointer;border-radius:11px;padding:4px;background:var(--kp-subtle);color:inherit;font:600 13px/1.6 system-ui}
button[aria-pressed=true] {border-color:var(--kp-primary);background:color-mix(in srgb,var(--kp-primary) 10%,transparent);color:var(--kp-primary)}
button[aria-pressed]:hover {border-color:var(--kp-primary)}

.detail,.panel {padding:clamp(15px,2.4cqw,26px)}
.panel {display:flex;flex-direction:column;justify-content:space-evenly;gap:10px;min-width:0}
.excerpt {padding:12px;border-radius:12px;background:var(--kp-subtle);font-size:14px}
.excerpt small {display:block}
.excerpt div,.excerpt small {display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
.panel .materials {margin:0}
hr {margin:3px 0;border:0;border-top:1px solid var(--kp-line)}
label {font-weight:600}
input {box-sizing:border-box;min-width:0;width:100%;border:1px solid var(--kp-line);background:var(--kp-subtle);border-radius:10px;font:inherit;color:inherit;padding:9px 12px;outline-color:var(--kp-primary)}
label input {margin-top:6px;font-weight:400}
form input {text-transform:uppercase}
form + small {margin-top:-4px}
.row {justify-content:space-between;flex-wrap:wrap}
.actions>* {flex:1}
.actions :deep(.n-button),form :deep(.n-button) {height:42px}
.ticket {background:var(--kp-subtle);padding:11px;border-radius:14px}
button[title] {background:none;border:0;font:bold 26px monospace;letter-spacing:3px;color:inherit;cursor:pointer}
.player strong {overflow-wrap:anywhere;flex:1}
.player b {font-size:12px;padding:4px 9px;border-radius:7px}
.blue {background:#dfedff;color:#19539d}
.orange {background:#ffead9;color:#a14000}
[role=alert] {color:#d34c42}
@container(max-width:740px){
  .split {grid-template-columns:minmax(0,1fr);gap:12px}
  .brief .scene {max-height:220px;width:100%;max-width:440px;align-self:center;border-radius:12px}
  .detail {padding:12px;width:100%;box-sizing:border-box}
  .detail h2 {display:none}
  p {font-size:13px;margin:0 0 6px}
  .panel {gap:10px}
  .maps button {font-size:12px;padding:2px}
  .heroes svg {height:42px}
}
@container(max-width:510px){ header img {width:42px}header {gap:6px} .controls {gap:4px} .maps {gap:3px} .maps button {font-size:11px} }
</style>
