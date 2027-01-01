<script setup>
import SiteIcon from '../components/SiteIcon.vue'
import PageHeading from '../components/PageHeading.vue'
// 排行榜：全体 / 班级 / 游戏 / 进步之星
import { ref, computed, onMounted, watch } from 'vue'
import { NCard, NTabs, NTabPane, NRadioGroup, NRadioButton, NSpace, NAvatar, NTag, NEmpty, NSpin, NSelect } from 'naive-ui'
import { supabase, dbAvailable } from '../lib/supabase'
import { useUserStore } from '../stores/user'
import { games } from '../data/games'
import { useRoute } from 'vue-router'
import { avatarUrl } from '../lib/avatar'

const user = useUserStore()
const loading = ref(true)
const dbOk = ref(true)
const users = ref([])      // 公开用户信息
const classes = ref([])
const logs = ref([])       // practice_logs（练习+游戏）
const taskRecs = ref([])
const achCount = ref({})

const period = ref('week') // week | month | all
const metric = ref('cpm')  // cpm | accuracy | composite
const langFilter2 = ref('all') // all | zh | en
const matchLang = r => langFilter2.value === 'all' || r.lang === langFilter2.value
const gameFilter = ref('space')
const classFilter = ref(null)

const GAMES = games.map(g => ({ label: g.icon + ' ' + g.name, value: g.id }))
const board = ref(useRoute().query.board === 'game' ? 'game' : 'global')

watch(board, v => { if (v === 'progress' && period.value === 'all') period.value = 'week' })
onMounted(async () => {
  dbOk.value = await dbAvailable()
  if (!dbOk.value) { loading.value = false; return }
  try {
    const [u, c, l, t, a] = await Promise.all([
      supabase.from('users').select('id, name, student_no, class_id, avatar, role').eq('role', 'student'),
      supabase.from('classes').select('*'),
      supabase.from('practice_logs').select('user_id, kind, game, lang, cpm, wpm, accuracy, score, created_at').order('created_at', { ascending: false }).limit(5000),
      supabase.from('task_records').select('student_id, lang, cpm, wpm, accuracy, submitted_at').eq('completed', true).order('submitted_at', { ascending: false }).limit(5000),
      supabase.from('user_achievements').select('user_id'),
    ])
    users.value = u.data || []
    classes.value = c.data || []
    logs.value = l.data || []
    taskRecs.value = t.data || []
    for (const r of a.data || []) achCount.value[r.user_id] = (achCount.value[r.user_id] || 0) + 1
    if (user.user?.class_id) classFilter.value = user.user.class_id
    else classFilter.value = classes.value[0]?.id || null
  } finally { loading.value = false }
})

function inPeriod(dateStr, p = period.value) {
  if (p === 'all') return true
  const d = new Date(dateStr)
  const days = p === 'week' ? 7 : 30
  return Date.now() - d.getTime() < days * 86400000
}

const userMap = computed(() => Object.fromEntries(users.value.map(u => [u.id, u])))
const classMap = computed(() => Object.fromEntries(classes.value.map(c => [c.id, c.name])))

// 综合榜：每个学生取周期内最佳（练习 + 任务）
function buildBoard(classId = null) {
  const best = {}
  const add = (uid, cpm, acc) => {
    if (!userMap.value[uid]) return
    if (classId && userMap.value[uid].class_id !== classId) return
    const cur = best[uid] || { cpm: 0, accuracy: 0 }
    best[uid] = { cpm: Math.max(cur.cpm, Number(cpm)), accuracy: Math.max(cur.accuracy, Number(acc)) }
  }
  // 英文榜按 WPM 排序展示，中文/全部按 CPM
  const speedOf = r => langFilter2.value === 'en' ? Number(r.wpm || 0) : Number(r.cpm)
  for (const r of logs.value) if (r.kind === 'practice' && inPeriod(r.created_at) && matchLang(r)) add(r.user_id, speedOf(r), r.accuracy)
  for (const r of taskRecs.value) if (inPeriod(r.submitted_at) && matchLang(r)) add(r.student_id, speedOf(r), r.accuracy)
  const rows = Object.entries(best).map(([uid, b]) => ({
    user: userMap.value[uid], ...b,
    composite: b.cpm * (b.accuracy / 100),
    badges: achCount.value[uid] || 0,
  }))
  rows.sort((a, b) => b[metric.value] - a[metric.value])
  return rows.slice(0, 50)
}

const globalBoard = computed(() => buildBoard(null))
const classBoard = computed(() => classFilter.value ? buildBoard(classFilter.value) : [])

const gameBoard = computed(() => {
  const best = {}
  for (const r of logs.value) {
    if (r.kind !== 'game' || r.game !== gameFilter.value || !inPeriod(r.created_at)) continue
    if (!userMap.value[r.user_id]) continue
    best[r.user_id] = Math.max(best[r.user_id] || 0, Number(r.score))
  }
  return Object.entries(best).map(([uid, score]) => ({ user: userMap.value[uid], score }))
    .sort((a, b) => b.score - a.score).slice(0, 50)
})

