<script setup>
import { textLanguage } from '../lib/textLanguage'
import { serverClock } from '../lib/taskTime'
import { speedOf, speedUnit } from '../lib/ranking'
import { compareGrade, preferRecord } from '../lib/taskGrade'
// 任务实时大屏：全班学生卡片实时显示打字数据，名次随速度自动重排（FLIP 动画）
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NButton, NSpin, NEmpty } from 'naive-ui'
import { supabase } from '../lib/supabase'
import { avatarUrl } from '../lib/avatar'
import { fetchAllRows } from '../lib/pagination'

const route = useRoute()
const router = useRouter()
const taskId = route.params.id

const loading = ref(true)
const task = ref(null)
const textLen = ref(0)
const expired = computed(() => task.value && (task.value.status !== 'open' || now.value >= Date.parse(task.value.deadline)))
const lang = computed(() => task.value?.texts && textLanguage(task.value.texts))
const now = ref(Date.now())
// sid -> { name, avatar, cpm, wpm, accuracy, errors, chars, done, lastTs, started }
const students = ref({})

let poll = null
let polling = false
let disposed = false
let clock = null

onMounted(async () => {
  try {
    const [{ data:t }, time] = await Promise.all([
      supabase.from('tasks').select('*, texts(title, content, lang)').eq('id', taskId).single(),
      serverClock().catch(() => Date.now),
    ])
    now.value = time()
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
    // 已有提交（中途打开大屏也能看到完成者成绩）
    const recs = await fetchAllRows(() => supabase.from('task_records').select('student_id, game_score, cpm, wpm, accuracy, errors, completed, score, submitted_at').eq('task_id', taskId).order('submitted_at').order('id'))
    for (const r of recs || []) {
      const s = students.value[r.student_id]
      if (!s) continue
      showResult(s, r)
    }

    await refreshProgress()
    if (!disposed) poll = setInterval(() => { refreshProgress().catch(() => {}) }, 2000)
    if (!disposed) clock = setInterval(() => { now.value = time() }, 1500)
  } finally { loading.value = false }
})

function showResult(s, r) {
  if (preferRecord(r, s.record, task.value.score_rule)) s.record = r
  const chosen = s.record
  Object.assign(s, { cpm: Number(chosen.cpm), wpm: Number(chosen.wpm),
    accuracy: Number(chosen.accuracy), errors: chosen.errors, score: chosen.score, game_score:chosen.game_score,
    incomplete: chosen.completed === false, done: chosen.completed !== false,
    started: true, typing: false, paused: false })
}
async function refreshProgress() {
  if (polling || disposed) return
  polling = true
  try {
    const { data, error } = await supabase.from('task_live_progress').select('student_id, payload, updated_at').eq('task_id', taskId)
    if (error || disposed) return
    for (const row of data || []) {
      const s = students.value[row.student_id]
      const p = row.payload
      if (!s || !p || s.lastTs === Date.parse(row.updated_at)) continue
      if (s.record && Date.parse(row.updated_at) < Date.parse(s.record.submitted_at)) continue
      if (p.abandoned && task.value.game_config) {
        if (s.record) showResult(s, s.record)
        else Object.assign(s,{typing:false,started:false,game_score:null})
        s.lastTs=Date.parse(row.updated_at)
        continue
      }
      if (p.incomplete || p.done) {
        showResult(s, { ...p, completed: !p.incomplete, submitted_at: row.updated_at })
        s.lastTs = Date.parse(row.updated_at)
        continue
      }
      Object.assign(s, {
        cpm: Number(p.cpm), wpm: Number(p.wpm), accuracy: p.accuracy,
        game_score:p.game_score, errors: p.errors, chars: p.chars, incomplete: false, score: null,
        lastTs: new Date(row.updated_at).getTime(), started: true, typing: !p.done, paused: !!p.paused && !p.done,
      })
    }
  } finally { polling = false }
}
onBeforeUnmount(() => {
  disposed = true
  clearInterval(poll)
  clearInterval(clock)
})

