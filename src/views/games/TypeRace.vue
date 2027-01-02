<script setup>
import { useGameAssignment } from '../../lib/gameAssignment'

import { useRoute } from 'vue-router'
import { gameSettings } from '../../lib/gameConfig'
// 🏃 赛跑竞速：打字速度控制奔跑；多人实时对战（Supabase Realtime 房间）或单人挑战电脑
import { ref, computed, onBeforeUnmount, onMounted } from 'vue'
import { NButton, NSpace, NInput, NCard, NTag, useMessage, NRadioGroup, NRadioButton } from 'naive-ui'
import MaterialPicker from '../../components/MaterialPicker.vue'
import { loadLibrary, materialHash } from '../../lib/materials'
import { supabase } from '../../lib/supabase'
import { useUserStore } from '../../stores/user'
import { LOCAL_TEXTS } from '../../data/texts'
import { confetti } from '../../lib/confetti'
import { playFx } from '../../lib/sound'
import { saveLog } from '../../lib/records'
import GameShell from './GameShell.vue'
import TypingEngine from '../../components/TypingEngine.vue'

const { settings } = defineProps({ settings: { type: Object, default: () => gameSettings('race') } })

const message = useMessage()
const user = useUserStore()

const state = ref('ready')       // ready | lobby | countdown | racing | over
const mode = ref('solo')         // solo | host | join
const roomCode = ref('')
const joinCode = ref(String(useRoute().query.room || '').slice(0,4))
const players = ref({})          // key -> {name, progress, cpm, done, rank}
const myKey = ref('p' + Math.random().toString(36).slice(2, 8))
const myName = computed(() => user.user?.name || '访客' + myKey.value.slice(-3))
const raceText = ref('')
const countdown = ref(3)
const score = ref(0)
const myProgress = ref(0)
const finishOrder = ref([])
const isHost = ref(false)
const textChoice = ref('zh')

// 个人文稿必须由玩家主动指定。
const availableTexts = ref([])
const selected = ref(null)
const checkingPin = ref(true)
const raceLang = ref('zh')
const raceSource = ref(null)
const pinnedTextId = ref(null)     // 管理员指定
const textSelectMode = ref(useRoute().query.mode==='article'?'pick':'random')  // random | pick


const assignment=useGameAssignment((g,row)=>{
  checkingPin.value=false
  selected.value=row
  textSelectMode.value='pick'
  startSolo()
})
onMounted(async () => {
  if(assignment)return
  try {
    availableTexts.value=(await loadLibrary(user.user?.id)).filter(t=>t.kind==='text')
    if(settings.textId && availableTexts.value.some(t=>t.id===settings.textId && !t.mine)){
      pinnedTextId.value=settings.textId
      selected.value=availableTexts.value.find(t=>t.id===settings.textId)
      textSelectMode.value='pick'
    }
  }catch{ availableTexts.value=LOCAL_TEXTS.map(t=>({...t,kind:'text'})) }
  finally{checkingPin.value=false}
})

let channel = null
let botTimer = null
let cdTimer = null
let joinTimer = null

function pickText() {
  if(textSelectMode.value==='pick' && selected.value)return selected.value
  // 随机抽取仅使用网站文稿，个人文稿必须明确选用。
  const pool=availableTexts.value.filter(t=>!t.mine && t.lang===textChoice.value)
  const src=pool.length ? pool : LOCAL_TEXTS.filter(t=>t.lang===textChoice.value)
  return src[Math.floor(Math.random()*src.length)]
}
function useText(t){
  raceLang.value=t.lang
  raceText.value=t.content
}

// ---------- 单人模式（挑战电脑） ----------
function startSolo() {
  if(checkingPin.value)return
  if(textSelectMode.value==='pick' && !selected.value)return message.warning('请先选择文稿')
  mode.value = 'solo'
  useText(pickText())
  players.value = {
    [myKey.value]: { name: myName.value, progress: 0, cpm: 0, done: false },
    bot1: { name: '🤖 小键', progress: 0, cpm: 0, done: false, bot: settings.slow },
    bot2: { name: '🤖 阿途', progress: 0, cpm: 0, done: false, bot: settings.fast },
  }
  beginCountdown()
}

