<script setup>
import { ref, onMounted, computed } from 'vue'
import { NCard, NButton, NSpin } from 'naive-ui'
import { useUserStore } from '../stores/user'
import { supabase, dbAvailable } from '../lib/supabase'
import { serverClock } from '../lib/taskTime'
import { localDay } from '../lib/records'
import KeyArt from '../components/KeyArt.vue'
import { games } from '../data/games'

const user = useUserStore()
const loading = ref(false)
const pendingTasks = ref([])
const stats = ref({ best: 0, count: 0, streak: 0, today: 0 })
const failed = ref(false)
const target = 3

onMounted(async () => {
  if (!user.isStudent) return
  loading.value = true
  try {
    if (!await dbAvailable()) throw new Error()
    const uid = user.user.id
    const clock = await serverClock()
    const now = new Date(clock())
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    const [ts, logs, total, ck, today, recs] = await Promise.all([
      supabase.from('task_students').select('task_id').eq('student_id', uid),
      supabase.from('practice_logs').select('cpm').eq('user_id', uid).eq('kind', 'practice').order('cpm', { ascending: false }).limit(1),
      supabase.from('practice_logs').select('id', { count: 'exact', head: true }).eq('user_id', uid),
      supabase.from('checkins').select('day').eq('user_id', uid).order('day', { ascending: false }).limit(60),
      supabase.from('practice_logs').select('id', { count: 'exact', head: true }).eq('user_id', uid).gte('created_at', start.toISOString()).or('cpm.gt.0,score.gt.0'),
      supabase.from('task_records').select('id', { count: 'exact', head: true }).eq('student_id', uid).eq('completed', true).gte('submitted_at', start.toISOString()),
    ])
    if ([ts, logs, total, ck, today, recs].some(r => r.error)) failed.value = true
    let streak = 0
    const d = new Date(now)
    if (ck.data?.[0]?.day !== localDay(d)) d.setDate(d.getDate() - 1)
    for (const row of ck.data || []) {
      if (row.day !== localDay(d)) break
      streak++
      d.setDate(d.getDate() - 1)
    }
    stats.value = { best: logs.data?.[0]?.cpm || 0, count: total.count || 0, streak, today: (today.count || 0) + (recs.count || 0) }
    const ids = (ts.data || []).map(r => r.task_id)
    if (ids.length) {
      const { data: tasks, error } = await supabase.from('tasks').select('id,title,deadline,duration_sec,target_cpm')
        .in('id', ids).eq('status', 'open').lte('start_at', now.toISOString()).gt('deadline', now.toISOString()).order('deadline')
      if (error) throw error
      if (!tasks.length) return
      const done = await supabase.from('task_records').select('task_id').eq('student_id', uid).eq('completed', true).in('task_id', tasks.map(t => t.id))
      if (done.error) throw done.error
      const finished = new Set(done.data.map(r => r.task_id))
      pendingTasks.value = tasks.filter(t => !finished.has(t.id))
    }
  } catch { failed.value = true }
  finally { loading.value = false }
})

const entries = computed(() => [
  { icon: '⌨️', title: '打字练习', desc: '键位、单词与文稿', path: '/practice', color: '#5752dc' },
  { icon: '🎮', title: '打字游戏', desc: games.length + ' 款游戏，分项挑战', path: '/games', color: '#dd5293' },
  user.isTeacher ? { icon: '🛠️', title: '教学管理', desc: '班级、文稿与任务', path: '/admin', color: '#059669' }
    : { icon: '📋', title: '我的任务', desc: user.isLogin ? '查看安排与成绩' : '登录后查看老师的任务', path: user.isLogin ? '/tasks' : '/login', color: '#059669' },
  { icon: '🏆', title: '排行榜', desc: '成绩排名与进步之星', path: '/leaderboard', color: '#db8e22' },
])
</script>

