<script setup>
import { useGameAssignment } from '../../lib/gameAssignment'

import { gameSettings } from '../../lib/gameConfig'
// 🎯 打地鼠：地鼠头上显示字母/单词，打出对应内容击打；适合初学者
import { ref, onBeforeUnmount } from 'vue'
import { NButton, NRadioGroup, NRadioButton, NSpace, useMessage } from 'naive-ui'
import { GAME_WORDS } from '../../data/texts'
import { selectedBank } from '../../lib/materials'
import MaterialPicker from '../../components/MaterialPicker.vue'
import { confetti } from '../../lib/confetti'
import { playFx } from '../../lib/sound'
import { saveLog } from '../../lib/records'
import GameShell from './GameShell.vue'

const { settings } = defineProps({ settings: { type: Object, default: () => gameSettings('mole') } })

const message = useMessage()
const state = ref('ready')
const mode = ref('letters')
const score = ref(0)
const timeLeft = ref(settings.seconds)
const holes = ref(Array.from({ length: 9 }, (_, i) => ({ i, mole: null, bonk: false })))
const hits = ref(0)
const misses = ref(0)

let popTimer, clockTimer
const WORDS = ref(GAME_WORDS)
const composing = ref(false)

function popMole() {
  const empty = holes.value.filter(h => !h.mole)
  if (!empty.length) return
  const h = empty[Math.floor(Math.random() * empty.length)]
  const words = mode.value === 'letters' ? WORDS.value.letters : WORDS.value[mode.value]
  const word = words[Math.floor(Math.random() * words.length)]
  const ttl = mode.value==='letters' ? 2600 : 4200 + Math.max(0,word.length-6)*400
  h.mole = { word, typed: 0, ttl: Date.now()+ttl }
}

const material=ref(null)
const bankError=ref('')
const loading = ref(false)
let disposed = false
async function start() {
  if (loading.value || state.value === 'playing') return
  loading.value = true
  bankError.value=''
  const bank = await selectedBank(material.value,mode.value,'mole')
  if (!bank) {
    bankError.value='当前词库没有符合条件的词条，请切换词库'
    loading.value=false
    return
  }
  loading.value = false
  if (disposed) return
  WORDS.value = { ...bank, en: bank.arcade || bank.en }
  state.value = 'playing'
  score.value = 0; timeLeft.value = settings.seconds; hits.value = 0; misses.value = 0
  holes.value.forEach(h => { h.mole = null; h.bonk = false; h.float = null })
  popTimer = setInterval(() => {
    popMole()
    for (const h of holes.value) if (h.mole && Date.now() > h.mole.ttl) h.mole = null
  }, settings.interval)
  clockTimer = setInterval(() => {
    timeLeft.value--
    if (timeLeft.value <= 0) gameOver()
  }, 1000)
  setTimeout(() => document.getElementById('mole-input')?.focus(), 50)
}

// 中文输入法：拼音组词阶段不处理，上屏后才匹配
function onCompStart() { composing.value = true }
function onCompEnd(e) { composing.value = false; handleInput(e) }
function onInput(e) {
  if (composing.value) return
  handleInput(e)
}
function handleInput(e) {
  const v = e.target.value.toLowerCase()
  if (!v) return
  const withMole = holes.value.filter(h => h.mole && !h.bonk)
  const target = withMole.find(h => h.mole.word.startsWith(v))
  if (target) {
    target.mole.typed = v.length
    if (v === target.mole.word) {
      const pts = target.mole.word.length * 10
      score.value += pts
      hits.value++
      target.bonk = true
      const meaning = mode.value === 'en' ? WORDS.value.enMap?.[target.mole.word] : ''
      target.float = { text: `+${pts}`, meaning: meaning ? `${target.mole.word} · ${meaning}` : '' }
      playFx('pop')
      setTimeout(() => { target.mole = null; target.bonk = false }, 250)
      setTimeout(() => { target.float = null }, 1300)
      e.target.value = ''
      withMole.forEach(h => h.mole && (h.mole.typed = 0))
    }
  } else {
    misses.value++
    e.target.value = ''
    withMole.forEach(h => h.mole && (h.mole.typed = 0))
  }
}

async function gameOver() {
  clearInterval(popTimer); clearInterval(clockTimer)
  state.value = 'over'
  playFx('win')
  confetti({ count: 70 })
  const acc = hits.value + misses.value ? Math.round(hits.value / (hits.value + misses.value) * 1000) / 10 : 100
  if(assignment)return assignment.finish(score.value,{accuracy:acc,errors:misses.value,durationSec:settings.seconds})
  const { unlocked } = await saveLog({ kind: 'game', game: 'mole', result: { score: score.value, accuracy: acc, durationSec: settings.seconds, activeSec: settings.seconds } })
  unlocked.forEach(a => message.info(`${a.icon} 解锁成就：${a.title}`))
}
onBeforeUnmount(() => { disposed = true; clearInterval(popTimer); clearInterval(clockTimer) })
const assignment=useGameAssignment((g,row)=>{ material.value=row; mode.value=g.lang; start() },score)
</script>