// ---------- 多人房间 ----------
async function createRoom() {
  if(checkingPin.value)return
  if(textSelectMode.value==='pick' && !selected.value)return message.warning('请先选择文稿')
  const doc=pickText()
  useText(doc)
  raceSource.value={id:doc.mine?null:doc.id,hash:await materialHash([doc.lang,doc.content])}
  isHost.value = true
  roomCode.value = Math.random().toString(36).slice(2, 6).toUpperCase()
  await joinChannel(roomCode.value)
  mode.value = 'host'
  state.value = 'lobby'
}

async function joinRoom() {
  if(checkingPin.value)return
  if (!joinCode.value.trim()) return message.warning('请输入房间码')
  isHost.value = false
  roomCode.value = joinCode.value.trim().toUpperCase()
  await joinChannel(roomCode.value)
  mode.value = 'join'
  state.value = 'lobby'
}

async function joinChannel(code) {
  const current = channel = supabase.channel(`race-v2-${code}`, { config: { presence: { key: myKey.value }, broadcast: { self: true } } })
  if(!isHost.value) joinTimer=setTimeout(()=>{
    if(current===channel && !raceSource.value){
      message.warning('未找到房主，请核对房间码并确认双方已刷新页面')
      restart()
    }
  },15000)
  channel
    .on('presence', { event: 'sync' }, async () => {
      if(current!==channel)return
      const st = current.presenceState()
      const next = {}
      for (const [key, metas] of Object.entries(st)) {
        const old = players.value[key]
        next[key] = { verified:metas[0]?.verified, name: metas[0]?.name || key, progress: old?.progress || 0, cpm: old?.cpm || 0, done: old?.done || false }
      }
      players.value = next
      if(!isHost.value && !raceSource.value){
        const host=Object.values(st).flat().find(m=>m.source)?.source
        if(!host)return
        raceSource.value=host
        const doc=host.id ? [...availableTexts.value,...LOCAL_TEXTS].find(t=>t.id===host.id && !t.mine)
          : textSelectMode.value==='pick' && selected.value?.mine && selected.value
        const ok=doc && await materialHash([doc.lang,doc.content])===host.hash
        if(current!==channel)return
        if(!ok || (pinnedTextId.value && doc.id!==pinnedTextId.value)){
          message.warning(host.id?'没有相同的可用文稿，请核对老师指定的文稿或共享权限':'请先指定与房主内容相同的个人文稿')
          restart()
          return
        }
        clearTimeout(joinTimer)
        useText(doc)
        // 校验后一次性登记，避免两次 presence 更新相互覆盖。
        const status=await current.track({name:myName.value,verified:host.hash}).catch(()=>'error')
        if(current===channel && status!=='ok'){
          message.warning('加入失败，请重试')
          restart()
        }
      }
    })
    .on('broadcast', { event: 'start' }, ({ payload }) => {
      if(current!==channel || state.value!=='lobby' || !raceSource.value || payload.hash!==raceSource.value.hash)return
      beginCountdown()
    })
    .on('broadcast', { event: 'progress' }, ({ payload }) => {
      const p = players.value[payload.key]
      if (p) { p.progress = payload.progress; p.cpm = payload.cpm; p.done = payload.done }
      if (payload.done && !finishOrder.value.includes(payload.key)) finishOrder.value.push(payload.key)
    })
    .subscribe(async (status) => {
      if(current!==channel)return
      if (status === 'SUBSCRIBED' && isHost.value) await current.track({name:myName.value,source:raceSource.value,verified:raceSource.value.hash})
      else if (status === 'CHANNEL_ERROR') message.error('无法连接对战服务器（需要数据库已初始化且 Realtime 可用）')
    })
}

function hostStart() {
  channel?.send({ type: 'broadcast', event: 'start', payload: { hash:raceSource.value.hash } })
}

// ---------- 比赛流程 ----------
function beginCountdown() {
  state.value = 'countdown'
  countdown.value = 3
  finishOrder.value = []
  myProgress.value = 0
  playFx('tick')
  cdTimer = setInterval(() => {
    countdown.value--
    playFx(countdown.value <= 0 ? 'win' : 'tick')
    if (countdown.value <= 0) {
      clearInterval(cdTimer)
      state.value = 'racing'
      if (mode.value === 'solo') runBots()
      setTimeout(() => document.querySelector('.engine input')?.focus(), 100)
    }
  }, 1000)
}

