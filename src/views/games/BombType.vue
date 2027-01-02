<script setup>
import { useGameAssignment, hitAccuracy, reachedGoal } from '../../lib/gameAssignment'

import { gameSettings } from '../../lib/gameConfig'
// 💣 拆弹游戏：限时打出正确字符序列；打错引线缩短；多关卡递增
import { ref, onBeforeUnmount, computed } from 'vue'
import { NButton, NSpace, useMessage } from 'naive-ui'
import { selectedBank } from '../../lib/materials'
import MaterialPicker from '../../components/MaterialPicker.vue'
import { GAME_WORDS } from '../../data/texts'
import { confetti } from '../../lib/confetti'
import { playFx } from '../../lib/sound'
import { saveLog } from '../../lib/records'
import EnglishHint from '../../components/EnglishHint.vue'
import GameShell from './GameShell.vue'

const { settings } = defineProps({ settings: { type: Object, default: () => gameSettings('bomb') } })

const message = useMessage()
const state = ref('ready')
const score = ref(0)
const level = ref(1)
const fuse = ref(100)      // 引线百分比
const code = ref('')       // 需要打出的序列
const pos = ref(0)
const hits = ref(0)
const misses = ref(0)
const startedAt = ref(0)
const exploded = ref(false)

let timer
const fuseSpeed = computed(() => (0.35 + level.value * 0.1) * settings.burn)

const meanings=ref(null)
let words = GAME_WORDS.en
function genCode() {
  const n = words.some(w=>w.includes(' ') || w.length>10) ? 1 : Math.min(2 + Math.ceil(level.value / 2), 6)
  code.value = Array.from({ length: n }, () => words[Math.floor(Math.random() * words.length)]).join(' ')
  pos.value = 0
}

const material=ref(null)
const bankError=ref('')
const loading = ref(false)
let disposed = false
async function start() {
  if (loading.value || state.value === 'playing') return
  loading.value = true
  bankError.value=''
  const bank = await selectedBank(material.value,'en','bomb')
  if (!bank) {
    bankError.value='当前词库没有符合条件的词条，请切换词库'
    loading.value=false
    return
  }
  loading.value = false
  if (disposed) return
  words=bank.en
  meanings.value=bank.enMap
  state.value = 'playing'
  exploded.value = false
  score.value = 0; level.value = 1; fuse.value = 100
  hits.value = 0; misses.value = 0
  startedAt.value = Date.now()
  genCode()
  timer = setInterval(() => {
    fuse.value -= fuseSpeed.value
    if (fuse.value <= 0) explode()
  }, 50)
  setTimeout(() => document.getElementById('bomb-input')?.focus(), 50)
}

function onKeydown(e) {
  if (state.value !== 'playing' || exploded.value) return
  if (e.key.length !== 1) return
  e.preventDefault()
  const expect = code.value[pos.value]
  if (e.key === expect) {
    pos.value++; hits.value++
    playFx('tick')
    if (pos.value >= code.value.length) {
      // 拆弹成功，下一关
      score.value += level.value * 50 + Math.round(fuse.value)
      if (reachedGoal(assignment, score.value, hits.value, misses.value)) return gameOver(true)
      level.value++
      fuse.value = Math.min(100, fuse.value + settings.refill)
      playFx('win')
      const bomb = document.querySelector('.bomb')
      if (bomb) {
        const r = bomb.getBoundingClientRect()
        confetti({ count: 36, spread: 0.7, x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight })
      }
      genCode()
    }
  } else {
    misses.value++
    fuse.value -= 6  // 错误惩罚：引线缩短
    playFx('boom')
  }
}