const sorted = computed(() => {
  const arr = Object.entries(students.value).map(([sid, s]) => ({
    sid, ...s,
    incomplete: s.incomplete || (expired.value && s.typing && !s.done),
    ...(expired.value && s.typing && s.record ? { ...s.record, typing: false, incomplete: s.record.completed === false } : {}),
    idle: !task.value?.game_config && s.typing && !s.paused && s.lastTs && now.value - s.lastTs > 8000,
    pct: task.value?.game_config?Math.min(100,100*(s.game_score||0)/task.value.game_config.minScore):textLen.value ? Math.min(100, Math.round((s.chars || 0) / textLen.value * 100)) : 0,
  }))
  // 练习中按实时速度，结束后按计分成绩。未开始和未完成不授予名次。
  if(task.value?.game_config)return arr.sort((a,b)=>Number(b.done)-Number(a.done)||Number(b.started)-Number(a.started)||(b.game_score||0)-(a.game_score||0))
  arr.sort((a,b) => Number(!!a.incomplete) - Number(!!b.incomplete) || b.started - a.started
    || (expired.value ? compareGrade(a,b) : speedOf(b,lang.value) - speedOf(a,lang.value) || b.accuracy - a.accuracy))
  return arr
})
const startedCount = computed(() => sorted.value.filter(s => s.started).length)
const doneCount = computed(() => sorted.value.filter(s => s.done).length)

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
          <p v-if="task?.game_config" class="sub">{{task.game_config.title}} · 按游戏积分排序　已参与 {{startedCount}} / {{sorted.length}} 人 · 已达标 {{doneCount}} 人</p>
          <p v-else class="sub">{{ task?.texts?.title }} ｜ {{ Math.round((task?.duration_sec || 0) / 60) }} 分钟 ｜
            已参与 {{ startedCount }}/{{ sorted.length }} 人 · 已完成 {{ doneCount }} 人 · {{ expired ? '按任务成绩排名，未评分按速度' : '按实时速度排名' }}</p>
        </div>
        <div class="lb-actions">
          <n-button size="small" @click="fullscreen">⛶ 全屏</n-button>
          <n-button size="small" @click="router.push('/admin')">返回</n-button>
        </div>
      </div>

      <n-empty v-if="!loading && !sorted.length" description="该任务还没有指派学生" style="margin-top: 80px" />

      <TransitionGroup name="rank" tag="div" class="card-grid">
        <div v-for="(s, i) in sorted" :key="s.sid" class="stu-card"
          :class="{ top3: i < 3 && s.started && !s.incomplete, waiting: !s.started, done: s.done && !s.typing, idle: s.idle }">
          <div class="c-rank">{{ s.started && !s.incomplete ? medal(i) : '—' }}</div>
          <img class="c-avatar" :src="avatarUrl(s.avatar, s.name)" :alt="s.name" />
          <div class="c-name">{{ s.name }}</div>
          <div v-if="task?.game_config" class="c-cpm"><b>{{ s.game_score??'—' }}</b><small>分</small></div>
          <div v-else class="c-cpm"><b>{{ speedOf(s,lang) || 0 }}</b><small>{{ speedUnit(lang) }}</small></div>
          <div class="c-status">
            <span v-if="s.incomplete" class="st orange">{{task?.game_config?'未达标':'未完成'}}</span>
            <span v-else-if="!s.started" class="st gray">未开始</span>
            <span v-else-if="s.done && !s.typing" class="st green">✅ {{ task?.game_config?'已达标':s.score == null ? '已完成' : s.score + ' 分' }}</span>
            <span v-else-if="s.paused" class="st orange">⏸ 已暂停</span>
            <span v-else-if="s.idle" class="st orange">暂未输入</span>
            <span v-else class="st blue typing-dot">{{task?.game_config?'挑战中':'⌨️ 输入中'}}</span>
          </div>
          <div v-if="task?.game_config && s.typing" class="c-acc">—</div><div v-else class="c-acc">{{ s.accuracy || 0 }}<small>%</small></div>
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
.lb-header { display: flex; flex-wrap: wrap; gap: 12px; overflow-wrap: anywhere; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
.lb-header h1 { margin: 0; font-size: 26px; }
.live-board:fullscreen .lb-header h1 { font-size: 36px; }
.sub { margin: 6px 0 0; opacity: .65; font-size: 14px; }
.lb-actions { display: flex; gap: 8px; }
.card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%,295px), 1fr)); gap: 12px; }
.live-board:fullscreen .card-grid { grid-template-columns: repeat(auto-fill, minmax(min(100%,325px), 1fr)); gap: 16px; }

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
.c-cpm b { font-size: 22px; color: #fde047; }
.live-board:fullscreen .c-cpm b { font-size: 28px; }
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
@media (max-width: 640px) {
  .live-board, .live-board:fullscreen { padding: 12px; }
  .lb-header h1 { font-size: 19px; }
  .card-grid .stu-card { padding-inline: 6px; column-gap: 5px; }
}
</style>