<template>
  <div class="home">
    <section class="hero">
      <div>
        <h1>{{ user.isLogin ? '你好，' + user.user.name : '欢迎来到键途 KeyPath' }}</h1>
        <p v-if="user.isTeacher">查看班级练习情况，安排今天的打字任务。</p>
        <p v-else-if="user.isStudent">先用一分钟找回键感，再挑战今天的目标。</p>
        <p v-else>从基准键位开始，练习盲打、单词和整篇文稿。</p>
        <div class="actions">
          <n-button v-if="user.isTeacher" type="primary" size="large" @click="$router.push('/admin')">进入教学管理 →</n-button>
          <n-button v-else type="primary" size="large" @click="$router.push('/practice?drill=home')">1 分钟热身 →</n-button>
          <n-button v-if="!user.isLogin" size="large" @click="$router.push('/login')">登录保存成绩</n-button>
          <n-button v-else size="large" @click="$router.push('/profile')">我的数据</n-button>
        </div>
      </div>
      <KeyArt class="art"/>
    </section>
    <n-spin v-if="user.isStudent" :show="loading">
      <n-card v-if="failed">部分学习数据暂时无法加载，请稍后刷新。<router-link to="/tasks">查看我的任务</router-link></n-card>
      <n-card v-else>
        <div class="stats">
          <div>
            <b>{{ stats.today >= target ? '今日目标已达成' : '今日目标' }}　{{ stats.today }} / {{ target }} 次</b>
            <progress :max="target" :value="stats.today" aria-label="今日目标"></progress>
            <small>有效自由练习、游戏和已完成的任务均计入</small>
          </div>
          <div><small>连续打卡</small><b>{{ stats.streak }} 天</b></div>
          <div><small>自由练习最佳</small><b>{{ Math.round(stats.best) }} CPM</b></div>
          <div><small>练习与游戏</small><b>{{ stats.count }} 次</b></div>
        </div>
      </n-card>
      <n-card v-if="pendingTasks.length" title="待完成任务" style="margin-top:16px">
        <template #header-extra><router-link to="/tasks">全部 {{ pendingTasks.length }} 项 →</router-link></template>
        <div v-for="t in pendingTasks.slice(0,3)" :key="t.id" class="task-row">
          <div><b>{{ t.title }}</b>
            <small>{{ t.duration_sec / 60 }} 分钟 · 满分 {{ t.target_cpm }} CPM · {{ new Date(t.deadline).toLocaleString('zh-CN') }} 截止</small>
          </div>
          <n-button type="primary" @click="$router.push('/tasks/' + t.id + '/run')">去完成</n-button>
        </div>
      </n-card>
    </n-spin>
    <h2>常用入口</h2>
    <div class="links">
      <router-link v-for="e in entries" :key="e.title" :to="e.path">
        <n-card hoverable>
          <div class="tile" :style="{ background: e.color + '1b' }">{{ e.icon }}</div>
          <b>{{ e.title }} <span>↗</span></b>
          <small>{{ e.desc }}</small>
        </n-card>
      </router-link>
    </div>
    <h2>新游戏</h2>
    <div class="links features">
      <router-link v-for="g in games.filter(g => g.fresh)" :key="g.id" :to="'/games/' + g.id">
        <n-card hoverable><div class="feature">
          <img class="tile" :src="`/art/icons/${g.id}.webp`" alt="" />
          <div><b>{{ g.name }}</b><small>{{ g.desc }}</small></div>
          <span>→</span>
        </div></n-card>
      </router-link>
    </div>
  </div>
</template>

<style scoped>
.home { container-type: inline-size; }
.hero { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 26px 5%; border-radius: 20px; margin-bottom: 18px;
  background: radial-gradient(circle at 86% 10%,color-mix(in srgb,var(--kp-secondary) 18%,transparent),transparent 52%), var(--kp-surface); border: 1px solid var(--kp-line); }
.art { width: 40%; max-width: 414px; color: var(--kp-primary); }
h1 { font-size: clamp(24px,3cqi,38px); line-height: 1.3; margin: 0; overflow-wrap: anywhere; }
h2 { font-size: 18px; margin: 24px 0 12px; }
p { margin: 10px 0 24px; font-size: 15px; opacity: .78; }
.actions,.task-row,.feature { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.task-row { justify-content: space-between; padding: 10px 0; border-top: 1px solid var(--kp-line); overflow-wrap: anywhere; }
.links,.stats { display: grid; gap: 16px; grid-template-columns: repeat(4,minmax(0,1fr)); }
.stats { grid-template-columns: 2fr repeat(3,1fr); align-items: center; }
progress { display: block; accent-color: var(--kp-primary); width: 95%; height: 12px; margin: 7px 0; }
.features { grid-template-columns: repeat(3,minmax(0,1fr)); }
.features img { width: 66px; height: 66px; }
.feature { flex-wrap: nowrap; }
a { color: var(--kp-primary); text-decoration: none; }
.tile { flex: none; font-size: 26px; width: 50px; height: 50px; display: grid; place-items: center; border-radius: 15px; }
.links:not(.features) .tile { margin-bottom: 14px; }
.links .n-card { height: 100%; }
.links a:hover .n-card { border-color: var(--kp-primary); }
span { float: right; margin-left: auto; opacity: .55; }
b, small { display: block; }
b { font-size: 17px; }
small { opacity: .72; font-size: 13px; margin-top: 4px; }
@container(max-width:780px) {
  .links,.stats { grid-template-columns: 1fr 1fr; gap: 10px; }
  .features { grid-template-columns: 1fr; }
}
@container(max-width:590px) {
  .hero { flex-direction: column-reverse; }
  .links:not(.features) span { display:none; }
  .art { width: 75%; }
  .stats { grid-template-columns: repeat(3,minmax(0,1fr)); }
  .stats > :first-child { grid-column: 1 / -1; }
  .stats b { font-size: 14px; }
  .stats small { font-size: 12px; }
  .links :deep(.n-card__content) { padding: 14px; }
}
</style>
