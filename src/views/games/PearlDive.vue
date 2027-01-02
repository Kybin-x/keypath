<script setup>
import { useGameAssignment } from '../../lib/gameAssignment'

import { gameSettings } from '../../lib/gameConfig'
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { NButton, NRadioGroup, NRadioButton } from 'naive-ui'
import GameShell from './GameShell.vue'
import { useGameRound } from '../../lib/gameRound'
import { selectedBank } from '../../lib/materials'
import MaterialPicker from '../../components/MaterialPicker.vue'
import { gloss } from '../../lib/english'
import { playFx, playKey } from '../../lib/sound'

const { settings } = defineProps({ settings: { type: Object, default: () => gameSettings('reef') } })

const layers = ref(1)
const total = computed(()=>settings.total * layers.value)
const level = computed(()=>layers.value===1 ? Math.min(3,1+Math.floor(pearls.value*3/total.value)) : 1+Math.floor(index.value/settings.total))
const layerPearls = computed(()=>pearls.value-Math.floor(index.value/settings.total)*settings.total)
const { state, score, status, begin, finish } = useGameRound('reef')
const material=ref(null)
const bankError=ref('')
const loading = ref(false)
const input = ref(null)
const deck = ref([])
const index = ref(0)
const typed = ref(0)
const revealed = ref(1)
const penalty = ref(0)
const message = ref('')
const pearls = ref(0)
const accuracy = ref(0)
const review = ref(new Set())
const card = computed(() => deck.value[index.value])
const solved = computed(() => pearls.value > index.value)
let disposed = false, started, timer, hits, errors

function resetCard() {
  typed.value = penalty.value = 0
  revealed.value = 1
  message.value = '从首字母开始输入'
}
async function start() {
  if (loading.value) return
  loading.value = true
  bankError.value=''
  const bank = await selectedBank(material.value,'en','reef')
  if (!bank) {
    bankError.value='当前词库没有符合条件的词条，请切换词库'
    loading.value=false
    return
  }
  if (disposed) return
  loading.value = false
  const words = bank.en
  const pool = []
  deck.value = Array.from({ length: total.value }, () => {
    if (!pool.length) pool.push(...words)
    const [word] = pool.splice(Math.floor(Math.random() * pool.length), 1)
    return { word, meaning: gloss(word, bank.enMap) }
  })
  // 远征先抽取全程词单，再按长度渐进。较小的词库每轮抽完才补满。
  if (layers.value>1) deck.value.sort((a,b)=>a.word.length-b.word.length)
  hits = errors = index.value = pearls.value = 0
  review.value.clear()
  resetCard()
  begin()
  await nextTick()
  input.value?.focus()
  started = Date.now()
}
function hint() {
  if (solved.value || revealed.value >= card.value.word.length) return
  revealed.value = Math.max(typed.value, revealed.value) + 1
  penalty.value += settings.hintCost
  review.value.add(card.value.word)
  message.value = '已显示一个字母，请继续拼写'
  input.value.focus()
}
function read(event) {
  if (event.isComposing) return
  const value = event.target.value.toLowerCase()
  event.target.value = ''
  if (state.value !== 'playing' || solved.value || /paste|drop/i.test(event.inputType)) return
  for (const c of value) {
    const correct = card.value.word[typed.value] === c
    playKey('game', correct)
    if (!correct) {
      errors++
      penalty.value += 2
      message.value = '再试一次，或查看下一个字母'
      return
    }
    hits++
    typed.value++
    message.value = '继续拼写'
    if (typed.value < card.value.word.length) continue
    const points = Math.max(5, 25 - penalty.value)
    score.value += points
    pearls.value++
    if (penalty.value) review.value.add(card.value.word)
    playFx('pop')
    message.value = '珍珠入袋！ +' + points
    const durationSec = Math.max(1, Math.round((Date.now() - started) / 1000))
    timer = setTimeout(() => {
      if (pearls.value === total.value) {
        accuracy.value = Math.round(100 * hits / (hits + errors))
        const cpm = Math.round(60 * hits / durationSec)
        finish('en', { durationSec, accuracy: accuracy.value, errors, cpm, wpm: Math.round(cpm / 5) })
      } else {
        index.value++
        if (index.value%settings.total===0) playFx('win')
        resetCard()
      }
    }, 850)
    return
  }
}
onBeforeUnmount(() => { disposed = true; clearTimeout(timer) })
const assignment=useGameAssignment((g,row)=>{ material.value=row; layers.value=g.rounds; start() },score)
</script>