// 进步之星：本周期 vs 上一周期平均 CPM 提升
const progressBoard = computed(() => {
  const days = period.value === 'month' ? 30 : 7
  const now = Date.now()
  const agg = {}  // uid -> {cur: [], prev: []}
  const add = (uid, cpm, dateStr) => {
    if (!userMap.value[uid] || !cpm) return
    const age = (now - new Date(dateStr).getTime()) / 86400000
    const a = agg[uid] ||= { cur: [], prev: [] }
    if (age < days) a.cur.push(Number(cpm))
    else if (age < days * 2) a.prev.push(Number(cpm))
  }
  for (const r of logs.value) if (r.kind === 'practice' && matchLang(r)) add(r.user_id, r.cpm, r.created_at)
  for (const r of taskRecs.value) if (matchLang(r)) add(r.student_id, r.cpm, r.submitted_at)
  const avg = arr => arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : 0
  return Object.entries(agg)
    .filter(([, a]) => a.cur.length && a.prev.length)
    .map(([uid, a]) => ({ user: userMap.value[uid], gain: Math.round(avg(a.cur) - avg(a.prev)), cur: Math.round(avg(a.cur)) }))
    .filter(r => r.gain > 0)
    .sort((a, b) => b.gain - a.gain).slice(0, 20)
})

const medal = i => ['🥇', '🥈', '🥉'][i] || `${i + 1}`
</script>

<template>
  <div>
    <PageHeading title="排行榜" art="champion">
      {{ board === 'game' ? '按可见记录中的个人最高分排列' : board === 'progress' ? '比较相邻两个周期的平均速度' : '统计自由练习和已完成的任务' }}
    </PageHeading>
    <n-card v-if="!dbOk">⚠️ 暂时无法加载排行榜，请稍后刷新。</n-card>
    <n-spin v-else :show="loading" class="kp-panel ranking">
      <n-space style="padding: 10px 0" align="center">
        <n-radio-group v-model:value="period" size="small">
          <n-radio-button value="week">周榜</n-radio-button>
          <n-radio-button value="month">月榜</n-radio-button>
          <n-radio-button v-if="board !== 'progress'" value="all">总榜</n-radio-button>
        </n-radio-group>
        <n-radio-group v-if="board === 'global' || board === 'class'" v-model:value="metric" size="small">
          <n-radio-button value="cpm">按速度</n-radio-button>
          <n-radio-button value="accuracy">按准确率</n-radio-button>
          <n-radio-button value="composite">综合评分</n-radio-button>
        </n-radio-group>
        <n-radio-group v-if="board !== 'game'" v-model:value="langFilter2" size="small">
          <n-radio-button value="all">全部语言</n-radio-button>
          <n-radio-button value="zh">中文 CPM</n-radio-button>
          <n-radio-button value="en">英文 WPM</n-radio-button>
        </n-radio-group>
      </n-space>

      <n-tabs v-model:value="board" type="line" size="large">
        <n-tab-pane name="global">
          <template #tab><span class="long"><SiteIcon name="grid" :size="17"/>可见排行</span><span class="brief">综合</span></template>
          <BoardTable :rows="globalBoard" :metric="metric" :unit="langFilter2 === 'en' ? 'WPM' : 'CPM'" :class-map="classMap" :me="user.user?.id" :medal="medal" />
        </n-tab-pane>
        <n-tab-pane name="class">
          <template #tab><span class="long"><SiteIcon name="users" :size="17"/>班级排行</span><span class="brief">班级</span></template>
          <n-select v-model:value="classFilter" :options="classes.map(c => ({ label: c.name, value: c.id }))"
            style="width: 200px; margin-bottom: 12px" placeholder="选择班级" />
          <BoardTable :rows="classBoard" :metric="metric" :unit="langFilter2 === 'en' ? 'WPM' : 'CPM'" :class-map="classMap" :me="user.user?.id" :medal="medal" />
        </n-tab-pane>
        <n-tab-pane name="game">
          <template #tab><span class="long"><SiteIcon name="games" :size="17"/>游戏排行</span><span class="brief">游戏</span></template>
          <n-select v-model:value="gameFilter" :options="GAMES" style="width: 200px; margin-bottom: 12px" />
          <n-empty v-if="!gameBoard.length" description="该游戏暂无记录" />
          <div v-else>
            <div v-for="(r, i) in gameBoard" :key="r.user.id" class="row" :class="{ me: r.user.id === user.user?.id }">
              <span class="rank">{{ medal(i) }}</span>
              <n-avatar fallback-src="/brand/keypath.svg" round size="small" :src="avatarUrl(r.user.avatar, r.user.name)" />
              <span class="name">{{ r.user.name }}</span>
              <span class="cls">{{ classMap[r.user.class_id] || '' }}</span>
              <span class="val">{{ r.score }} 分</span>
            </div>
          </div>
        </n-tab-pane>
        <n-tab-pane name="progress">
          <template #tab><span class="long"><SiteIcon name="star" :size="17"/>进步之星</span><span class="brief">进步</span></template>
          <n-empty v-if="!progressBoard.length" :description="`需要本${period === 'month' ? '月' : '周'}与上${period === 'month' ? '月' : '周'}都有练习记录才能上榜`" />
          <div v-else>
            <div v-for="(r, i) in progressBoard" :key="r.user.id" class="row" :class="{ me: r.user.id === user.user?.id }">
              <span class="rank">{{ medal(i) }}</span>
              <n-avatar fallback-src="/brand/keypath.svg" round size="small" :src="avatarUrl(r.user.avatar, r.user.name)" />
              <span class="name">{{ r.user.name }}</span>
              <span class="cls">{{ classMap[r.user.class_id] || '' }}</span>
              <span class="val up">▲ +{{ r.gain }} CPM</span>
              <span class="cls">当前均速 {{ r.cur }}</span>
            </div>
          </div>
        </n-tab-pane>
      </n-tabs>
    </n-spin>
  </div>
