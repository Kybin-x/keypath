<script setup>
import { useGameAssignment } from '../../lib/gameAssignment'

import { gameSettings } from '../../lib/gameConfig'
import { computed, onBeforeUnmount, ref } from 'vue'
import { NButton } from 'naive-ui'
import GameShell from './GameShell.vue'
import { useGameRound } from '../../lib/gameRound'
import { playFx } from '../../lib/sound'

const { settings } = defineProps({ settings: { type: Object, default: () => gameSettings('orbit') } })

const { state, score, status, begin, finish } = useGameRound('orbit')
const keys = [...'ASDFJKL;']
// 星点沿键盘顺序排列，答对一键连一段线。
const points = ['16,48','52,20','88,40','124,10','160,35','196,22','232,50','268,18']
const trace = computed(() => pattern.value.slice(0,index.value).map(key => points[keys.indexOf(key)]).join(' '))
const stage = ref(1)
const hearts = ref(settings.lives)
const pattern = ref([])
const index = ref(0)
const flash = ref('')
const phase = ref('')
const hint = computed(() => ({
  watch: '记住亮起的星星', echo: '按顺序敲击或点选星星', miss: '顺序不对，再看一次', pass: '连接成功！',
})[phase.value])
let timer, startTime, hits, errors
function start() {
  clearTimeout(timer)
  begin()
  stage.value = 1
  hearts.value = settings.lives
  hits = errors = 0
  startTime = Date.now()
  nextStage()
}
function nextStage() {
  const pool = keys.slice(0, 4).concat(keys.slice(4, Math.min(8, 4 + stage.value)))
  pattern.value = Array.from({ length: 3 + Math.floor((stage.value - 1) / 2) }, () => pool[Math.floor(Math.random() * pool.length)])
  replay()
}
function replay() {
  phase.value = 'watch'
  index.value = 0
  let i = 0
  function light() {
    if (i === pattern.value.length) { phase.value = 'echo'; return }
    flash.value = pattern.value[i++]
    playFx('tick')
    timer = setTimeout(() => {
      flash.value = ''
      timer = setTimeout(light, 180)
    }, settings.flash - stage.value * 16)
  }
  timer = setTimeout(light, 550)
}
function answer(key) {
  if (state.value !== 'playing' || phase.value !== 'echo') return
  if (key !== pattern.value[index.value]) {
    errors++
    hearts.value--
    phase.value = 'miss'
    playFx('lose')
    if (!hearts.value) end()
    else timer = setTimeout(replay, 850)
    return
  }
  hits++
  playFx('pop')
  index.value++
  if (index.value === pattern.value.length) {
    phase.value = 'pass'
    score.value += pattern.value.length * 10 + hearts.value * 5
    if (stage.value === settings.stages) end()
    else timer = setTimeout(() => { stage.value++; nextStage() }, 800)
  }
}
function end() {
  finish('en', { won:hearts.value>0, accuracy: Math.round(100 * hits / (hits + errors)), errors, durationSec: (Date.now() - startTime) / 1000 })
}
function keydown(e) {
  if (e.isComposing || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return
  const key = e.key.toUpperCase()
  if (keys.includes(key)) answer(key)
}
window.addEventListener('keydown', keydown)
onBeforeUnmount(() => { clearTimeout(timer); window.removeEventListener('keydown', keydown) })
const assignment=useGameAssignment((g,row)=>{ start() },score)
</script>

<template>
  <GameShell :win="hearts>0" :level="stage" game="orbit" title="星图记忆" :state="state" :score="score" :extra="state === 'ready' ? '' : '共 ' + settings.stages + ' 关'" @restart="start">
    <template #setup>
      <img width="72" src="/art/icons/orbit.webp" alt="">
      <h2>记住星星亮起的顺序</h2>
      <p>等星星闪完，再依次按下对应的基准键。也可以直接点选星星。</p>
      <p>共 {{ settings.stages }} 关，猜错会消耗一颗心。保留的心越多，过关得分越高。</p>
      <n-button type="primary" size="large" @click="start">开始记忆</n-button>
    </template>
    <div class="sky world-stage">
      <div class="lives">{{ '♥ '.repeat(hearts) }}{{ '♡ '.repeat(settings.lives - hearts) }}</div>
      <h2 aria-live="polite">{{ hint }}</h2>
      <svg class="map" viewBox="0 0 284 64" aria-hidden="true">
        <polyline :points="trace" stroke="#ffdf8b" fill="none" stroke-width="1.5"/>
        <g v-for="(point,i) in points" :key="point" :transform="'translate(' + point + ')'">
          <path d="M0-7 2-2 7 0 2 2 0 7-2 2-7 0-2-2Z"
            :fill="flash === keys[i] || pattern.slice(0,index).includes(keys[i]) ? '#ffe599' : '#888fc4'"/>
        </g>
      </svg>
      <div class="sequence">
        <span v-for="(letter,i) in pattern" :key="i">{{ i < index ? letter : '·' }}</span>
      </div>
      <div class="stars">
        <button v-for="key in keys" :key="key" :class="{ lit: flash === key }" :disabled="phase !== 'echo' || state !== 'playing'"
          @click="answer(key)">{{ key }}</button>
      </div>
    </div>
    <template #over>
      <b>{{ hearts ? '全部关卡点亮！' : '已通过 ' + (stage - 1) + ' 关' }}</b>
      <p>最后的顺序　{{ pattern.join('  ') }}</p>
      <small>{{ status }}</small>
    </template>
  </GameShell>
</template>

<style scoped>
.sky { padding: 36px 12px 64px; color: white; border-radius: 20px; text-align: center; background:
  radial-gradient(circle at 10% 20%, #fff7 1px, transparent 1.6px) 0 0 / 83px 73px,
  radial-gradient(circle at 43% 67%, #bbdeff99 1px, transparent 1.6px) 0 0 / 117px 107px,
  linear-gradient(#07173455,#0e144077),url('/art/galaxy.webp') center / cover #111831; }
.map { width: min(88%,440px); margin-bottom: 8px; }
.lives { color: #ff96b9; font-size: 23px; }
.sequence, .stars { display: flex; justify-content: center; gap: clamp(4px,1vw,14px); }
.sequence span { width: clamp(20px,4vw,42px); font: 700 22px/42px monospace; border-bottom: 2px solid #95bfff; }
.stars { margin: 32px auto 0; max-width: 820px; }
.stars button { width: 10%; aspect-ratio: 1; padding: 0; border: 2px solid #a6b4ff77; background: #ffffff12; color: white; font: bold clamp(16px,3vw,32px) monospace; border-radius: 50%; opacity: 1; }
.stars button:enabled { cursor: pointer; }
.stars button:enabled:hover { border-color: white; }
.stars button.lit, .stars button:active:enabled { color: #2d2150; background: #fff3ab; box-shadow: 0 0 30px #ffda6c; transform: scale(1.1); }
@media(max-width:760px) { .stars { flex-wrap: wrap; gap: 10px; } .stars button { width: 20%; } }
</style>
