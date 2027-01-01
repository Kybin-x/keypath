<script setup>
import { nextTick, onBeforeUnmount, ref } from 'vue'
import { NButton, NRadioButton, NRadioGroup } from 'naive-ui'
import { getGameWords } from '../../lib/gameWords'
import { GAME_WORDS } from '../../data/texts'
import { useGameRound } from '../../lib/gameRound'
import { playFx, playKey } from '../../lib/sound'
import GameShell from './GameShell.vue'

const { state, score, status, begin, finish } = useGameRound('garden')
const lang = ref('en')
const loading = ref(false)
const input = ref(null)
const word = ref('')
const typed = ref('')
const flowers = ref(0)
const combo = ref(0)
const longest = ref(0)
const seconds = ref(60)
const missed = ref(false)
const colors = ['#ff9ca9','#ffdc6d','#bbadff','#fcac73','#f593df']
let pool, deadline, timer, errors, hits, disposed = false
const accuracy = ref(0)
function nextWord() {
  let i = Math.floor(Math.random() * pool.length)
  if (pool[i] === word.value) i = (i + 1) % pool.length
  word.value = pool[i]
  typed.value = ''
}
async function start() {
  if (loading.value) return
  loading.value = true
  const words = await getGameWords().catch(() => GAME_WORDS)
  if (disposed) return
  loading.value = false
  const valid = lang.value === 'en' ? /^[a-z]{1,14}$/i : /^[\u3400-\u9fff]{1,8}$/
  pool = words[lang.value].filter(w => typeof w === 'string' && valid.test(w)).map(w => w.toLowerCase())
  if (!pool.length) pool = GAME_WORDS[lang.value]
  begin()
  errors = hits = combo.value = longest.value = flowers.value = 0
  missed.value = false
  seconds.value = 60
  nextWord()
  await nextTick()
  if (disposed) return
  input.value.focus()
  deadline = Date.now() + 60000
  timer = setInterval(tick, 100)
}
function tick() {
  if (state.value !== 'playing') return
  seconds.value = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
  if (!seconds.value) {
    clearInterval(timer)
    accuracy.value = hits ? Math.round(hits * 100 / (hits + errors)) : 0
    finish(lang.value, { durationSec: 60, cpm: hits, wpm: Math.round(hits / 5), accuracy: accuracy.value, errors })
  }
}
function read(e) {
  if (e.isComposing || state.value !== 'playing') return
  const value = e.target.value.toLowerCase()
  e.target.value = ''
  if (Date.now() >= deadline) return tick()
  for (const c of value) {
    missed.value = c !== word.value[typed.value.length]
    playKey('game', !missed.value)
    if (missed.value) {
      errors++
      combo.value = 0
      break
    }
    hits++
    typed.value += c
    if (typed.value === word.value) {
      flowers.value++
      combo.value++
      longest.value = Math.max(longest.value, combo.value)
      score.value += word.value.length * (lang.value === 'zh' ? 10 : 5) + Math.min(10, combo.value - 1) * 2
      playFx('pop')
      nextWord()
      break
    }
  }
}
onBeforeUnmount(() => { disposed = true; clearInterval(timer) })
</script>

<template>
  <GameShell title="🌷 萤火花园" :state="state" :score="score" :extra="state === 'ready' ? '' : '剩余 ' + seconds + ' 秒'" @restart="start">
    <template #setup>
      <div style="font-size:40px">🌱　🌷　🌻</div>
      <h2>用 60 秒种一座花园</h2>
      <p>输入完整词语，花朵就会绽放。连续拼对有额外奖励，打错后从当前字继续。</p>
      <n-radio-group v-model:value="lang" :disabled="loading">
        <n-radio-button value="en">英文单词</n-radio-button>
        <n-radio-button value="zh">中文词语</n-radio-button>
      </n-radio-group>
      <p><n-button type="primary" size="large" :loading="loading" @click="start">开始种花</n-button></p>
    </template>
    <div class="garden" @click="input?.focus()">
      <div class="bar" :style="{ width: seconds / 60 * 100 + '%' }"></div>
      <div>已开花 {{ flowers }} 朵　·　连续 {{ combo }} 词</div>
      <div class="word"><span>{{ typed }}</span>{{ word.slice(typed.length) }}</div>
      <input ref="input" :disabled="state !== 'playing'" :class="{ missed }" aria-label="输入上方词语"
        autocomplete="off" autocapitalize="off" spellcheck="false" :placeholder="lang === 'zh' ? '请使用中文输入法' : '输入上方单词'"
        @paste.prevent @drop.prevent @input="read" @compositionend="read" />
      <p aria-live="polite">{{ missed ? '再试一次，接着输入「' + word[typed.length] + '」' : '打对后自动换词' }}</p>
      <svg viewBox="0 0 900 180" aria-hidden="true">
        <path fill="#226a63" d="M0 80Q200 20 450 90T900 70V180H0Z"/>
        <path fill="#15534d" d="M0 120Q300 180 540 100T900 90V180H0Z"/>
        <circle v-for="i in 28" :key="i" :cx="i*187%900" :cy="i*71%124" r="2.5" fill="#fff9b2" class="glow" :style="{ animationDelay: -i*.3+'s' }"/>
        <g v-for="i in Math.min(flowers, 28)" :key="'f'+i" :transform="'translate('+(28+(i*13%28)*31)+','+(75+i*43%65)+')'">
          <path stroke="#91ce76" stroke-width="4" d="M0 0v40m0-10l12-10m-12 5l-9-11"/>
          <g class="bloom"><ellipse v-for="j in 6" :key="j" :transform="'rotate('+60*j+')'" cy="-11" rx="8" ry="11" :fill="colors[i%5]"/>
            <circle r="7" fill="#fff6bc"/></g>
        </g>
      </svg>
    </div>
    <template #over>
      <b>收获 {{ flowers }} 朵花 · 最长连击 {{ longest }} 词</b>
      <p>准确率 {{ accuracy }}%</p>
      <small>{{ status }}</small>
    </template>
  </GameShell>
</template>

<style scoped>
.garden { position: relative; background: radial-gradient(ellipse at 50% 110%,#298376,#133957 65%,#101e38); border-radius: 18px; overflow: hidden; text-align: center; color: white; padding: 32px 0 0; }
.bar { position: absolute; top: 0; height: 6px; background: #91f7cf; transition: width 1s linear; }
.word { font-size: clamp(24px,5vw,52px); font-weight: bold; letter-spacing: 2px; margin: 28px 12px; overflow-wrap: anywhere; }
.word span { color: #74f9b4; }
input { padding: 12px; width: min(300px,90%); text-align: center; color: #12434a; font-size: 17px; border-radius: 12px; border: 3px solid transparent; outline: none; }
input:focus { border-color: #85ecc0; }
input.missed { border-color: #ff928e; }
svg { display: block; width: 100%; max-height: 220px; }
.glow { filter: drop-shadow(0 0 4px #fff67c); animation: blink 2s ease-in-out infinite alternate; }
.bloom { animation: bloom .35s ease-out; }
@keyframes blink { to { opacity: .3; transform: translateY(-12px); } }
@keyframes bloom { from { transform: scale(.1); } }
@media (prefers-reduced-motion: reduce) { .glow,.bloom { animation: none; } }
</style>
