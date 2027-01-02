<script setup>
import { checkRecordLanguages } from '../lib/textLanguage'
import { computed, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { NAvatar, NButton, NEmpty, NInput, NPagination, NSelect, NSpin } from 'naive-ui'
import SiteIcon from '../components/SiteIcon.vue'
import PageHeading from '../components/PageHeading.vue'
import { useUserStore } from '../stores/user'
import { games } from '../data/games'
import { avatarUrl } from '../lib/avatar'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/pagination'
import { serverClock } from '../lib/taskTime'
import { buildRanking, speedUnit, round2, minPracticeSeconds } from '../lib/ranking'

const user = useUserStore()
const board = ref(useRoute().query.board === 'game' ? 'game' : 'global')
const period = ref('week'), metric = ref('speed'), lang = ref('zh')
const game = ref('space'), classId = ref(null), taskId = ref(null)
const page = ref(1), search = ref(''), now = ref(Date.now())
const data = shallowRef(null), gameLogs = shallowRef([])
const loading = ref(false), failed = ref(false)
const tabs = computed(() => [
  ['global','leaderboard',user.isStudent ? '个人纪录' : '打字排行'],
  ...user.isStudent ? [] : [['class','users','班级排行']],
  ['task','tasks','任务成绩'],['game','games',user.isStudent ? '游戏纪录' : '游戏排行'],
  ['progress','admin',user.isStudent ? '速度进步' : '进步之星'],
])
const periods = computed(() => [['week','近 7 天'],['month','近 30 天'],...board.value === 'progress' ? [] : [['all','总榜']]])
const languages = [['zh','中文 CPM'],['en','英文 WPM'],['all','全部 CPM']]
const metrics = [['speed','速度'],['accuracy','准确率'],['composite','综合分']]
const gameOptions = games.map(g => ({label:g.name,value:g.id}))
const isTyping = computed(() => ['global','class'].includes(board.value))
const task = computed(() => data.value?.tasks.find(t => t.id === taskId.value))
const gameKey = computed(() => board.value === 'game' ? game.value : null)
let sequence = 0
async function load(refresh = true) {
  const request = ++sequence
  if (!user.isLogin) return
  loading.value = true
  failed.value = false
  const selectedGame = gameKey.value
  const fields = 'lang,cpm,wpm,accuracy,errors,duration_sec'
  try {
    const core = refresh || !data.value ? Promise.all([
      fetchAllRows(() => supabase.from('users').select('id,name,class_id,role,avatar').eq('role','student').order('id')),
      fetchAllRows(() => supabase.from('classes').select('id,name').order('id')),
      fetchAllRows(() => supabase.from('user_achievements').select('user_id,achievement_id').order('user_id').order('achievement_id')),
      fetchAllRows(() => supabase.from('tasks').select('id,title,text_id,score_rule,deadline').is('game_config',null).neq('status','draft').order('deadline',{ascending:false}).order('id')),
      fetchAllRows(() => supabase.from('practice_logs').select('user_id,kind,text_id,created_at,'+fields).eq('kind','practice').order('created_at').order('id')),
      fetchAllRows(() => supabase.from('task_records').select('student_id,task_id,completed,ended_paused,submitted_at,score,'+fields).is('game_score',null).eq('completed',true).order('submitted_at').order('id')),
    ]) : null
    const [result,logs,clock] = await Promise.all([
      core,
      selectedGame ? fetchAllRows(() => supabase.from('practice_logs').select('user_id,kind,game,score,created_at').eq('kind','game').eq('game',selectedGame).gt('score',0).order('created_at').order('id')) : [],
      serverClock().catch(() => Date.now),
    ])
    if (request !== sequence) return
    if (result) {
      const [students,classes,badges,tasks,practice,submissions] = result
      const verified = await checkRecordLanguages(supabase,practice,submissions,tasks)
      if (request !== sequence) return
      const counts = new Map(), names = new Map(classes.map(c => [c.id,c.name]))
      for (const b of badges) counts.set(b.user_id,(counts.get(b.user_id) || 0)+1)
      const users = students.map(u => ({...u,group:names.get(u.class_id) || '未分班',badges:counts.get(u.id)||0}))
      const scored = new Set(submissions.filter(r => r.score != null).map(r => r.task_id))
      data.value = {
        users,tasks,records:verified.practice.concat(verified.submissions),
        classes:classes.map(c => ({value:c.id,label:c.name})),
        options:tasks.map(t => ({value:t.id,label:t.title + ' · ' + shortDate(t.deadline) + (scored.has(t.id) ? '' : '（暂无评分）')})),
      }
      if (!names.has(classId.value)) classId.value = classes[0]?.id ?? null
      if (!task.value) taskId.value = (tasks.find(t => scored.has(t.id)) || tasks[0])?.id ?? null
    }
    gameLogs.value = logs
    now.value = clock()
  } catch (err) {
    if (request === sequence) failed.value = true
  } finally {
    if (request === sequence) loading.value = false
  }
}
watch(() => user.user?.id, () => {
  data.value = null
  gameLogs.value = []
  search.value = ''
  if (user.isStudent && board.value === 'class') board.value = 'global'
  load()
},{immediate:true})
watch(gameKey, value => {
  if (value || loading.value || failed.value) load(false)
})
watch(board, value => {
  search.value = ''
  if (value === 'progress' && period.value === 'all') period.value = 'week'
})

const rows = computed(() => data.value ? buildRanking({
  users:data.value.users,records:gameKey.value ? gameLogs.value : data.value.records,
  board:board.value,metric:metric.value,lang:lang.value,period:period.value,now:now.value,
  classId:classId.value,game:game.value,task:task.value,
}).map((r,i) => ({...r,rank:i+1})) : [])
const filtered = computed(() => rows.value.filter(r => (r.user.name+' '+r.user.group).toLowerCase().includes(search.value.trim().toLowerCase())))
watch(filtered, () => { page.value = 1 })
const visible = computed(() => filtered.value.slice((page.value-1)*20,page.value*20))
const unit = computed(() => board.value === 'progress' ? '字/分' : speedUnit(lang.value))
const title = computed(() => ({game:'游戏得分',progress:'中文均速提升',task:'任务分数',speed:'打字速度',accuracy:'准确率',composite:'综合分'})[isTyping.value ? metric.value : board.value])
function main(r) {
  if (board.value === 'progress') return '+'+r.gain+' '+unit.value
  if (!isTyping.value) return r.score+' 分'
  if (metric.value === 'accuracy') return r.accuracy+'%'
  if (metric.value === 'composite') return r.composite+' 分'
  return round2(r.speed)+' '+unit.value
}
function shortDate(date) {
  return new Date(date).toLocaleDateString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'})
}
function detail(r, withLabel = true) {
  if (board.value === 'game') return shortDate(r.time)
  if (board.value === 'progress') return r.prior+' → '+r.speed+' '+unit.value
  const speed = round2(r.speed)+' '+(board.value === 'task' ? speedUnit(r.record.lang) : unit.value)
  if (board.value === 'task' || metric.value === 'composite') return speed+' · '+r.accuracy+'%'
  return metric.value === 'speed' ? (withLabel ? '准确率 ' : '')+r.accuracy+'%' : speed
}
function source(r) {
  if (board.value === 'progress') return '上期 '+r.samples+' 次 · 本期 '+r.count+' 次'
  if (board.value === 'game') return games.find(g => g.id===game.value)?.name
  return (isTyping.value ? (r.record.kind ? '自由练习' : '任务')+' · ' : '') + shortDate(r.time)
}
const rule = computed(() => {
  if (board.value === 'task') return '仅统计已完成且有评分的提交，按教师设置取'+(task.value?.score_rule === 'last' ? '最后一次完成的成绩' : '最高分')+'。同分依次比较速度、准确率。'
  if (board.value === 'game') return '每人取所选游戏的单局最高分，同分时最近达成的在前。'
  const base = '统计有效输入满 '+minPracticeSeconds+' 秒的自由练习和已完成任务。速度须大于 0 且不超过 600 '+(board.value === 'progress' ? '字/分' : 'CPM')+'。'
  if (board.value === 'progress') return '只比较相邻两个周期的中文均速。两期都有中文记录且均速提升，才会上榜。'+base
  return ({speed:'取最快一次，同速时准确率高的在前。',accuracy:'取最准一次，准确率相同时速度快的在前。',composite:'综合分 = 同一次的速度 × 准确率，按最高综合分排序。'})[metric.value]+base
})
</script>

<template>
  <main class="kp-page">
    <PageHeading title="排行榜" art="champion">
      {{ user.isStudent ? '仅显示你的个人成绩' : user.isSuper ? '全校学生 · 打字、任务与游戏成绩' : user.isTeacher ? '所管理班级的学生成绩' : '登录后查看打字成绩与进步情况' }}
      <template v-if="user.isLogin" #action><NButton :loading="loading" @click="load()"><template #icon><SiteIcon name="refresh" :size="16"/></template>刷新</NButton></template>
    </PageHeading>
    <section class="kp-panel ranking">
      <NEmpty v-if="!user.isLogin" description="登录后查看排行榜"><template #extra><RouterLink to="/login">去登录</RouterLink></template></NEmpty>
      <template v-else>
        <div class="bar">
          <nav aria-label="榜单">
            <button v-for="[key,icon,text] in tabs" :key="key" :aria-pressed="board===key" @click="board=key"><SiteIcon :name="icon" :size="18"/>{{ text }}</button>
          </nav>
          <div v-if="board!=='task'" class="switch">
            <button v-for="[key,text] in periods" :key="key" :aria-pressed="period===key" @click="period=key">{{ text }}</button>
          </div>
        </div>
        <div class="filters">
          <NSelect v-if="board==='class'" v-model:value="classId" class="choice" :options="data?.classes || []" filterable placeholder="选择班级"/>
          <NSelect v-if="board==='task'" v-model:value="taskId" class="choice task" :options="data?.options || []" filterable placeholder="选择任务"/>
          <NSelect v-if="board==='game'" v-model:value="game" class="choice" :options="gameOptions"/>
          <strong v-if="board==='progress'" class="zh-track">中文打字 · 字/分</strong>
          <div v-if="isTyping" class="switch">
            <button v-for="[key,text] in languages" :key="key" :aria-pressed="lang===key" @click="lang=key">{{ text }}</button>
          </div>
          <div v-if="isTyping" class="switch">
            <button v-for="[key,text] in metrics" :key="key" :aria-pressed="metric===key" @click="metric=key">{{ text }}</button>
          </div>
          <NInput v-if="!user.isStudent" v-model:value="search" class="search" clearable placeholder="搜索姓名或班级"><template #prefix><SiteIcon name="search" :size="16"/></template></NInput>
        </div>
        <p class="rule">{{ rule }}<span v-if="isTyping && lang!=='zh'">{{ lang==='en' ? '英文每 5 个字符计 1 词。' : '所有语言统一按字符数计速。' }}</span></p>
        <div v-if="loading" class="wait"><NSpin/></div>
        <NEmpty v-else-if="failed" description="未能加载完整数据，请重试"><template #extra><NButton @click="load()">重新加载</NButton></template></NEmpty>
        <NEmpty v-else-if="!filtered.length" :description="search ? '没有找到匹配的学生' : board==='progress' ? '暂无符合条件的中文进步记录' : board==='task' ? '暂无已评分的成绩' : '所选范围暂无有效记录'"/>
        <template v-else>
          <div v-if="!search.trim() && page===1" class="podium" :class="{personal:user.isStudent}">
            <article v-for="r in rows.slice(0,3)" :key="r.user.id" :class="'place-'+r.rank">
              <div class="athlete">
                <NAvatar round :size="42" :src="avatarUrl(r.user.avatar,r.user.id)" fallback-src="/brand/keypath.svg"/>
                <div><strong>{{ user.isStudent ? '我的'+title : r.user.name }}</strong><small>{{ user.isStudent ? source(r) : r.user.group }}</small></div>
              </div>
              <div class="medal" v-if="!user.isStudent">{{ r.rank }}</div>
              <SiteIcon v-else name="leaderboard" :size="42"/>
              <div class="result"><b>{{ main(r) }}</b><small>{{ detail(r) }}</small></div>
            </article>
          </div>
          <template v-if="!user.isStudent">
            <div class="caption"><strong>排名明细</strong><small>{{ search ? '匹配 '+filtered.length+' 人 · ' : '' }}共 {{ rows.length }} 人</small></div>
            <div class="line labels"><span>名次</span><span>学生</span><span>班级</span><span>{{ title }}</span><span>{{ board==='game' ? '达成日期' : board==='progress' ? '上期 → 本期' : isTyping && metric!=='composite' ? metric==='speed' ? '准确率' : '速度' : '速度 · 准确率' }}</span><span>{{ board==='progress' ? '有效次数' : board==='game' ? '游戏' : board==='task' ? '提交日期' : '成绩来源' }}</span><span>徽章</span></div>
            <div v-for="r in visible" :key="r.user.id" class="line" :class="'place-'+r.rank">
              <span class="rank">{{ r.rank }}</span>
              <div class="student"><NAvatar round :size="30" :src="avatarUrl(r.user.avatar,r.user.id)" fallback-src="/brand/keypath.svg"/><strong>{{ r.user.name }}</strong></div>
              <span class="group">{{ r.user.group }}</span>
              <b>{{ main(r) }}</b><span class="detail">{{ detail(r,false) }}</span>
              <span class="source">{{ source(r) }}</span><span class="badges"><SiteIcon name="star" :size="15"/>{{ r.user.badges }}</span>
            </div>
            <NPagination v-if="filtered.length>20" v-model:page="page" :page-size="20" :item-count="filtered.length" :page-slot="5"/>
          </template>
          <small v-else>只有你本人的记录可见，以上成绩不代表班级名次。</small>
        </template>
      </template>
    </section>
  </main>
</template>

<style scoped>
.ranking { font-variant-numeric:tabular-nums; --accent:color-mix(in srgb,var(--kp-primary) 72%,var(--kp-text)); }
.bar,nav,.filters,.switch,.bar button,.filters button,.athlete,.student,.caption,.badges,.result { display:flex; align-items:center; }
.bar,.filters,.result { flex-wrap:wrap; gap:10px; }
.bar { justify-content:space-between; border-bottom:1px solid var(--kp-line); padding:5px 0 13px; }
nav { gap:clamp(10px,2vw,32px); }
.bar button,.filters button { font:inherit; color:var(--kp-muted); cursor:pointer; border:none; background:none; padding:0; justify-content:center; gap:6px; font-weight:600; white-space:nowrap; }
nav button { font-size:15px; height:36px; position:relative; }
.ranking button:is(:hover,[aria-pressed=true]) { color:var(--accent); }
nav button[aria-pressed=true]::after { content:''; position:absolute; inset:auto 0 -14px; height:3px; border-radius:3px; background:var(--kp-primary); }
.switch { padding:3px; border-radius:10px; background:var(--kp-subtle); }
.switch button { flex:auto; font-size:13px; padding:6px 13px; border-radius:8px; line-height:18px; }
.switch button[aria-pressed=true] { background:var(--kp-surface); box-shadow:0 1px 5px #2433671f; }
.filters { margin-top:17px; }
.zh-track { color:var(--accent); }
.choice { width:190px; }
.choice.task { width:min(100%,430px); }
.search { margin-left:auto; width:210px; }
.rule,small,.source,.group,.badges { font-size:13px; color:var(--kp-muted); }
.rule { margin:10px 0 18px; }
.wait { text-align:center; padding:80px; }
.podium { display:grid; grid-template-columns:repeat(3,1fr); gap:16px; margin:0 0 22px; }
.place-1 { --tone:#ffb323; --ink:#965500; }
.place-2 { --tone:#96aad1; --ink:#455779; }
.place-3 { --tone:#ef8957; --ink:#994527; }
article { overflow:hidden; position:relative; border-radius:16px; padding:18px 20px 14px; background:linear-gradient(120deg,color-mix(in srgb,var(--tone) 8%,var(--kp-surface)),color-mix(in srgb,var(--tone) 19%,var(--kp-surface))); border:1px solid color-mix(in srgb,var(--tone) 37%,transparent); }
article::before { content:''; position:absolute; width:160px; height:160px; border-radius:50%; right:-93px; top:-95px; box-shadow:0 0 0 14px #ffffff35,0 0 0 30px #ffffff24; }
.athlete { gap:11px; padding-right:46px; }
.athlete strong { font-size:17px; }
small { display:block; }
.medal,article>svg { position:absolute; top:21px; right:20px; color:var(--ink); }
.medal { width:36px; height:36px; text-align:center; font-weight:900; font-size:22px; line-height:36px; border-radius:50%; background:linear-gradient(135deg,#fff,var(--tone) 95%); border:3px solid var(--tone); box-shadow:0 3px 0 var(--ink),0 5px 10px #17294525; }
.medal::before { content:''; position:absolute; inset:-28px 4px auto; height:26px; background:linear-gradient(90deg,var(--tone) 35%,#fff 35% 65%,var(--tone) 65%); transform:perspective(20px) rotateX(-15deg); }
.result { margin-top:12px; align-items:baseline; }
.result b { font-size:24px; letter-spacing:-.5px; line-height:1.3; }
.caption { gap:12px; margin:0 0 10px; }
.caption strong { font-size:16px; }
.line { display:grid; align-items:center; grid-template-columns:48px 1.05fr 1fr .9fr 1.25fr 1.3fr 50px; padding:11px 12px; gap:10px; border-bottom:1px solid var(--kp-line); overflow-wrap:anywhere; }
.line:not(.labels):hover,.labels { background:var(--kp-subtle); }
.labels { border:0; border-radius:9px; color:var(--kp-muted); font-size:13px; font-weight:600; }
.line b { color:var(--accent); }
.rank,.labels span:first-child { justify-self:center; font-weight:700; }
.rank { padding:1px 7px; color:var(--ink,var(--kp-muted)); background:color-mix(in srgb,var(--tone,transparent) 35%,white); border-radius:6px; }
.line:not(:is(.place-1,.place-2,.place-3)) .rank { background:none; }
.student,.badges { gap:8px; }
.athlete,.student { overflow-wrap:anywhere; }
.n-avatar { flex:none; }
.badges { gap:4px; }
.n-pagination { justify-content:center; margin-top:18px; }
.personal { grid-template-columns:1fr; }
.personal article { --tone:var(--kp-primary); --ink:var(--accent); }
@media(max-width:1030px) {
  nav { gap:13px; }
  nav button { font-size:14px; gap:3px; }
  .line { font-size:13px; grid-template-columns:32px 1fr 1fr .9fr 1fr 1fr 42px; gap:7px; padding-inline:5px; }
  .podium { gap:9px; }
  article { padding:13px; }
  .result { gap:4px 10px; }
  .result b { font-size:20px; }
  .medal { right:11px; top:15px; transform:scale(.84); }
}
@media(max-width:890px) {
  nav { width:100%; overflow:auto; padding-bottom:5px; justify-content:space-between; }
  nav button[aria-pressed=true]::after { bottom:-3px; }
  .switch button { padding-inline:9px; }
  .bar { padding-bottom:9px; }
  .filters { margin-top:10px; }
  .search { margin:0; }
  .athlete strong { font-size:15px; }
}
@media(max-width:730px) {
  .line { grid-template-columns:26px 1fr auto; gap:3px 9px; }
  .rank { grid-row:1/3; }
  .line b,.detail { grid-column:3; text-align:right; }
  .line b { grid-row:1; }
  .group { grid-row:2; padding-left:38px; }
  .source { grid-column:2/-1; padding-left:38px; }
  .detail,.source,.group { color:var(--kp-muted); font-size:12px; }
  .labels,.badges { display:none; }
  .podium { grid-template-columns:1fr; }
  article { display:flex; align-items:center; padding:10px 12px; gap:6px; }
  .athlete { padding:0; gap:7px; flex:1; }
  .athlete :deep(.n-avatar) { width:30px!important; height:30px!important; }
  .athlete strong { font-size:14px; }
  .medal { order:-1; position:relative; inset:auto; transform:scale(.7); margin-inline:-7px; flex:none; }
  .medal::before,article>svg { display:none; }
  .medal { margin-right:0; }
  .result { margin:0; display:block; text-align:right; }
  .result b { font-size:16px; }
  small { font-size:12px; }
  .switch,.choice,.search { width:100%; }
  nav { display:grid; grid-template-columns:repeat(auto-fit,minmax(50px,1fr)); gap:2px; }
  nav button { flex-direction:column; font-size:12px; height:46px; }
  .rule { font-size:12px; margin-bottom:12px; }
}
</style>