<template>
  <GameShell :level="level" win @setup="state='ready'" game="reef" title="深海寻珠" :score="score" :state="state" @restart="start"
    :extra="state === 'ready' ? '' : '珍珠 ' + pearls + ' / ' + total">
    <template #setup>
      <h2>看中文，拼英文</h2>
      <n-radio-group v-model:value="layers" :disabled="loading" size="small">
        <n-radio-button :value="1">快速潜水</n-radio-button>
        <n-radio-button :value="3">三层探险</n-radio-button>
        <n-radio-button :value="5">五层远征</n-radio-button>
      </n-radio-group>
      <p v-if="layers>1">每层 {{settings.total}} 颗珍珠，按单词长度从短到长挑战，共 {{total}} 颗。</p>
      <p v-else>驾驶小潜艇，每拼对一个单词就能捡到一颗珍珠。收集 {{ total }} 颗，抵达海底宝藏。</p>
      <p>每词 25 分，提示一次扣 {{ settings.hintCost }} 分，输错一次扣 2 分，最低得 5 分。不限时，可以慢慢想。</p>
      <MaterialPicker v-model="material" lang="en" game="reef" :disabled="loading"/>
        <small v-if="bankError" role="alert">{{bankError}}</small>
        <n-button type="primary" size="large" :loading="loading" @click="start">开始潜水</n-button>
    </template>
    <div class="reef world-stage" @click="input?.focus()">
      <div aria-hidden="true" class="bubbles">
        <i v-for="i in 16" :key="i" :style="{left:i*37%100+'%', animationDelay: -i*.7+'s'}" />
      </div>
      <div class="pearls" aria-hidden="true"><i v-for="n in settings.total" :key="n" :class="{lit: n <= layerPearls}" /></div>
      <div class="clue">
        <div>第 {{ index + 1 }} 词 · {{ card.word.length }} 个字母</div>
        <h2>{{ card.meaning }}</h2>
        <div class="letters" lang="en">
          <b v-for="(letter,i) in card.word" :key="i" :class="{done:i < typed, active:i === typed}">{{ i < Math.max(typed,revealed) ? letter : '' }}</b>
        </div>
        <div class="message" aria-live="polite">{{ message }}</div>
        <div class="controls">
          <input ref="input" aria-label="拼写英文单词" :disabled="state !== 'playing'" placeholder="在这里输入英文"
            autocomplete="off" autocapitalize="off" spellcheck="false" autocorrect="off"
            @paste.prevent @drop.prevent @input="read" @compositionend="read" />
          <button :disabled="solved || revealed === card.word.length" @mousedown.prevent @click="hint">提示{{ settings.hintCost ? ' −' + settings.hintCost : '免费' }}</button>
        </div>
      </div>
      <img class="sub" src="/art/icons/reef.webp" alt="" :style="{ left: 5 + pearls / total * 90 + '%', translate: -pearls / total * 100 + '%' }">
    </div>
    <template #over>
      <b>集齐 {{ total }} 颗珍珠 · 准确率 {{ accuracy }}%</b>
      <div v-if="review.size" class="review">
        <p>再记一记</p>
        <div v-for="w in review" :key="w"><b>{{ w }}</b>　{{ deck.find(c => c.word === w).meaning }}</div>
      </div>
      <p v-else>全部独立拼对，满分通关！</p>
      <small>{{ status }}</small>
    </template>
  </GameShell>
</template>

<style scoped>
.reef { position:relative; overflow:hidden; border-radius:22px; background:url('/art/lagoon.webp') center / cover #02588d; min-height:clamp(460px,66vh,650px); display:grid; grid-template-columns:minmax(0,1fr); align-content:center; justify-items:center; padding:24px 10px 100px; color:white; text-align:center; }
.pearls { display:flex; flex-wrap:wrap; justify-content:center; max-width:100%; box-sizing:border-box; gap:clamp(4px,2vw,10px); padding:10px 18px; background:#00346094; border-radius:40px; margin-bottom:14px; }
i { display:block; width:18px; height:18px; border-radius:50%; border:1px solid #b7faffaf; box-shadow:inset 3px 4px 5px #ffffff55; }
.lit { background:radial-gradient(circle at 35% 30%,white,#fef9c2 36%,#ffc49e); box-shadow:0 0 14px #ffde9c; animation:catch .5s; }
.clue { overflow-wrap:anywhere; position:relative; background:linear-gradient(170deg,#03395dde,#071c48ed); border:1px solid #9defef91; box-shadow:0 16px 60px #04145645; border-radius:22px; padding:24px clamp(10px,3vw,42px); width:min(100%,510px); box-sizing:border-box; }
.clue h2 { margin:10px 0 18px; font-size:clamp(22px,3vw,32px); line-height:1.3; }
.letters,.controls { display:flex; justify-content:center; gap:clamp(3px,.6vw,8px); }
.letters b { min-width:0; width:36px; height:48px; border-radius:8px; background:#dffaff25; font:bold clamp(17px,4vw,26px)/48px monospace; border-bottom:3px solid #9ce8ff60; }
.letters .active { border-color:#ffde81; }
.letters .done { background:#8debd4; color:#064261; }
.message { margin:16px 0; color:#ffdf97; }
.controls input,.controls button { border:0; border-radius:10px; padding:10px; font:inherit; }
input { min-width:0; width:58%; color:#062749; background:white; text-align:center; font-size:16px; }
.controls button { background:#ffe19b; font-weight:bold; cursor:pointer; color:#64421a; }
.controls button:disabled { opacity:.55; cursor:default; }
.sub { width:clamp(68px,12%,125px); position:absolute; bottom:2%; transition:left .8s, translate .8s; animation:bob 2s infinite alternate ease-in-out; }
.bubbles i { position:absolute; bottom:-25px; animation:rise 8s infinite linear; pointer-events:none; }
.review { max-height:160px; overflow:auto; margin:6px auto; }
.review p { margin:0; opacity:.7; }
@keyframes bob { to { transform:translateY(-12px) rotate(4deg); } }
@keyframes rise { to { transform:translate(20px,-700px); opacity:0; } }
@keyframes catch { 50% { transform:scale(1.5); } }
@media(prefers-reduced-motion:reduce) { .sub,.bubbles i,.lit { animation:none; transition:none; } }
</style>
