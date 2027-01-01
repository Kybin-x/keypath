<script setup>
// 游戏通用外壳：标题栏、分数、静音、开始/结束遮罩
import { ref } from 'vue'
import { NCard, NButton, NSpace } from 'naive-ui'
import { useRouter } from 'vue-router'
import { getMuted, setMuted } from '../../lib/sound'

defineProps({
  title: String,
  game: String,
  score: { type: Number, default: 0 },
  state: { type: String, default: 'ready' }, // ready | playing | over
  extra: { type: String, default: '' },
})
defineEmits(['restart'])
const router = useRouter()
const muted = ref(getMuted())
function toggleMute() {
  muted.value = !muted.value
  setMuted(muted.value)
}
</script>

<template>
  <div class="shell">
    <n-space justify="space-between" align="center" style="margin-bottom: 12px">
      <h2><img class="mascot" :src="`/art/icons/${game}.webp`" alt="">{{ title }}</h2>
      <n-space align="center">
        <span v-if="extra" class="extra">{{ extra }}</span>
        <span class="score">得分 {{ score }}</span>
        <n-button size="small" circle :title="muted ? '开启音效' : '静音'" @click="toggleMute">{{ muted ? '🔇' : '🔊' }}</n-button>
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
      <div style="position: relative">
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
