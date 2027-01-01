<script setup>
import { ref, onMounted, computed } from 'vue'
import { NCard, NButton, NSpin } from 'naive-ui'
import { useUserStore } from '../stores/user'
import { supabase, dbAvailable } from '../lib/supabase'
import { serverClock } from '../lib/taskTime'
import { localDay } from '../lib/records'
import SiteIcon from '../components/SiteIcon.vue'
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
  { icon: 'practice', title: '打字练习', desc: '键位、单词与文稿', path: '/practice', color: '#5752dc' },
  { icon: 'games', title: '打字游戏', desc: games.length + ' 款游戏，分项挑战', path: '/games', color: '#dd5293' },
  user.isTeacher ? { icon: 'admin', title: '教学管理', desc: '班级、文稿与任务', path: '/admin', color: '#059669' }
    : { icon: 'tasks', title: '我的任务', desc: user.isLogin ? '查看安排与成绩' : '登录后查看老师的任务', path: user.isLogin ? '/tasks' : '/login', color: '#059669' },
  { icon: 'leaderboard', title: '排行榜', desc: '成绩排名与进步之星', path: '/leaderboard', color: '#db8e22' },
])
</script>

<template>
  <div class="home">
    <section class="hero">
      <img class="sky" fetchpriority="high" src="/brand/flight.webp" alt="">
      <div class="welcome">
        <h1 v-if="user.isLogin">你好，<em>{{ user.user.name }}</em></h1>
        <h1 v-else>欢迎来到<em>键途</em></h1>
        <p v-if="user.isTeacher">查看班级练习情况，安排今天的打字任务。</p>
        <p v-else-if="user.isStudent">先用一分钟找回键感，再挑战今天的目标。</p>
        <p v-else>从键位到整篇文稿，每天练出一点进步。</p>
        <div class="actions">
          <router-link class="start" :to="user.isTeacher ? '/admin' : '/practice?drill=home'">
            {{ user.isTeacher ? '进入教学管理' : '1 分钟热身' }} <SiteIcon name="arrow" :size="18"/>
          </router-link>
          <router-link :to="user.isLogin ? '/profile' : '/login'">{{ user.isLogin ? '我的数据' : '登录保存成绩' }}</router-link>
        </div>
      </div>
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
    <h2>快捷入口</h2>
    <div class="links entries">
      <router-link v-for="e in entries" :key="e.title" :to="e.path" :style="{ '--accent':e.color }">
        <div><b>{{ e.title }}</b><small>{{ e.desc }}</small></div>
        <img :src="`/brand/${e.icon}.webp`" alt=""/>
      </router-link>
    </div>
    <div class="section-head">
      <h2>新游戏</h2>
      <router-link to="/games">全部游戏 <SiteIcon name="next" :size="15"/></router-link>
    </div>
    <div class="links features">
      <router-link v-for="g in games.filter(g => g.fresh)" :key="g.id" :to="'/games/' + g.id">
        <div class="cover"><img :src="`/art/${g.id}.webp`" alt=""/></div>
        <div class="feature">
          <div><b>{{ g.name }}</b><small>{{ g.desc }}</small></div>
          <SiteIcon name="arrow" :size="18" />
        </div>
      </router-link>
    </div>
  </div>
</template>

