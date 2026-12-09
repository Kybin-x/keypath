<script setup>
// 任务执行页：文稿预览 → 计时练习 → 提交成绩 + 对比；练习中向教师大屏实时广播
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NCard, NButton, NSpin, NSpace, NTag, useMessage } from 'naive-ui'
import { supabase } from '../lib/supabase'
import { useUserStore } from '../stores/user'
import { saveTaskRecord } from '../lib/records'
import TypingEngine from '../components/TypingEngine.vue'
import ResultCard from '../components/ResultCard.vue'
import { vProtectCopy } from '../lib/protectCopy'

const route = useRoute()
const router = useRouter()
const message = useMessage()
const user = useUserStore()

const loading = ref(true)
const loadError = ref('')
const task = ref(null)
const text = ref(null)
const phase = ref('preview')   // preview | typing | result
const result = ref(null)
const unlocked = ref([])
const lastRec = ref(null)
const engine = ref(null)
const taskId = route.params.id
const studentId = user.user.id
const pendingKey = `keypath_pending_task:${studentId}:${taskId}`
const saveStatus = ref('')
const saveError = ref('')
const comparison = ref(null)
let attemptId = null
let attemptLang = ''

function cachePending() {
  try {
    localStorage.setItem(pendingKey, JSON.stringify({ id: attemptId, result: result.value, lang: attemptLang }))
  } catch { message.warning('浏览器无法备份成绩；提交成功前请勿关闭页面') }
}

onMounted(async () => {
  try {
    const { data: t, error } = await supabase.from('tasks').select('*').eq('id', taskId).single()
    if (error) throw error
    task.value = t
    if (t?.text_id) {
      const { data: tx, error: textError } = await supabase.from('texts').select('*').eq('id', t.text_id).single()
      if (textError) throw textError
      text.value = tx
    }
    const { data: recs, error: recError } = await supabase.from('task_records').select('*').eq('task_id', taskId)
      .eq('student_id', studentId).order('submitted_at', { ascending: false }).limit(1)
    if (recError) throw recError
    lastRec.value = recs?.[0] || null
    subscribeTask()
    let pending
    try { pending = JSON.parse(localStorage.getItem(pendingKey) || 'null') } catch { /* 忽略损坏的备份 */ }
    if (pending?.id && pending.result) {
      attemptId = pending.id; attemptLang = pending.lang || ''
      result.value = pending.result; phase.value = 'result'
      await submitResult()
    }
  } catch (e) { loadError.value = e.message; message.error('加载任务失败：' + e.message) }
  finally { loading.value = false }
})

