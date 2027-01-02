<script setup>
import { useGameAssignment, hitAccuracy, reachedGoal } from '../../lib/gameAssignment'

import { gameSettings } from '../../lib/gameConfig'
// 🚀 太空射击：敌机带字母/单词，打出内容击落；难度递增；中英文切换
import { ref, onBeforeUnmount, computed } from 'vue'
import { NButton, NRadioGroup, NRadioButton, NSpace, useMessage } from 'naive-ui'
import { GAME_WORDS } from '../../data/texts'
import { selectedBank } from '../../lib/materials'
import MaterialPicker from '../../components/MaterialPicker.vue'
import { playFx } from '../../lib/sound'
import { saveLog } from '../../lib/records'
import GameShell from './GameShell.vue'

const { settings } = defineProps({ settings: { type: Object, default: () => gameSettings('space') } })

const message = useMessage()
const state = ref('ready') // ready | playing | over
const mode = ref('en')     // en | zh | letters
const score = ref(0)
const lives = ref(settings.maxLives)
const level = ref(1)
const enemies = ref([])    // {id, word, typed, x, y, speed}
const input = ref('')
const hits = ref(0)
const misses = ref(0)
const startedAt = ref(0)

let raf, spawnTimer, idSeq = 0
const W = ref(900), H = ref(560)
const arena = ref(null)
const WORDS = ref(GAME_WORDS)
const composing = ref(false)
const effects = ref([])   // 射击特效 {id, type: laser|boom, ...}

function addEffect(fx, ttl) {
  const id = idSeq++
  effects.value.push({ id, ...fx })
  setTimeout(() => { effects.value = effects.value.filter(e => e.id !== id) }, ttl)
}
function shootFx(target) {
  // 激光：从底部炮台射向目标
  const x1 = W.value / 2, y1 = H.value - 56
  const dx = target.x - x1, dy = (target.y + 16) - y1
  addEffect({ type: 'laser', x1, y1, len: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) * 180 / Math.PI }, 180)
  addEffect({ type: 'boom', x: target.x, y: target.y }, 450)
}

function pool() {
  if (mode.value === 'letters') return WORDS.value.letters
  return WORDS.value[mode.value]
}

function spawn() {
  const words = pool()
  const word = words[Math.floor(Math.random() * words.length)]
  enemies.value.push({
    id: idSeq++, word, typed: 0,
    x: 80 + Math.random() * (W.value - 160),
    y: -20,
    speed: settings.baseSpeed + (level.value - 1) * settings.speedIncrement + Math.random() * 0.2,
  })
}

const material=ref(null)
const bankError=ref('')
const loading = ref(false)
let disposed = false
async function start() {
  if (loading.value || state.value === 'playing') return
  loading.value = true
  bankError.value=''
  const bank = await selectedBank(material.value,mode.value,'space')
  if (!bank) {
    bankError.value='当前词库没有符合条件的词条，请切换词库'
    loading.value=false
    return
  }
  loading.value = false
  if (disposed) return
  WORDS.value = { ...bank, en: bank.arcade || bank.en }
  // 画布自适应容器宽度（开始时 arena 未渲染，量外层 shell）
  W.value = Math.min(1200, Math.max(160, (document.querySelector('.shell')?.clientWidth || 940) - 8))
  H.value = Math.min(640, Math.max(480, Math.round(window.innerHeight * 0.62)))
  state.value = 'playing'
  effects.value = []
  score.value = 0; lives.value = settings.maxLives; level.value = 1
  enemies.value = []; input.value = ''; hits.value = 0; misses.value = 0
  startedAt.value = Date.now()
  spawnTimer = setInterval(spawn, settings.spawnBase)
  loop()
  setTimeout(() => document.getElementById('space-input')?.focus(), 50)
}