function runBots() {
  const total = raceText.value.length
  botTimer = setInterval(() => {
    for (const [k, p] of Object.entries(players.value)) {
      if (!p.bot || p.done) continue
      p.progress = Math.min(1, p.progress + (p.bot / 60 / 10) / total * (0.8 + Math.random() * 0.4))
      p.cpm = p.bot
      if (p.progress >= 1 && !p.done) { p.done = true; finishOrder.value.push(k) }
    }
  }, 100)
}

function onProgress(s) {
  const total = raceText.value.length
  myProgress.value = Math.min(1, s.correctChars / total)
  const me = players.value[myKey.value]
  if (me) { me.progress = myProgress.value; me.cpm = s.cpm }
  channel?.send({ type: 'broadcast', event: 'progress', payload: { key: myKey.value, progress: myProgress.value, cpm: s.cpm, done: false } })
}

async function onFinish(s) {
  const me = players.value[myKey.value]
  if (me) { me.done = true; me.progress = 1 }
  if (!finishOrder.value.includes(myKey.value)) finishOrder.value.push(myKey.value)
  channel?.send({ type: 'broadcast', event: 'progress', payload: { key: myKey.value, progress: 1, cpm: s.cpm, done: true } })
  const rank = finishOrder.value.indexOf(myKey.value) + 1
  score.value = Math.max(0, Math.round(s.cpm * (s.accuracy / 100)) + Math.max(0, (Object.keys(players.value).length - rank)) * 50)
  clearInterval(botTimer)
  state.value = 'over'
  playFx(rank === 1 ? 'win' : 'lose')
  if (rank === 1) confetti({ count: 90 })
  if(assignment)return assignment.finish(score.value,{...s,won:rank===1})
  const { unlocked } = await saveLog({ kind: 'game', game: 'race', lang: raceLang.value, result: { score: score.value, cpm: s.cpm, wpm:raceLang.value==='en'?s.wpm:0, accuracy: s.accuracy, durationSec: s.durationSec, activeSec: s.activeSec } })
  unlocked.forEach(a => message.info(`${a.icon} 解锁成就：${a.title}`))
}

const ranking = computed(() => Object.entries(players.value)
  .map(([k, p]) => ({ key: k, ...p, order: finishOrder.value.indexOf(k) }))
  .sort((a, b) => (a.order === -1 ? 99 : a.order) - (b.order === -1 ? 99 : b.order) || b.progress - a.progress))

const myRank = computed(() => ranking.value.findIndex(p => p.key === myKey.value) + 1)

function cleanup() {
  clearTimeout(joinTimer)
  clearInterval(botTimer); clearInterval(cdTimer)
  if (channel) { supabase.removeChannel(channel); channel = null }
}
onBeforeUnmount(cleanup)

function restart() {
  cleanup()
  state.value = 'ready'
  players.value = {}
  raceSource.value=null
  raceText.value=''
}
</script>