// ---- 订阅任务变更：教师修改时长/状态时学生端实时响应 ----
let taskChannel = null
function subscribeTask() {
  taskChannel = supabase
    .channel(`task-meta-${route.params.id}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tasks', filter: `id=eq.${route.params.id}` },
      (payload) => {
        if (!payload.new || !task.value) return
        const next = payload.new
        const durChanged = next.duration_sec !== task.value.duration_sec
        const statusChanged = next.status !== task.value.status
        // 先更新本地 task（TypingEngine 的 durationSec prop 随之变化）
        task.value = { ...task.value, ...next }
        if (durChanged && phase.value === 'typing') {
          const min = Math.round(next.duration_sec / 60)
          message.info(`⏱ 教师已将练习时长调整为 ${min} 分钟`, { duration: 5000 })
        }
        if (statusChanged && next.status === 'closed' && phase.value === 'typing') {
          message.warning('任务已被关闭，正在自动提交本次成绩…', { duration: 5000 })
          engine.value?.finish()
        }
      })
    .subscribe()
}

// ---- 实时大屏广播：学生练习中每秒向 task-live 频道发送一次成绩 ----
let liveChannel = null
let lastSend = 0
function ensureChannel() {
  if (liveChannel) return
  liveChannel = supabase.channel(`task-live-${route.params.id}`)
  liveChannel.subscribe()
}
function broadcast(s, done) {
  try {
    ensureChannel()
    liveChannel?.send({
      type: 'broadcast', event: 'progress',
      payload: {
        sid: user.user.id, name: user.user.name, avatar: user.user.avatar,
        cpm: s.cpm, wpm: s.wpm, accuracy: s.accuracy, errors: s.errors,
        chars: s.correctChars, done: !!done,
      },
    })
  } catch { /* 大屏广播失败不影响练习 */ }
}
function onProgress(s) {
  const now = Date.now()
  if (now - lastSend < 1000) return
  lastSend = now
  broadcast(s, false)
}
onBeforeUnmount(() => {
  if (liveChannel) supabase.removeChannel(liveChannel)
  if (taskChannel) supabase.removeChannel(taskChannel)
})

function canStart() {
  if (!task.value || loading.value || loadError.value) return false
  const now = new Date()
  if (task.value.status !== 'open') return false
  if (new Date(task.value.start_at) > now) { message.warning('任务还未开始'); return false }
  if (new Date(task.value.deadline) < now) { message.warning('任务已截止'); return false }
  if (lastRec.value && !task.value.allow_retry) { message.warning('该任务不允许重复提交'); return false }
  return true
}

function startAttempt() {
  if (!canStart() || saveStatus.value === 'saving' || saveStatus.value === 'error') return
  attemptId = crypto.randomUUID()
  attemptLang = text.value?.lang || ''
  comparison.value = lastRec.value ? { cpm: Math.round(lastRec.value.cpm), accuracy: Number(lastRec.value.accuracy) } : null
  result.value = null; unlocked.value = []; saveStatus.value = ''; saveError.value = ''
  phase.value = 'typing'
}

async function onFinish(r) {
  if (phase.value !== 'typing') return
  result.value = r
  phase.value = 'result'
  cachePending()
  await submitResult()
}

async function submitResult() {
  if (saveStatus.value === 'saving' || saveStatus.value === 'saved') return
  saveStatus.value = 'saving'; saveError.value = ''
  try {
    const { unlocked: list, record } = await saveTaskRecord(taskId, result.value, attemptLang, { id: attemptId, studentId })
    unlocked.value = list
    lastRec.value = record
    saveStatus.value = 'saved'
    try { localStorage.removeItem(pendingKey) } catch { /* 保留备份也会以同一记录ID去重 */ }
    broadcast(result.value, true)
    message.success('成绩已提交')
  } catch (e) {
    saveStatus.value = 'error'; saveError.value = e.message || '网络连接失败'
    message.error('提交失败，请重试；本次成绩已保留')
  }
}
</script>

<template>
  <n-spin :show="loading">
    <p v-if="loadError" role="alert">加载任务失败：{{ loadError }}，请刷新重试。</p>
    <template v-if="task">
      <!-- 预览 -->
      <div v-if="phase === 'preview'" style="max-width: 720px; margin: 0 auto">
        <n-card>
          <h2 style="margin-top:0">📋 {{ task.title }}</h2>
          <n-space style="margin-bottom: 12px">
            <n-tag round type="info">时长 {{ Math.round(task.duration_sec / 60) }} 分钟</n-tag>
            <n-tag round type="warning">截止 {{ new Date(task.deadline).toLocaleString('zh-CN') }}</n-tag>
            <n-tag round>{{ task.allow_retry ? (task.score_rule === 'best' ? '可重复 · 取最高分' : '可重复 · 取最后一次') : '仅一次机会' }}</n-tag>
          </n-space>
          <p v-if="task.note" style="opacity:.75">{{ task.note }}</p>
          <n-card v-if="text" size="small" title="文稿预览" style="margin: 12px 0">
            <div v-protect-copy class="task-passage" style="max-height: 180px; overflow: auto; opacity: .8; line-height: 1.8">{{ text.content }}</div>
          </n-card>
          <div v-if="lastRec" style="font-size: 14px; margin-bottom: 12px">
            上次成绩：<b>{{ Math.round(lastRec.cpm) }} CPM</b> · 准确率 {{ lastRec.accuracy }}%
          </div>
          <n-space justify="center">
            <n-button type="primary" size="large" :disabled="!text || !!loadError" @click="startAttempt">开始练习 ⏱</n-button>
            <n-button size="large" @click="router.push('/tasks')">返回</n-button>
          </n-space>
        </n-card>
      </div>

      <!-- 打字 -->
      <div v-else-if="phase === 'typing'">
        <n-space justify="space-between" align="center" style="margin-bottom: 12px">
          <h2 style="margin:0">{{ task.title }}</h2>
          <n-button size="small" @click="phase = 'preview'">放弃本次</n-button>
        </n-space>
        <TypingEngine ref="engine" :text="text.content" :duration-sec="task.duration_sec" prevent-paste :loop="true" :show-pinyin="task.show_pinyin !== false" @finish="onFinish" @progress="onProgress" />
      </div>

      <!-- 结果 -->
      <div v-else style="max-width: 560px; margin: 30px auto">
        <ResultCard :result="result" :unlocked="unlocked" :saved="saveStatus === 'saved'"
          :save-status="saveStatus" :save-error="saveError" :retry-allowed="task.allow_retry" :compare="comparison"
          @resubmit="submitResult" @retry="startAttempt" @close="router.push('/tasks')" />
      </div>
    </template>
  </n-spin>
</template>
