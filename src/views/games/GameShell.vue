<script setup>
// 游戏通用外壳：标题栏、分数、静音、开始/结束遮罩
import FocusButton from './FocusButton.vue'
import ArenaHero from './ArenaHero.vue'
import {fighters,classicWorld} from '../../lib/arcade'
import { computed, ref } from 'vue'
import { NCard, NButton, NSpace } from 'naive-ui'
import { useRouter } from 'vue-router'
import { getMuted, setMuted } from '../../lib/sound'

const props = defineProps({
  level: {type:Number,default:1},
  title: String,
  game: String,
  score: { type: Number, default: 0 },
  state: { type: String, default: 'ready' }, // ready | playing | over
  extra: { type: String, default: '' },
})
defineEmits(['restart'])
const router = useRouter()
const world = computed(()=>classicWorld(props.game,props.level))
const companion = computed(()=>(props.level-1)%fighters.length)
const muted = ref(getMuted())
function toggleMute() {
  muted.value = !muted.value
  setMuted(muted.value)
}
</script>

<template>
  <div class="shell">
    <n-space justify="space-between" align="center" style="margin-bottom: 12px">
      <h2 v-if="state==='ready'"><img class="mascot" :src="`/art/icons/${game}.webp`" alt="">{{ title }}</h2>
      <div v-else class="pilot">
        <ArenaHero class="mascot" :hero="companion" :rank="level"/>
        <div>
          <strong>{{ title.split(' ')[0] }} · {{ world.name }}</strong>
          <div role="status">{{ fighters[companion].name }} · 第 {{ level }} 关
            <b v-if="level>1" :key="level" class="level-up">升级！</b>
          </div>
        </div>
      </div>
      <n-space align="center">
        <span v-if="extra" class="extra">{{ extra }}</span>
        <span class="score" :key="score">得分 {{ score }}</span>
        <FocusButton/>
        <n-button size="small" @mousedown.prevent circle :title="muted ? '开启音效' : '静音'" @click="toggleMute">{{ muted ? '🔇' : '🔊' }}</n-button>
        <n-button size="small" @click="router.push('/games')">退出</n-button>
      </n-space>
    </n-space>

    <n-card v-if="state === 'ready'" class="setup" content-style="padding:0">
      <div class="intro">
        <img class="cover" :src="`/art/${game}.webp`" alt="" />
        <div class="settings"><slot name="setup" /></div>
      </div>
    </n-card>

    <template v-else>
      <div class="runtime" :style="{'--hue':(world.hue||0)+'deg','--scenery':'url(/art/'+world.art+'.webp)'}">
        <slot />
        <div v-if="state === 'over'" class="overlay">
          <div class="over-card">
            <img width="84" :src="`/art/icons/${game}.webp`" alt="">
            <div class="over-title">游戏结束</div>
            <div class="over-score">{{ score }} 分</div>
            <slot name="over" />
            <n-space justify="center" style="margin-top: 14px">
              <n-button type="primary" @click="$emit('restart')">再来一局</n-button>
              <n-button @click="router.push('/games')">返回游戏中心</n-button>
            </n-space>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.pilot {display:flex;gap:10px;align-items:center;line-height:1.42}
.pilot strong {font-size:18px}
.pilot [role=status] {font-size:13px;color:var(--kp-muted)}
.level-up {display:inline-block;border-radius:8px;color:#7d4308;background:#ffe998;padding:1px 7px;animation:notify 1.8s forwards}
@keyframes notify {0%,80% {opacity:1}100% {opacity:0}}
.runtime {position:relative}
.shell .runtime :deep(.world-stage) {position:relative;isolation:isolate;overflow:hidden;background:#192557}
.runtime :deep(.world-stage)::before,.runtime :deep(.world-stage)::after {content:'';position:absolute;pointer-events:none;inset:-4%;z-index:-2}
.runtime :deep(.world-stage)::before {filter:hue-rotate(var(--hue));background:linear-gradient(var(--tint,#12113f11),var(--tint,#12113f11)),var(--scenery) center / cover}
.runtime :deep(.world-stage)::after {z-index:-1;background:radial-gradient(circle,#ffffefae 1.2px,transparent 2.4px) 0 0 / 113px 143px,radial-gradient(circle,#acffffa8 1px,transparent 2px) 0 0 / 163px 117px}
.runtime :deep(.sky),.runtime :deep(.garden),.runtime :deep(.bomb-area) {--tint:#080d34a8}
.runtime :deep(.quest),.runtime :deep(.tracks) {border-radius:16px;padding:18px;box-sizing:border-box}
.runtime :deep(.track) {border-radius:14px;background:#fffe;color:#172245;padding:6px}
.runtime :deep(.track:last-child) {margin-bottom:0}
.runtime :deep(.game-input) {box-sizing:border-box}
@media(prefers-reduced-motion:no-preference) {
  .runtime :deep(.world-stage)::before {animation:breeze 14s ease-in-out infinite alternate}
  .runtime :deep(.world-stage)::after {animation:specks 12s linear infinite}
  .score {display:inline-block;animation:point .28s ease-out}
  .over-card {animation:point .33s ease-out}
}
@keyframes breeze {from {translate:-3% -1%}to {translate:3% 1%}}
@keyframes specks {to {background-position:113px -143px,-163px -117px}}
@keyframes point {from {scale:.86;opacity:.4}75% {scale:1.04}}
@media(max-width:560px) {
  .runtime :deep(.tracks) {padding:6px}
  .runtime :deep(.pname) {width:65px}
  .runtime :deep(.pcpm) {width:56px}
}

.shell { margin-inline: auto; max-width: 1160px; }
.setup { text-align: center; max-width: 960px; margin: 4vh auto 0; overflow:hidden; border-radius:20px; }
.intro { display:grid; grid-template-columns:45% minmax(0,1fr); }
.cover { width:100%; height:100%; min-height:320px; object-fit:cover; }
.settings { padding:clamp(18px,3vw,40px); align-self:center; }
.shell h2 { font-size:21px; display:flex; justify-content:center; align-items:center; gap:10px; margin:0; }
.mascot { width:48px; height:48px; }
@media(max-width:1020px) {
  .intro { grid-template-columns:100%; }
  .cover { min-height:0; height:clamp(145px,30vh,260px); }
  .setup { max-width:580px; margin-top:12px; }
  .settings { padding:18px 10px; }
}
.setup :deep(p) { opacity: .78; line-height: 1.9; }
.setup :deep(.n-radio-group) { justify-content: center; }
.setup :deep(.n-select) { max-width: min(100%, calc(100vw - 124px)); }
.shell .overlay { padding: 10px; overflow: auto; }
.shell .over-card { margin: auto; max-width: 100%; padding: clamp(14px, 3vw, 36px); }

.score { font-size: 18px; font-weight: 800; color: var(--kp-primary); }
.extra { opacity: .75; font-weight: 600; }
.overlay { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  background: rgba(0,0,0,.55); border-radius: 12px; z-index: 5; }
.over-card { background: var(--kp-surface); color: var(--kp-text); border-radius: 16px; padding: 28px 44px; text-align: center; }
.over-title { font-size: 20px; font-weight: 700; }
.over-score { font-size: 42px; font-weight: 800; color: var(--kp-primary); margin: 8px 0; }
</style>