</template>

<script>
import { defineComponent, h } from 'vue'
import { NEmpty as Empty2, NAvatar as Av, NTag as Tg } from 'naive-ui'
import { avatarUrl as au } from '../lib/avatar'

const BoardTable = defineComponent({
  props: ['rows', 'metric', 'unit', 'classMap', 'me', 'medal'],
  setup(p) {
    return () => !p.rows.length
      ? h(Empty2, { description: '暂无数据，先去练习吧！' })
      : p.rows.map((r, i) => h('div', { key: r.user.id, class: 'row' + (r.user.id === p.me ? ' me' : '') }, [
        h('span', { class: 'rank' }, p.medal(i)),
        h(Av, { fallbackSrc: '/brand/keypath.svg', round: true, size: 'small', src: au(r.user.avatar, r.user.name) }),
        h('span', { class: 'name' }, r.user.name),
        h('span', { class: 'cls' }, p.classMap[r.user.class_id] || ''),
        h('span', { class: 'val' }, p.metric === 'accuracy' ? r.accuracy.toFixed(1) + '%'
          : p.metric === 'composite' ? Math.round(r.composite) + ' 分' : Math.round(r.cpm) + ' ' + (p.unit || 'CPM')),
        h('span', { class: 'sub' }, `准确率 ${r.accuracy.toFixed(1)}%`),
        r.badges ? h(Tg, { size: 'tiny', round: true }, () => `🏅 ×${r.badges}`) : null,
      ]))
  },
})
export default { components: { BoardTable } }
</script>

<style>
.ranking .brief { display:none; }
.ranking .long { display:flex; align-items:center; }
@media(max-width: 620px) { .ranking .long { display: none; } .ranking .brief { display: inline; } }
.ranking .row { display: flex; align-items: center; gap: 12px; padding: 9px 14px; border-radius: 10px; margin-bottom: 4px; }
.ranking .row:nth-child(odd) { background: rgba(127,127,127,.06); }
.ranking .row:nth-child(1 of .row) { background:color-mix(in srgb,#ffbf33 14%,transparent); }
.ranking .row:nth-child(2 of .row) { background:color-mix(in srgb,#7b9bce 12%,transparent); }
.ranking .row:nth-child(3 of .row) { background:color-mix(in srgb,#eb9865 12%,transparent); }
.ranking .row.me { outline: 2px solid var(--kp-primary); }
.ranking .row .rank { width: 34px; font-weight: 800; font-size: 16px; text-align: center; }
.ranking .row .name { font-weight: 600; min-width: 90px; }
.ranking .row .cls { font-size: 12px; opacity: .55; min-width: 70px; }
.ranking .row .val { font-weight: 800; color: var(--kp-primary); margin-left: auto; font-variant-numeric: tabular-nums; }
.ranking .row .val.up { color: #10b981; }
.ranking .row .sub { font-size: 12px; opacity: .55; }
.ranking .row { min-height: 54px; border-bottom: 1px solid var(--kp-line); }
.ranking .row .name { overflow-wrap: anywhere; }
.ranking .row .val { white-space: nowrap; }
@media (max-width: 780px) {
  .ranking .row { gap: 6px; padding: 8px 4px; flex-wrap: wrap; }
  .ranking .row .name { min-width: 0; }
  .ranking .row .rank { width: 24px; }
  .ranking .row .cls, .ranking .row .sub { min-width: 0; font-size: 11px; }
}
</style>
