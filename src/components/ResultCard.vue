<script setup>
import { targetLabel } from '../lib/ranking'
import AchievementBadge from './AchievementBadge.vue'
// 成绩展示卡片 + 成就解锁提示
import { computed } from 'vue'
import { NCard, NButton, NTag, NSpace } from 'naive-ui'

const props = defineProps({
  record: Object,
  result: { type: Object, required: true },
  unlocked: { type: Array, default: () => [] },
  compare: { type: Object, default: null },  // 上次成绩对比
  saved: { type: Boolean, default: false },
  saveStatus: { type: String, default: '' }, // saving | saved | error
  saveError: { type: String, default: '' },
  retryAllowed: { type: Boolean, default: true },
})
defineEmits(['retry', 'close', 'resubmit'])

const metrics = computed(() => props.record ?? props.result)
const items = computed(() => [
  { label: '速度 CPM', val: metrics.value.cpm, diff: props.compare ? Number((metrics.value.cpm - props.compare.cpm).toFixed(2)) : null },
  { label: '速度 WPM', val: metrics.value.wpm, diff: props.compare?.wpm != null ? Number((metrics.value.wpm - props.compare.wpm).toFixed(2)) : null },
  { label: '准确率', val: metrics.value.accuracy + '%', diff: props.compare ? Number((metrics.value.accuracy - props.compare.accuracy).toFixed(2)) : null },
  { label: '错误次数', val: props.result.errors },
  { label: '实际用时', val: props.result.activeSec + 's' },
  { label: '计时时长', val: props.result.durationSec + 's' },
])
</script>

<template>
  <n-card class="result-card" :bordered="false">
    <img class="result-art" :src="record?.completed === false ? '/brand/notes.webp' : '/brand/champion.webp'" alt="">
    <div v-if="record?.completed === false" class="title">本次未完成，不计分</div>
    <div v-else class="title">本次成绩 {{ record?.score != null ? Number(record.score) + ' 分' : '' }}</div>
    <p v-if="record?.completed === false">未练满规定时长，以下数据仅供参考。</p>
    <p v-else-if="record?.score != null">满分速度 {{ targetLabel(record.target_cpm,record.lang) }} · 速度达标比例 × 准确率 × 100</p>
    <div class="grid">
      <div v-for="it in items" :key="it.label" class="cell">
        <div class="v">{{ it.val }}
          <span v-if="it.diff !== null && it.diff !== undefined && it.diff !== 0" class="diff" :class="it.diff > 0 ? 'up' : 'down'">
            {{ it.diff > 0 ? '▲' : '▼' }}{{ Math.abs(it.diff) }}
          </span>
        </div>
        <div class="l">{{ it.label }}</div>
      </div>
    </div>
    <div v-if="unlocked.length" class="achievements">
      <n-tag v-for="a in unlocked" :key="a.id" type="warning" round size="large"><AchievementBadge :badge="a" :size="29"/> 解锁成就：{{ a.title }}</n-tag>
    </div>
    <div v-if="saveStatus === 'saving'" class="guest-tip">正在保存成绩，请稍候…</div>
    <div v-else-if="saveStatus === 'error'" class="guest-tip" role="alert">
      成绩尚未保存：{{ saveError }}
      <n-button type="warning" size="small" @click="$emit('resubmit')">重试提交</n-button>
    </div>
    <div v-else-if="saveStatus === 'saved'" class="guest-tip">{{ record?.completed === false ? '未完成记录已保存' : '✅ 成绩已保存' }}</div>
    <div v-else-if="saveStatus === 'assisted'" class="guest-tip">本次使用了粘贴或拖入，仅显示本地结果，不保存或参与排名。</div>
    <div v-else-if="saveStatus === 'failed'" class="guest-tip" role="alert">未能保存练习成绩，请检查网络和登录状态。</div>
    <div v-else-if="!saved" class="guest-tip">💡 访客模式成绩不会保存，使用学号登录即可记录成绩、解锁成就！</div>
    <n-space justify="center" style="margin-top: 16px">
      <slot />
      <n-button v-if="retryAllowed" type="primary" size="large" :disabled="['saving','error'].includes(saveStatus)" @click="$emit('retry')">再来一次</n-button>
      <n-button size="large" :disabled="saveStatus === 'saving'" @click="$emit('close')">返回</n-button>
    </n-space>
  </n-card>
</template>

<style scoped>
.result-card { text-align:center; max-width:940px; margin:auto; }
.result-art { width:clamp(72px,12vh,120px); }
.title { font-size: 22px; font-weight: 700; margin-bottom: 18px; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
.cell { padding: 14px 8px; border-radius: 12px; background:color-mix(in srgb,var(--kp-primary) 6%,transparent); }
.cell .v { font-size: 26px; font-weight: 700; font-variant-numeric: tabular-nums; }
.cell .l { font-size: 12px; opacity: .6; margin-top: 4px; }
.diff { font-size: 13px; margin-left: 4px; }
.diff.up { color: #10b981; }
.diff.down { color: #ef4444; }
.achievements { margin-top: 16px; display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
.guest-tip { margin-top: 14px; font-size: 13px; opacity: .75; }
@media (max-width: 620px) {
  .grid { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; }
  .cell .v { font-size: 19px; overflow-wrap: anywhere; }
}
</style>