function loop() {
  raf = requestAnimationFrame(loop)
  for (const e of enemies.value) {
    e.y += e.speed * (1 + level.value * 0.08)
    if (e.y > H.value - 30) {
      enemies.value = enemies.value.filter(x => x.id !== e.id)
      lives.value--
      playFx('boom')
      if (lives.value <= 0) return gameOver()
    }
  }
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
  input.value = v
  if (!v) return
  // 匹配：优先已部分匹配的敌机，否则任意前缀匹配
  const sorted = [...enemies.value].sort((a, b) => b.y - a.y)
  const target = sorted.find(en => en.word.startsWith(v))
  if (target) {
    target.typed = v.length
    if (v === target.word) {
      shootFx(target)
      const pts = target.word.length * 10 + level.value * 5
      addEffect({ type: 'float', x: target.x, y: target.y - 14, text: `+${pts}`, cls: 'score' }, 900)
      const meaning = WORDS.value.enMap?.[target.word]
      if (mode.value === 'en' && meaning) {
        addEffect({ type: 'float', x: target.x, y: target.y + 22, text: `${target.word} · ${meaning}`, cls: 'meaning' }, 1500)
      }
      enemies.value = enemies.value.filter(x => x.id !== target.id)
      score.value += pts
      level.value = 1 + Math.floor(score.value / settings.levelScoreStep)
      hits.value++
      if (reachedGoal(assignment, score.value, hits.value, misses.value)) return gameOver(true)
      playFx('pop')
      e.target.value = ''; input.value = ''
      enemies.value.forEach(en => en.typed = 0)
    }
  } else {
    misses.value++
    playFx('tick')
    e.target.value = ''; input.value = ''
    enemies.value.forEach(en => en.typed = 0)
  }
}

async function gameOver(won = false) {
  cancelAnimationFrame(raf); clearInterval(spawnTimer)
  state.value = 'over'
  playFx(won ? 'win' : 'lose')
  const dur = (Date.now() - startedAt.value) / 1000
  const acc = hitAccuracy(hits.value,misses.value)
  if(assignment)return assignment.finish(score.value,{accuracy:acc,errors:misses.value,durationSec:dur})
  const { unlocked } = await saveLog({ kind: 'game', game: 'space', result: { score: score.value, accuracy: acc, durationSec: dur, activeSec: dur } })
  unlocked.forEach(a => message.info(`${a.icon} 解锁成就：${a.title}`))
}

onBeforeUnmount(() => { disposed = true; cancelAnimationFrame(raf); clearInterval(spawnTimer) })
const assignment=useGameAssignment((g,row)=>{ material.value=row; mode.value=g.lang; start() },score)
</script>

<template>
  <GameShell :level="level" game="space" title="太空射击 SpaceType" :score="score" :state="state" :extra="`❤️ ${lives}`" @restart="start">
    <template #setup>
      <n-space vertical align="center">
        <n-radio-group v-model:value="mode" :disabled="loading">
          <n-radio-button value="letters">字母模式</n-radio-button>
          <n-radio-button value="en">英文单词 / 短语</n-radio-button>
          <n-radio-button value="zh">中文词语</n-radio-button>
        </n-radio-group>
        <MaterialPicker v-model="material" :lang="mode" game="space" :disabled="loading"/>
        <small v-if="bankError" role="alert">{{bankError}}</small>
        <p style="opacity:.6">打出敌机上的内容并击落它们！敌机落地扣一条命。</p>
        <n-button type="primary" size="large" :loading="loading" @click="start">开始游戏</n-button>
      </n-space>
    </template>

    <div ref="arena" class="space world-stage" :style="{ width: '100%', maxWidth: W + 'px', height: H + 'px' }" @click="$el?.querySelector('#space-input')?.focus()">
      <div v-for="e in enemies" :key="e.id" class="enemy" :style="{ left: e.x + 'px', top: e.y + 'px' }">
        <div class="ship"><i></i></div>
        <div class="word">
          <span class="done">{{ e.word.slice(0, e.typed) }}</span><span>{{ e.word.slice(e.typed) }}</span>
          <small v-if="mode === 'en'">{{ WORDS.enMap[e.word] }}</small>
        </div>
      </div>
      <template v-for="fx in effects" :key="fx.id">
        <div v-if="fx.type === 'laser'" class="laser"
          :style="{ left: fx.x1 + 'px', top: fx.y1 + 'px', width: fx.len + 'px', transform: `rotate(${fx.angle}deg)` }"></div>
        <div v-else-if="fx.type === 'boom'" class="boom" :style="{ left: fx.x + 'px', top: fx.y + 'px' }">💥</div>
        <div v-else class="float-fx" :class="fx.cls" :style="{ left: fx.x + 'px', top: fx.y + 'px' }">{{ fx.text }}</div>
      </template>
      <div class="cannon" :class="{upgraded:level>=2}">
        <img v-if="level>=3" class="escort" src="/art/icons/space.webp" alt=""/>
        <img width="66" src="/art/icons/space.webp" alt="">
        <img v-if="level>=3" class="escort" src="/art/icons/space.webp" alt=""/>
      </div>
      <input id="space-input" class="game-input" @paste.prevent @drop.prevent autocapitalize="off" spellcheck="false" autocomplete="off" @input="onInput"
        @compositionstart="onCompStart" @compositionend="onCompEnd"
        :placeholder="mode === 'zh' ? '可使用中文输入法' : '在此输入敌机上的英文'" />
    </div>
  </GameShell>