<template>
  <GameShell :win="myRank===1" :outcome="myRank===1?'冲线夺冠！':'完成比赛'" :level="1+Math.min(2,Math.floor((players[myKey]?.progress || 0)*3))" game="race" title="赛跑竞速 TypeRace" :score="score" :state="state === 'lobby' || state === 'countdown' || state === 'racing' ? 'playing' : state" @restart="restart">
    <template #setup>
      <n-space vertical align="center" :size="18">
        <!-- 文稿选择 -->
        <n-space vertical align="center" :size="8">
          <n-radio-group v-model:value="textSelectMode" :disabled="checkingPin || !!pinnedTextId" size="small">
            <n-radio-button value="random">随机文稿</n-radio-button>
            <n-radio-button value="pick">指定文稿</n-radio-button>
          </n-radio-group>
          <n-radio-group v-if="textSelectMode === 'random'" v-model:value="textChoice" size="small">
            <n-radio-button value="zh">中文</n-radio-button>
            <n-radio-button value="en">英文</n-radio-button>
          </n-radio-group>
          <MaterialPicker v-if="textSelectMode==='pick'" v-model="selected" kind="text"
            :library="availableTexts" placeholder="请选择文稿" :disabled="!!pinnedTextId"
            style="width:min(360px,75vw)" @saved="availableTexts.unshift($event)"/>
          <small v-if="textSelectMode==='pick' && selected?.mine">个人文稿联机时，双方须先指定内容相同的文稿。</small>
          <span v-if="pinnedTextId" style="font-size:12px;opacity:.55">📌 老师已指定文稿</span>
        </n-space>
        <n-space>
          <n-button type="primary" size="large" :loading="checkingPin" @click="startSolo">🤖 单人挑战电脑</n-button>
          <n-button type="info" size="large" :disabled="checkingPin" @click="createRoom">🏠 创建房间</n-button>
        </n-space>
        <n-space align="center">
          <n-input v-model:value="joinCode" placeholder="输入房间码" style="width: 140px" @keyup.enter="joinRoom" />
          <n-button :disabled="checkingPin" @click="joinRoom">加入房间</n-button>
        </n-space>
      </n-space>
    </template>
    <template #over><p>名次：第 {{ myRank }} 名 / {{ ranking.length }} 人</p></template>

    <!-- 大厅 -->
    <n-card v-if="state === 'lobby'" style="max-width: 560px; margin: 0 auto; text-align: center">
      <h3>房间码：<n-tag type="primary" size="large" round>{{ roomCode }}</n-tag></h3>
      <p style="opacity:.65">把房间码告诉同学，等大家都进来后由房主开始比赛</p>
      <n-space justify="center" style="margin: 12px 0">
        <n-tag v-for="(p, k) in players" :key="k" round :type="k === myKey ? 'success' : 'default'">{{ p.name }}</n-tag>
      </n-space>
      <n-button v-if="isHost" type="primary" size="large" :disabled="!players[myKey] || ranking.length<2 || ranking.some(p=>p.verified!==raceSource?.hash)" @click="hostStart">开始比赛 🏁</n-button>
      <p v-else style="opacity:.6">等待房主开始…</p>
    </n-card>

    <!-- 倒计时 -->
    <div v-else-if="state === 'countdown'" class="countdown">{{ countdown > 0 ? countdown : 'GO!' }}</div>

    <!-- 比赛 -->
    <div v-else-if="state === 'racing'" class="race">
      <div class="tracks world-stage">
        <div v-for="p in ranking" :key="p.key" class="track">
          <span class="pname" :class="{ me: p.key === myKey }">{{ p.name }}</span>
          <div class="lane">
            <div class="runner" :style="{ left: `calc(${(p.progress * 100).toFixed(1)}% - 14px)` }">
              <span v-if="!p.done && p.cpm > 80" class="dust">💨</span><span v-if="p.done">🏆</span><img v-else width="29" src="/art/icons/race.webp" alt="">
            </div>
          </div>
          <span class="pcpm">{{ Math.round(p.cpm) }} CPM</span>
        </div>
      </div>
      <TypingEngine :prevent-paste="!!assignment" :text="raceText" :duration-sec="0" :loop="false" :show-keyboard="false" @progress="onProgress" @finish="onFinish" />
    </div>
  </GameShell>
</template>

<style scoped>
.countdown { font-size: 110px; font-weight: 900; text-align: center; padding: 80px 0;
  color: var(--kp-primary); animation: zoom .9s infinite; }
@keyframes zoom { from { transform: scale(.6); opacity: .4; } to { transform: scale(1.1); } }
.tracks { margin-bottom: 18px; }
.track { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.pname { width: 110px; text-align: right; font-weight: 600; font-size: 13px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pname.me { color: var(--kp-primary); }
.lane { flex: 1; position: relative; height: 30px; background: rgba(127,127,127,.12);
  border-radius: 15px; border-right: 4px solid #10b981; }
.runner { position: absolute; top: 1px; font-size: 22px; transition: left .15s linear; white-space: nowrap; }
.dust { position:absolute; right:100%; display: inline-block; animation: dustPuff .5s infinite; font-size: 16px; }
@keyframes dustPuff { 0% { opacity: .9; transform: translateX(0) scale(1); }
  100% { opacity: .2; transform: translateX(-8px) scale(1.4); } }
.pcpm { width: 76px; font-size: 12px; opacity: .7; font-variant-numeric: tabular-nums; }
</style>
