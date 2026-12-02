<script setup>
// 任务实时大屏：全班学生卡片实时显示打字数据，名次随速度自动重排（FLIP 动画）
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NButton, NSpin, NEmpty } from 'naive-ui'
import { supabase } from '../lib/supabase'
import { avatarUrl } from '../lib/avatar'
import { fetchAllRows } from '../lib/pagination'
import { acceptProgress, liveStudent, selectTaskRecord } from '../lib/taskLive'
import { APP_RELEASE, TASK_LIVE_PROTOCOL } from '../lib/version'

const route = useRoute()
const router = useRouter()
const taskId = route.params.id

const loading = ref(true)
const task = ref(null)
const textLen = ref(0)
const now = ref(Date.now())
// sid -> { name, avatar, cpm, wpm, accuracy, errors, chars, done, lastTs, started }
const students = ref({})

let channel = null
let clock = null
let recordPoll = null
let refreshing = false

onMounted(async () => {
  try {
    const { data: t } = await supabase.from('tasks').select('*, texts(title, content)').eq('id', taskId).single()
    task.value = t
    textLen.value = t?.texts?.content?.length || 0

    // 名单：被指派的学生
    const { data: ts } = await supabase.from('task_students').select('student_id').eq('task_id', taskId)
    const ids = (ts || []).map(x => x.student_id)
    if (ids.length) {
      const { data: us } = await supabase.from('users').select('id, name, avatar').in('id', ids)
      for (const u of us || []) {
        students.value[u.id] = { name: u.name, avatar: u.avatar, cpm: 0, wpm: 0, accuracy: 0, errors: 0, chars: 0, done: false, lastTs: 0, started: false }
      }
    }
    await refreshRecords()

    channel = supabase.channel(`task-live-${taskId}`)
    channel.on('broadcast', { event: 'progress' }, ({ payload: p }) => {
      const s = p && Object.prototype.hasOwnProperty.call(students.value, p.sid) ? students.value[p.sid] : null
      if (s && p.protocol !== TASK_LIVE_PROTOCOL) { s.needsRefresh = true; return }
      // 只接收任务名单中的学生，名字和头像以数据库为准。
      if (!acceptProgress(s, p)) return
      s.savedAttempt = false
      if (p.state === 'saved') refreshRecords()
    })
    channel.subscribe()
    recordPoll = setInterval(refreshRecords, 10000)
    clock = setInterval(() => { now.value = Date.now() }, 1500)
  } finally { loading.value = false }
})

async function refreshRecords() {
  if (refreshing) return
  refreshing = true
  try {
    const recs = await fetchAllRows(() => supabase.from('task_records')
      .select('id, student_id, cpm, wpm, accuracy, errors, submitted_at').eq('task_id', taskId)
      .order('submitted_at').order('id'))
    for (const s of Object.values(students.value)) { s.record = null; s.savedAttempt = false }
    for (const r of recs) {
      const s = students.value[r.student_id]
      if (!s) continue
      s.record = selectTaskRecord(s.record, r, task.value?.score_rule)
      if (r.id === s.attemptId) s.savedAttempt = true
    }
  } catch { /* 读取失败保留上一轮已确认的成绩，下一轮重试 */ }
  finally { refreshing = false }
}

onBeforeUnmount(() => {
  if (channel) supabase.removeChannel(channel)
  clearInterval(clock)
  clearInterval(recordPoll)
})

const sorted = computed(() => {
  void now.value
  const arr = Object.entries(students.value).map(([sid, s]) => ({
    sid, ...liveStudent(s, now.value, task.value?.duration_sec),
    pct: textLen.value ? Math.min(100, Math.round((s.chars || 0) / textLen.value * 100)) : 0,
  }))
  // 已开始的按速度降序；未开始的排最后
  arr.sort((a, b) => (b.started - a.started) || (b.cpm - a.cpm) || (b.accuracy - a.accuracy))
  return arr
})
const startedCount = computed(() => sorted.value.filter(s => s.started).length)
const doneCount = computed(() => sorted.value.filter(s => s.done).length)
const outdatedCount = computed(() => sorted.value.filter(s => s.needsRefresh).length)

const boardEl = ref(null)
function fullscreen() {
  if (document.fullscreenElement) document.exitFullscreen()
  else boardEl.value?.requestFullscreen()
}
const medal = i => ['🥇', '🥈', '🥉'][i] || (i + 1)
</script>