async function explode() {
  clearInterval(timer)
  exploded.value = true
  playFx('boom')
  await new Promise(r => setTimeout(r, 700))  // 先看爆炸动画再结算
  if (disposed) return
  return gameOver(false)
}
async function gameOver(won) {
  clearInterval(timer)
  state.value = 'over'
  playFx(won ? 'win' : 'lose')
  const dur = (Date.now() - startedAt.value) / 1000
  const acc = hitAccuracy(hits.value,misses.value)
  if(assignment)return assignment.finish(score.value,{accuracy:acc,errors:misses.value,durationSec:dur})
  const { unlocked } = await saveLog({ kind: 'game', game: 'bomb', result: { score: score.value, accuracy: acc, durationSec: dur, activeSec: dur } })
  unlocked.forEach(a => message.info(`${a.icon} 解锁成就：${a.title}`))
}
onBeforeUnmount(() => { disposed = true; clearInterval(timer) })
const assignment=useGameAssignment((g,row)=>{ material.value=row; start() },score)
</script>

<template>
  <GameShell :level="level" game="bomb" title="拆弹游戏 BombType" :score="score" :state="state" @restart="start">
    <template #setup>
      <n-space vertical align="center">
        <p style="opacity:.6">在引线烧完前打出拆弹密码！打错字符引线会加速缩短。</p>
        <MaterialPicker v-model="material" lang="en" game="bomb" :disabled="loading"/>
        <small v-if="bankError" role="alert">{{bankError}}</small>
        <n-button type="primary" size="large" :loading="loading" @click="start">开始拆弹</n-button>
      </n-space>
    </template>
    <template #over><p>坚持到了第 {{ level }} 关 💥</p></template>

    <div class="bomb-area world-stage" tabindex="0" @keydown="onKeydown" id="bomb-input">
      <div class="bomb" :class="{ danger: fuse < 30 && !exploded, exploded }"><span v-if="exploded">💥</span><img v-else width="120" src="/art/icons/bomb.webp" alt=""></div>
      <div class="fuse-bar">
        <div class="fuse-fill" :style="{ width: fuse + '%' }" :class="{ danger: fuse < 30 }"></div>
        <span class="spark" :style="{ left: `calc(${fuse}% - 10px)` }">✨</span>
      </div>
      <div class="code">
        <span class="done">{{ code.slice(0, pos) }}</span><span class="cur">{{ code[pos] === ' ' ? '␣' : code[pos] }}</span><span class="rest">{{ code.slice(pos + 1) }}</span>
      </div>
      <EnglishHint :meanings="meanings" :text="code" :position="pos" />
      <p class="hint">点击此区域后直接敲键盘输入</p>
    </div>
  </GameShell>
</template>

<style scoped>
.bomb-area { max-width: 640px; margin: 0 auto; background: linear-gradient(#161024cc,#140f27ed),url('/art/bomb.webp') center / cover;
  border-radius: 12px; padding: 30px; text-align: center; outline: none; color: #fff; cursor: text; }
.bomb-area:focus { box-shadow: 0 0 0 3px var(--kp-primary); }
.bomb { font-size: 72px; }
.bomb.danger { animation: shake2 .2s infinite; }
@keyframes shake2 { 25% { transform: rotate(-4deg); } 75% { transform: rotate(4deg); } }
.bomb.exploded { animation: explodeAnim .7s ease-out forwards; }
@keyframes explodeAnim { 0% { transform: scale(.6); opacity: 1; }
  50% { transform: scale(2.4); opacity: 1; }
  100% { transform: scale(3.2); opacity: .2; } }
.fuse-bar { position: relative; height: 14px; background: rgba(255,255,255,.15); border-radius: 7px; margin: 18px 30px; }
.fuse-fill { height: 100%; background: linear-gradient(90deg,#f59e0b,#fbbf24); border-radius: 7px; transition: width .05s linear; }
.fuse-fill.danger { background: linear-gradient(90deg,#dc2626,#f87171); }
.spark { position: absolute; top: -8px; font-size: 16px; }
.code { font-size: 28px; font-family: 'JetBrains Mono', monospace; font-weight: 700; margin: 20px 0 6px;
  word-break: break-all; }
.code .done { color: #34d399; }
.code .cur { background: var(--kp-primary); border-radius: 4px; padding: 0 2px; }
.code .rest { opacity: .55; }
.hint { font-size: 12px; opacity: .5; }
</style>
