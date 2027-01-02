<script setup>
import { checkTaskLanguages, taskRecordLanguage } from '../lib/textLanguage'
import PageHeading from '../components/PageHeading.vue'
// 学生端任务列表
import { ref, onMounted, onBeforeUnmount, computed } from 'vue'
import { useRouter } from 'vue-router'
import { NCard, NTag, NButton, NEmpty, NSpin, NTabs, NTabPane, useMessage } from 'naive-ui'
import { supabase } from '../lib/supabase'
import { useUserStore } from '../stores/user'
import { serverClock, taskState } from '../lib/taskTime'
import { fetchAllRows } from '../lib/pagination'

const router = useRouter()
const user = useUserStore()
const message = useMessage()
const loading = ref(true)
const tasks = ref([])
const myRecords = ref([])

const now = ref(0)
let tick
let disposed = false
onBeforeUnmount(() => { disposed = true; clearInterval(tick) })
onMounted(async () => {
  try {
    const clock = await serverClock()
    if (disposed) return
    now.value = clock()
    tick = setInterval(() => { now.value = clock() }, 1000)
    const uid = user.user.id
    const ts = await fetchAllRows(() => supabase.from('task_students').select('task_id').eq('student_id', uid).order('task_id'))
    const ids = (ts || []).map(t => t.task_id)
    if (ids.length) {
      const { data } = await supabase.from('tasks').select('*, texts(title,lang)').in('id', ids).neq('status', 'draft').order('deadline', { ascending: false })
      tasks.value = await checkTaskLanguages(supabase,data || [])
      myRecords.value = await fetchAllRows(() => supabase.from('task_records').select('*').eq('student_id', uid).in('task_id', ids).order('submitted_at').order('id'))
    }
  } catch (e) { message.error('读取任务成绩失败：' + e.message) }
  finally { loading.value = false }
})

function recsFor(id) { return myRecords.value.filter(r => r.task_id === id) }
function bestFor(id) {
  const selected = tasks.value.find(t => t.id === id)
  const rs = recsFor(id)
  if (!rs.length) return null
  const best = rs.reduce((a, b) => preferRecord(b, a, selected?.score_rule) ? b : a)
  return taskRecordLanguage(best,selected?.texts?.lang)
}
function isActive(t) {
  return taskState(t, now.value) === 'active'
}
function remain(t) {
  if (taskState(t, now.value) === 'upcoming') return '开始于 ' + new Date(t.start_at).toLocaleString('zh-CN')
  if (!isActive(t)) return '已结束'
  const ms = Date.parse(t.deadline) - now.value
  if (ms <= 0) return '已截止'
  const h = Math.floor(ms / 3600000), d = Math.floor(h / 24)
  return d > 0 ? `剩 ${d} 天 ${h % 24} 小时` : `剩 ${h} 小时 ${Math.floor(ms % 3600000 / 60000)} 分`
}

const pending = computed(() => tasks.value.filter(t => isActive(t) && (!bestFor(t.id) || bestFor(t.id).completed === false)))
const doing = computed(() => tasks.value.filter(t => isActive(t) && bestFor(t.id) && bestFor(t.id).completed !== false))
const upcoming = computed(() => tasks.value.filter(t => taskState(t, now.value) === 'upcoming'))
const closed = computed(() => tasks.value.filter(t => taskState(t, now.value) === 'closed'))
</script>

<template>
  <div>
    <PageHeading title="我的任务" art="notes">
      <span v-if="!loading">待完成 {{ pending.length }} 项　·　即将开始 {{ upcoming.length }} 项</span>
      <template #action><n-button type="primary" secondary @click="router.push('/practice')">自由练习 →</n-button></template>
    </PageHeading>
    <n-spin :show="loading" class="kp-panel">
      <n-empty v-if="!loading && !tasks.length" description="暂时没有任务，去自由练习吧！" style="margin-block: 60px" />
      <n-tabs v-else type="line" size="large">
        <n-tab-pane name="pending" :tab="`待完成 (${pending.length})`">
          <TaskList :list="pending" :best-for="bestFor" :recs-for="recsFor" :remain="remain" active />
        </n-tab-pane>
        <n-tab-pane name="doing" :tab="`已完成 (${doing.length})`">
          <TaskList :list="doing" :best-for="bestFor" :recs-for="recsFor" :remain="remain" active />
        </n-tab-pane>
        <n-tab-pane name="upcoming" :tab="`未开始 (${upcoming.length})`">
          <TaskList :list="upcoming" :best-for="bestFor" :recs-for="recsFor" :remain="remain" />
        </n-tab-pane>
        <n-tab-pane name="closed" :tab="`已结束 (${closed.length})`">
          <TaskList :list="closed" :best-for="bestFor" :recs-for="recsFor" :remain="remain" />
        </n-tab-pane>
      </n-tabs>
    </n-spin>
  </div>
</template>

<script>
import { gameSummary,goals } from '../lib/gameTasks'
// 内联子组件：任务卡片列表
import { speedLabel, targetLabel } from '../lib/ranking'
import { gradeLabel, preferRecord } from '../lib/taskGrade'
import { defineComponent, h } from 'vue'
import { NCard as Card, NTag as Tag, NButton as Btn, NEmpty as Empty } from 'naive-ui'
import { RouterLink } from 'vue-router'

const TaskList = defineComponent({
  props: { list: Array, bestFor: Function, recsFor: Function, remain: Function, active: Boolean },
  setup(props) {
    return () => !props.list.length
      ? h(Empty, { description: '这里空空如也' })
      : props.list.map(t => {
        const best = props.bestFor(t.id)
        const n = props.recsFor(t.id).length
        return h(Card, { key: t.id, size: 'small', class: 'assignment' }, () =>
          h('div', { style: 'display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px' }, [
            h('div', [
              h('div', { style: 'font-weight:700;font-size:16px' }, [
                t.title + ' ',
                h(Tag, { size: 'tiny', round: true }, () => t.game_config ? gameSummary(t.game_config) : `${Math.round(t.duration_sec / 60)} 分钟 · 满分 ${targetLabel(t.target_cpm,t.texts?.lang || best?.lang)}`),
              ]),
              h('div', { class: 'task-details' }, [
                h('span', t.game_config ? t.game_config.title+' · '+goals(t.game_config) : '文稿：' + (t.texts?.title || '—')),
                h('span', props.remain(t)),
                h('span', `已提交 ${n} 次`),
              ]),
              t.note ? h('div', { class: 'task-note' }, t.note) : null,
              best ? h('div', { style: 'font-size:14px;margin-top:6px;color:var(--kp-primary);font-weight:600' },
                t.game_config?gradeLabel(best)+' · 准确率 '+best.accuracy+'%':`任务成绩：${gradeLabel(best)} · ${speedLabel(best)} · ${best.accuracy}%`) : null,
            ]),
            props.active && (t.allow_retry || n === 0)
              ? h(RouterLink, { to: `/tasks/${t.id}/run` }, () => h(Btn, { type: 'primary', size: 'small' }, () => t.game_config?(n?'再挑战':'开始游戏'):n ? '再练一次' : '开始任务'))
              : null,
          ]))
      })
  },
})
export default { components: { TaskList } }
</script>