<style scoped>
.home { container-type:inline-size; }
.hero { position:relative; isolation:isolate; overflow:hidden; display:flex; align-items:center; padding:30px 5.2%; min-height:clamp(260px,25cqi,330px); border-radius:26px; background:linear-gradient(100deg,#e0f4ff,#c8eaff); box-shadow:0 6px 24px #24448309; }
.sky { position:absolute; inset:0 0 0 auto; height:100%; width:auto; max-width:107%; object-fit:cover; object-position:75% center; mask-image:linear-gradient(90deg,transparent,#000 27%); z-index:-1; }
.welcome { width:52%; }
[data-theme=dark] .hero { background:linear-gradient(90deg,#202d49,#34456a); }
[data-theme=dark] .sky { filter:brightness(.76); mask-image:linear-gradient(90deg,transparent 20%,#000 68%); }
[data-theme=dark] h1 { color:white; }
[data-theme=dark] em { color:#a3d4ff; }
[data-theme=dark] p { color:#d3e6ff; }
h1 { font-size:clamp(32px,3.95cqi,54px); font-weight:850; color:#122e5a; margin:0; line-height:1.25; overflow-wrap:anywhere; }
em { font-style:normal; color:#205fe4; }
p { margin:14px 0 30px; color:#405779; font-size:clamp(15px,1.45cqi,18px); }
a { color:var(--kp-primary); }
.actions,.task-row,.section-head,.section-head a,.feature { display:flex; align-items:center; gap:12px; }
.actions { flex-wrap:wrap; }
.actions a { display:flex; align-items:center; gap:12px; font-size:16px; font-weight:650; background:#ffffffdf; padding:12px 24px; border-radius:13px; color:#214778; transition:transform .2s; }
.actions .start { background:linear-gradient(110deg,#2c79ff,#2158de); color:white; box-shadow:0 5px 16px #1d60e834; }
.actions a:hover,.links a:hover { transform:translateY(-3px); }
.task-row { justify-content:space-between; padding:10px 0; flex-wrap:wrap; border-top:1px solid var(--kp-line); overflow-wrap:anywhere; }
.stats,.links { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:clamp(12px,1.6cqi,22px); }
.home :deep(.n-spin-container) { margin-top:18px; }
.stats { grid-template-columns:2fr repeat(3,1fr); align-items:center; }
progress { display:block; width:95%; accent-color:var(--kp-primary); height:12px; margin:7px 0; }
h2 { margin:0; font-size:clamp(19px,2cqi,24px); font-weight:750; }
.home>h2,.section-head { margin:clamp(23px,2.3cqi,32px) 0 14px; }
.section-head,.feature { justify-content:space-between; }
.section-head a { gap:4px; font-weight:600; }
.links a { overflow:hidden; border-radius:19px; background:var(--kp-surface); color:inherit; box-shadow:var(--kp-shadow); transition:transform .22s, box-shadow .22s; }
.links a:hover { box-shadow:0 9px 25px #264b9320; }
.entries a { position:relative; isolation:isolate; display:flex; align-items:center; justify-content:space-between; padding:clamp(14px,1.7cqi,24px); gap:6px; }
.entries a::after { content:''; position:absolute; inset:0; background:linear-gradient(110deg,transparent 5%,color-mix(in srgb,var(--accent) 12%,transparent)); z-index:-1; }
.entries img { width:32%; max-width:84px; filter:drop-shadow(0 5px 5px #263b7b1a); }
b,small { display:block; }
b { font-size:clamp(17px,1.55cqi,21px); line-height:1.4; }
small { color:var(--kp-muted); font-size:clamp(13px,1.08cqi,14px); margin-top:6px; }
.features { grid-template-columns:repeat(3,minmax(0,1fr)); }
.cover { aspect-ratio:2.45; overflow:hidden; }
.cover img { width:100%; height:100%; object-fit:cover; object-position:center 46%; }
.feature { padding:16px 20px 19px; }
.feature svg { flex:none; color:var(--kp-muted); }
@media(prefers-reduced-motion:no-preference) {
  .links img { transition:transform .35s; }
  .links a:hover img { transform:scale(1.055); }
}
@container(max-width:950px) {
  .entries,.stats { grid-template-columns:1fr 1fr; }
  .entries img { width:62px; }
  .feature { padding:12px; }
  .feature svg { display:none; }
  .actions a { padding:10px 16px; font-size:14px; }
  .hero { padding-inline:4%; }
  .welcome { width:48%; }
}
@container(max-width:700px) {
  .hero { min-height:0; padding:24px 6% 45%; border-radius:18px; background:#daefff; }
  .sky { width:126%; max-width:none; height:auto; inset:auto 0 0 auto; mask-image:linear-gradient(transparent,#000 7%); }
  .welcome { width:100%; }
  [data-theme=dark] .sky { mask-image:linear-gradient(transparent,#000 26%); }
  p { font-size:14px; margin:8px 0 16px; }
  .actions { gap:8px; }
  .actions a { padding:9px 13px; gap:5px; }
  .stats { grid-template-columns:repeat(3,minmax(0,1fr)); }
  .stats > :first-child { grid-column:1/-1; }
  .entries a { flex-direction:column-reverse; align-items:start; padding:13px; }
  .entries img { width:48px; }
  .features { grid-template-columns:1fr; }
  .features a { display:flex; align-items:center; }
  .cover { width:36%; align-self:stretch; flex:none; aspect-ratio:1.32; }
  b { font-size:16px; }
  small { font-size:12px; margin-top:3px; }
}
</style>