<template>
  <n-spin :show="loading">
    <div ref="boardEl" class="live-board">
      <div class="lb-header">
        <div>
          <h1>📺 {{ task?.title || '任务实时大屏' }}</h1>
          <p class="sub">{{ task?.texts?.title }} ｜ {{ Math.round((task?.duration_sec || 0) / 60) }} 分钟 ｜
            已参与 {{ startedCount }}/{{ sorted.length }} 人 · 已完成 {{ doneCount }} 人 · 版本 {{ APP_RELEASE }}</p>
          <p v-if="outdatedCount" style="color: #fbbf24">{{ outdatedCount }} 名学生仍在使用旧版本，请刷新学生页面；旧版实时数据不参与排名。</p>
        </div>
        <div class="lb-actions">
          <n-button size="small" @click="fullscreen">⛶ 全屏</n-button>
          <n-button size="small" @click="router.push('/admin')">返回</n-button>
        </div>
      </div>

      <n-empty v-if="!loading && !sorted.length" description="该任务还没有指派学生" style="margin-top: 80px" />

      <TransitionGroup name="rank" tag="div" class="card-grid">
        <div v-for="(s, i) in sorted" :key="s.sid" class="stu-card"
          :class="{ top3: i < 3 && s.started, waiting: !s.started, done: s.done && !s.typing, idle: s.idle }">
          <div class="c-rank">{{ s.started ? medal(i) : '—' }}</div>
          <img class="c-avatar" :src="avatarUrl(s.avatar, s.name)" :alt="s.name" />
          <div class="c-name">{{ s.name }}</div>
          <div class="c-cpm"><b>{{ s.cpm || 0 }}</b><small>CPM</small></div>
          <div class="c-status">
            <span v-if="s.needsRefresh" class="st orange">⚠ 请刷新学生页面</span>
            <span v-else-if="s.saveFailed" class="st orange">⚠ 提交失败，待重试</span>
            <span v-else-if="s.pending" class="st orange">正在保存…</span>
            <span v-else-if="!s.started && !s.done" class="st gray">未输入</span>
            <span v-else-if="s.done && !s.typing" class="st green">✅ 已完成</span>
            <span v-else-if="s.idle" class="st orange">⏸ 暂停中</span>
            <span v-else class="st blue typing-dot">⌨️ 输入中</span>
          </div>
          <div class="c-acc">{{ s.accuracy || 0 }}<small>%</small></div>
          <div class="bar"><div class="fill" :style="{ width: (s.done ? 100 : s.pct) + '%' }"></div></div>
        </div>
      </TransitionGroup>
    </div>
  </n-spin>
</template>

<style scoped>
.live-board { min-height: calc(100vh - 100px); border-radius: 14px; padding: 22px 26px;
  background: linear-gradient(160deg, #0f172a 0%, #1e1b4b 100%); color: #f1f5f9; }
.live-board:fullscreen { border-radius: 0; padding: 36px 48px; overflow-y: auto; }
.lb-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
.lb-header h1 { margin: 0; font-size: 26px; }
.live-board:fullscreen .lb-header h1 { font-size: 36px; }
.sub { margin: 6px 0 0; opacity: .65; font-size: 14px; }
.lb-actions { display: flex; gap: 8px; }
.card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
.live-board:fullscreen .card-grid { grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }

/* 卡片用 grid 布局：rank | avatar | name+status | cpm+acc */
.stu-card {
  display: grid;
  grid-template-columns: 34px 46px 1fr auto;
  grid-template-rows: auto auto 5px;
  column-gap: 10px;
  row-gap: 1px;
  padding: 12px 14px 0;
  border-radius: 14px;
  background: rgba(255,255,255,.07);
  border: 1px solid rgba(255,255,255,.1);
  overflow: hidden;
  transition: background .3s;
}
.stu-card.top3 { background: linear-gradient(135deg, rgba(250,204,21,.16), rgba(255,255,255,.06)); border-color: rgba(250,204,21,.45); }
.stu-card.waiting { opacity: .45; }
.stu-card.done { border-color: rgba(52,211,153,.5); }
.stu-card.idle { border-color: rgba(251,146,60,.5); }

.c-rank { grid-column: 1; grid-row: 1/3; align-self: center; font-size: 20px; font-weight: 900; text-align: center; }
.c-avatar { grid-column: 2; grid-row: 1/3; align-self: center; width: 42px; height: 42px; border-radius: 50%; background: #fff2; }
.c-name { grid-column: 3; grid-row: 1; font-weight: 700; font-size: 15px; line-height: 1.35;
  word-break: break-all; align-self: end; }
.c-cpm { grid-column: 4; grid-row: 1; text-align: right; align-self: end; font-variant-numeric: tabular-nums; }
.c-cpm b { font-size: 26px; color: #fde047; }
.live-board:fullscreen .c-cpm b { font-size: 34px; }
.c-cpm small { opacity: .55; margin-left: 2px; font-size: 11px; }
.c-status { grid-column: 3; grid-row: 2; font-size: 11px; padding-bottom: 10px; align-self: start; }
.c-acc { grid-column: 4; grid-row: 2; font-size: 14px; font-variant-numeric: tabular-nums;
  color: #6ee7b7; text-align: right; padding-bottom: 10px; align-self: start; }
.c-acc small { opacity: .55; margin-left: 1px; font-size: 10px; }

.st.gray { color: #94a3b8; } .st.green { color: #34d399; } .st.orange { color: #fb923c; } .st.blue { color: #38bdf8; }
.typing-dot { animation: pulse 1.2s infinite; }
@keyframes pulse { 50% { opacity: .45; } }
.bar { grid-column: 1/5; grid-row: 3; height: 5px; background: rgba(255,255,255,.08); margin: 0 -14px; }
.fill { height: 100%; background: linear-gradient(90deg, #38bdf8, #a78bfa); transition: width .8s; }
/* 名次变化的 FLIP 重排动画 */
.rank-move { transition: transform .6s cubic-bezier(.22,1,.36,1); }
.rank-enter-active { transition: all .4s; }
.rank-enter-from { opacity: 0; transform: scale(.85); }
</style>