<template>
  <GameShell :level="1+Math.floor(hits/6)" game="mole" title="打地鼠 MoleType" :score="score" :state="state" :extra="`⏱ ${timeLeft}s`" @restart="start">
    <template #setup>
      <n-space vertical align="center">
        <n-radio-group v-model:value="mode" :disabled="loading">
          <n-radio-button value="letters">字母（入门）</n-radio-button>
          <n-radio-button value="en">英文单词 / 短语</n-radio-button>
          <n-radio-button value="zh">中文词语</n-radio-button>
        </n-radio-group>
        <MaterialPicker v-model="material" :lang="mode" game="mole" :disabled="loading"/>
        <small v-if="bankError" role="alert">{{bankError}}</small>
        <p style="opacity:.6">{{ settings.seconds }} 秒限时！打出地鼠头上的内容击打它。</p>
        <n-button type="primary" size="large" :loading="loading" @click="start">开始游戏</n-button>
      </n-space>
    </template>
    <template #over><p>命中 {{ hits }} 只地鼠</p></template>

    <div class="field world-stage">
      <div class="grid">
        <div v-for="h in holes" :key="h.i" class="hole">
          <div v-if="h.mole" class="mole" :class="{ bonk: h.bonk }">
            <div class="word"><span class="done">{{ h.mole.word.slice(0, h.mole.typed) }}</span>{{ h.mole.word.slice(h.mole.typed) }}
              <small v-if="mode === 'en'">{{ WORDS.enMap[h.mole.word] }}</small>
            </div>
            <span v-if="h.bonk">💫</span><img v-else width="68" src="/art/icons/mole.webp" alt="">
          </div>
          <div v-if="h.float" class="hole-float">
            <div class="hf-score">{{ h.float.text }}</div>
            <div v-if="h.float.meaning" class="hf-meaning">{{ h.float.meaning }}</div>
          </div>
          <div class="dirt"></div>
        </div>
      </div>
      <input id="mole-input" class="game-input" @paste.prevent @drop.prevent autocapitalize="off" spellcheck="false" autocomplete="off" @input="onInput"
        @compositionstart="onCompStart" @compositionend="onCompEnd" :placeholder="mode === 'zh' ? '可使用中文输入法' : '在此输入地鼠头上的英文'" />
    </div>
  </GameShell>
</template>

<style scoped>
.field { max-width: 1000px; margin: 0 auto; background: url('/art/grass.webp') center / cover #bbf7d0;
  border-radius: 12px; padding: 12px 3% 0; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.hole { position: relative; height: 150px; display: flex; align-items: flex-end; justify-content: center; }
.dirt { width: 86%; height: 24px; box-shadow:0 4px 0 #d49b55, 0 7px 8px #443d1444; background:radial-gradient(ellipse at 50% 90%, #a15b24, #4a270f 75%); border-radius: 50%; }
.mole { max-width:100%; line-height:1.35; color:#172345; overflow-wrap:anywhere; position: absolute; bottom: 14px; font-size: 40px; text-align: center; animation: pop .2s; }
.mole.bonk { transform: scale(1.2); }
@keyframes pop { from { transform: translateY(30px); opacity: 0; } }
.word { font-size: 15px; font-weight: 800; background: #fff; border-radius: 8px; padding: 1px 8px;
  margin-bottom: 4px; font-family: 'JetBrains Mono', monospace; box-shadow: 0 2px 6px rgba(0,0,0,.15); }
.word small { display:block; max-height:3em; overflow:auto; color:#225fa4; }
.word .done { color: #10b981; }
.hole-float { position: absolute; top: 0; left: 50%; transform: translateX(-50%); text-align: center;
  z-index: 3; pointer-events: none; animation: holeFloat 1.3s ease-out forwards; }
.hf-score { color: #ea580c; font-weight: 900; font-size: 20px; text-shadow: 0 1px 3px #fff; }
.hf-meaning { background: rgba(255,255,255,.95); color: #4338ca; font-weight: 700; font-size: 13px;
  padding: 2px 10px; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,.2); white-space: nowrap; }
@keyframes holeFloat { 0% { opacity: 0; margin-top: 10px; } 15% { opacity: 1; margin-top: 0; }
  80% { opacity: 1; } 100% { opacity: 0; margin-top: -26px; } }
.game-input { width: 100%; border: none; padding: 9px 14px; font-size: 16px; margin-top: 20px;
  border-radius: 10px 10px 0 0; outline: none; font-family: 'JetBrains Mono', monospace; }
</style>