</template>

<style scoped>
.space { position: relative; margin: 0 auto; border-radius: 12px; overflow: hidden;
  background: url('/art/galaxy.webp') center / cover #0b1026; max-width: 100%; }
.enemy { width:max-content; max-width:158px; overflow-wrap:anywhere; position: absolute; text-align: center; transform: translateX(-50%); }
.ship { position:relative; width:42px; margin:12px auto 5px; height:12px; border-radius:50%; background:linear-gradient(#f1efff,#8972f9 60%,#5634b4); box-shadow:0 4px 9px #60f5ff80; }
.ship::before { content:""; position:absolute; left:11px; bottom:6px; width:20px; height:15px; border-radius:14px 14px 5px 5px; background:radial-gradient(circle at 30% 25%,white,#5beafc 24%,#1368c0 86%); border:1px solid #99f4ff; }
.ship i { position:absolute; left:19px; bottom:2px; width:4px; height:3px; border-radius:50%; background:#fcf987; box-shadow:-11px -1px #fcf987,11px -1px #fcf987; }
.word { background: rgba(4,12,45,.86); color: #fff; padding: 1px 8px; border-radius: 8px; font-weight: 700;
  font-family: 'JetBrains Mono', monospace; }
.word .done { color: #34d399; }
.escort {width:31px}
.upgraded {filter:drop-shadow(0 0 6px #ffcf30)}
.cannon { white-space:nowrap;pointer-events:none;position: absolute; bottom: 32px; left: 50%; transform: translateX(-50%); font-size: 34px; }
.laser { position: absolute; height: 3px; border-radius: 2px; transform-origin: left center; z-index: 2;
  background: linear-gradient(90deg, #fff, #22d3ee 30%, #a855f7); box-shadow: 0 0 8px #22d3ee;
  animation: laserfade .18s linear forwards; }
@keyframes laserfade { to { opacity: 0; } }
.boom { position: absolute; transform: translate(-50%, -50%); font-size: 30px; z-index: 2; pointer-events: none;
  animation: boomup .45s ease-out forwards; }
@keyframes boomup { 0% { transform: translate(-50%,-50%) scale(.4); opacity: 1; }
  60% { transform: translate(-50%,-50%) scale(1.6); opacity: 1; }
  100% { transform: translate(-50%,-50%) scale(2.1); opacity: 0; } }
.float-fx { position: absolute; transform: translateX(-50%); z-index: 3; pointer-events: none;
  animation: floatup 1.4s ease-out forwards; white-space: nowrap; }
.float-fx.score { color: #fde047; font-weight: 900; font-size: 20px; text-shadow: 0 0 8px rgba(0,0,0,.6); }
.float-fx.meaning { background: rgba(255,255,255,.95); color: #4338ca; font-weight: 700; font-size: 15px;
  padding: 3px 12px; border-radius: 14px; box-shadow: 0 2px 10px rgba(0,0,0,.35); }
@keyframes floatup { 0% { opacity: 0; margin-top: 6px; } 15% { opacity: 1; margin-top: 0; }
  80% { opacity: 1; } 100% { opacity: 0; margin-top: -34px; } }
small { display:block; font:600 13px/1.4 sans-serif; color:#fff6c0; }
.game-input { position: absolute; bottom: 0; left: 0; width: 100%; border: none; padding: 8px 14px;
  font-size: 16px; background: rgba(255,255,255,.92); outline: none; font-family: 'JetBrains Mono', monospace; }
</style>
