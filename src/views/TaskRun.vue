<script setup>
import GameTaskRun from '../components/GameTaskRun.vue'
import { gameSummary,goals,winLabel,scoringHint } from '../lib/gameTasks'
import { checkedText, taskRecordLanguage } from '../lib/textLanguage'
import { speedLabel, targetLabel } from '../lib/ranking'
// 任务执行页：文稿预览 → 计时练习 → 提交成绩 + 对比；练习中通过授权接口更新教师大屏
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NCard, NButton, NSpin, NSpace, NTag, useMessage } from 'naive-ui'
import { supabase } from '../lib/supabase'
import { useUserStore } from '../stores/user'
import { saveTaskRecord } from '../lib/records'
import { gradeLabel } from '../lib/taskGrade'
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
    await refreshTask()
    const { data: recs, error: recError } = await supabase.from('task_records').select('*').eq('task_id', taskId)
      .eq('student_id', studentId).order('submitted_at', { ascending: false }).limit(1)
    if (recError) throw recError
    lastRec.value = taskRecordLanguage(recs?.[0],text.value?.lang) || null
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

// 通过带会话凭证的 API 获取任务变更，沿用同一套数据权限。
let taskPoll = null
let disposed = false
let request = 0
let deadlineTimer
const starting = ref(false)
const blocked = ref('')
function stopTyping() {
  if (phase.value !== 'typing') return
  if(task.value?.game_config){phase.value='preview';return}
  if (engine.value?.stats()?.typedChars) engine.value.finish()
  else phase.value = 'preview'
}
function lockTask(reason) {
  blocked.value = reason
  stopTyping()
  text.value = null
}
async function refreshTask(id = null) {
  const seq = ++request
  const { data, error } = await supabase.rpc('fn_task_window', { p_task_id: taskId, p_attempt_id: id })
  if (disposed || seq !== request) return false
  if (error || !data?.task) {
    if (error?.code === 'P0001') lockTask(error.message)
    throw error || new Error('无法确认任务时间')
  }
  const next = data.task
  const previous = task.value
  task.value = next
  clearTimeout(deadlineTimer)
  const left = Date.parse(next.deadline) - Date.parse(data.now)
  if (!data.available || !(left > 0)) {
    lockTask(next.status === 'open' && Date.parse(data.now) < Date.parse(next.start_at) ? '任务尚未开始' : '任务已结束')
    return false
  }
  if (left < 2147483647) deadlineTimer = setTimeout(() => lockTask('任务已截止'), left)
  blocked.value = ''
  if (previous && next.duration_sec !== previous.duration_sec && phase.value === 'typing') {
    message.info(`教师已将练习时长调整为 ${Math.round(next.duration_sec / 60)} 分钟`)
  }
  if(next.game_config){
    if(!text.value){
      const {data:row,error}=await supabase.from('task_game_materials').select('material').eq('task_id',taskId).single()
      if(disposed || seq!==request || blocked.value)return false
      if(error || !row?.material)throw Error('无法读取指定的游戏资料')
      text.value=row.material
    }
    return true
  }
  if (!text.value || previous?.text_id !== next.text_id) {
    const { data: tx, error: textError } = await supabase.from('texts').select('*').eq('id', next.text_id).single()
    if (disposed || seq !== request || blocked.value) return false
    if (textError) throw textError
    text.value = checkedText(tx)
  }
  return !!text.value
}
function subscribeTask() {
  if (!disposed) taskPoll = setInterval(() => {
    if (!starting.value && phase.value !== 'result') refreshTask().catch(() => {})
  }, 5000)
}

// 学生仅能写入自己的进度，教师仅能读取自己任务的大屏。
let lastSend = 0
let progressQueue = Promise.resolve()
function onPauseChange(s, paused) {
  lastSend = Date.now()
  broadcast(s, false, paused)
}
function broadcast(s, done, paused = false) {
  const row = { task_id: taskId, student_id: studentId,
    payload: { abandoned:s.abandoned,game_score:s.game_score??s.gameScore,game_won:s.game_won,
      cpm: s.cpm??0, wpm: s.wpm??0, accuracy: s.accuracy??0, errors: s.errors??0,
      chars: s.correctChars, paused, done: done && lastRec.value?.completed !== false,
      incomplete: done && lastRec.value?.completed === false, score: done ? lastRec.value?.score : null }, updated_at: new Date().toISOString() }
  // 保持顺序，避免较早的进行中请求覆盖最后的完成状态。
  progressQueue = progressQueue.then(async () => {
    await supabase.from('task_live_progress').upsert(row, { onConflict: 'task_id,student_id' })
  }).catch(() => {})
}
function onProgress(s) {
  const now = Date.now()
  if (now - lastSend < 2000) return
  lastSend = now
  broadcast(s, false)
}
function abandonGame() {
  if (phase.value !== 'typing' || !task.value?.game_config) return
  broadcast({abandoned:true},false)
  phase.value='preview'
}
onBeforeUnmount(() => {
  abandonGame()
  disposed = true
  clearInterval(taskPoll)
  clearTimeout(deadlineTimer)
})

async function startAttempt() {
  if (starting.value || loading.value || loadError.value || ['saving','error'].includes(saveStatus.value)) return
  if (lastRec.value && !task.value.allow_retry) return message.warning('该任务不允许重复提交')
  starting.value = true
  try {
    const id = crypto.randomUUID()
    if (!await refreshTask(id)) return message.warning(blocked.value || '任务暂不可用')
    attemptId = id
  } catch (e) { message.error(e.message); return }
  finally { starting.value = false }
  if(task.value.game_config)broadcast({gameScore:0},false)
  attemptLang = task.value.game_config?.lang || text.value?.lang || ''
  comparison.value = lastRec.value && lastRec.value.completed !== false ? { cpm: Number(lastRec.value.cpm), wpm: Number(lastRec.value.wpm), accuracy: Number(lastRec.value.accuracy) } : null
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
    broadcast({ ...result.value, ...record }, true)
    if(record.game_score!=null)message.success('游戏成绩已提交')
    else if (record.completed === false) message.warning('未练满规定时长，本次不计分')
    else message.success('成绩已提交')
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
      <div v-if="phase === 'preview'" style="max-width: 880px; margin: 0 auto">
        <n-card>
          <h2 class="kp-task-title"><img src="/brand/tasks.webp" alt="" width="42">{{ task.title }}</h2>
          <n-space style="margin-bottom: 12px">
            <n-tag round type="info" v-if="task.game_config">{{gameSummary(task.game_config)}}</n-tag>
            <template v-else>
            <n-tag round type="info">时长 {{ Math.round(task.duration_sec / 60) }} 分钟</n-tag>
            <n-tag round>满分 {{ targetLabel(task.target_cpm,text?.lang) }} · 准确率 100%</n-tag>
            <n-tag round>{{ task.allow_pause ? '允许暂停，截止时间不变' : '不可暂停' }}</n-tag>
            </template>
            <n-tag round>开始 {{ new Date(task.start_at).toLocaleString('zh-CN') }}</n-tag>
            <n-tag round type="warning">截止 {{ new Date(task.deadline).toLocaleString('zh-CN') }}</n-tag>
            <n-tag round>{{ task.allow_retry ? (task.score_rule === 'best' ? '可重复 · 取最高分' : task.game_config?'可重复 · 取最后一次达标':'可重复 · 取最后一次') : '仅可提交一次' }}</n-tag>
          </n-space>
          <div v-if="task.game_config" class="game-summary">
            <img :src="'/art/'+task.game_config.id+'.webp'" alt="">
            <div><strong>{{task.game_config.title}}</strong>
              <p>达标要求　{{goals(task.game_config)}}</p>
              <small>{{scoringHint(task.game_config)}}<br>游戏结束后自动提交。请在截止前完成挑战，退出本次不会计分。</small>
            </div>
          </div>
          <p v-else style="border-left:3px solid var(--kp-primary);background:var(--kp-subtle);padding:10px 14px">未练满规定时长或暂停到截止，本次记为未完成，不计分。</p>
          <p v-if="task.note" style="opacity:.75">{{ task.note }}</p>
          <p v-if="blocked" role="status">{{ blocked }}</p>
          <n-card v-if="text && !blocked && !task.game_config" size="small" title="文稿预览" style="margin: 12px 0">
            <div v-protect-copy class="task-passage" style="max-height: clamp(160px, 30vh, 360px); overflow: auto; overflow-wrap: anywhere; white-space: pre-wrap; line-height: 2; padding: 6px; font-size: 16px">{{ text.content }}</div>
          </n-card>
          <div v-if="lastRec" style="font-size: 14px; margin-bottom: 12px">
            上次记录：{{ gradeLabel(lastRec) }} · <b v-if="!task.game_config">{{ speedLabel(lastRec) }}</b> · 准确率 {{ lastRec.accuracy }}%
          </div>
          <n-space justify="center">
            <n-button type="primary" size="large" :loading="starting" :disabled="!text || !!blocked || !!loadError || (!!lastRec && !task.allow_retry)" @click="startAttempt">{{task.game_config?'开始挑战':'开始练习 ⏱'}}</n-button>
            <n-button size="large" @click="router.push('/tasks')">返回</n-button>
          </n-space>
        </n-card>
      </div>

      <!-- 打字 -->
      <GameTaskRun v-else-if="phase==='typing' && task.game_config" :config="task.game_config" :material="text"
        @finish="onFinish" @progress="onProgress" @exit="abandonGame"/>
      <div v-else-if="phase === 'typing'">
        <n-space justify="space-between" align="center" style="margin-bottom: 12px">
          <h2 style="margin:0">{{ task.title }}</h2>
          <n-button size="small" @click="phase = 'preview'">放弃本次</n-button>
        </n-space>
        <TypingEngine ref="engine" :allow-pause="task.allow_pause === true" @pause-change="onPauseChange" :text="text.content" :duration-sec="task.duration_sec" prevent-paste :loop="true" :show-pinyin="task.show_pinyin !== false" @finish="onFinish" @progress="onProgress" />
      </div>

      <!-- 结果 -->
      <n-card v-else-if="task.game_config" class="game-end">
        <img :src="saveStatus==='saved' && lastRec.completed?'/brand/champion.webp':'/art/'+task.game_config.id+'.webp'" alt="">
        <h2>{{saveStatus==='saved'?(lastRec.completed?'挑战达标！':'本次未达标'):saveStatus==='error'?'提交失败':'正在提交…'}}</h2>
        <h3>{{result.gameScore}} 分　·　准确率 {{result.accuracy}}%　·　{{result.durationSec}} 秒</h3>
        <p>目标　{{goals(task.game_config)}}</p>
        <p v-if="task.game_config.requireWin && !result.gameWon">还需{{winLabel(task.game_config)}}</p>
        <p v-if="saveError" role="alert">{{saveError}}，成绩已暂存在本机。</p>
        <n-space justify="center">
          <n-button v-if="saveStatus==='error'" type="primary" @click="submitResult">重新提交</n-button>
          <n-button v-if="saveStatus==='saved' && task.allow_retry && !blocked" :loading="starting" type="primary" @click="startAttempt">再挑战一次</n-button>
          <n-button :disabled="saveStatus==='saving'" @click="router.push('/tasks')">返回我的任务</n-button>
        </n-space>
      </n-card>
      <div v-else style="max-width: 560px; margin: 30px auto">
        <ResultCard :record="saveStatus === 'saved' ? lastRec : null" :result="result" :unlocked="unlocked" :saved="saveStatus === 'saved'"
          :save-status="saveStatus" :save-error="saveError" :retry-allowed="task.allow_retry && !blocked" :compare="comparison"
          @resubmit="submitResult" @retry="startAttempt" @close="router.push('/tasks')" />
      </div>
    </template>
  </n-spin>
</template>
<style scoped>
.game-summary{display:flex;gap:18px;align-items:center;flex-wrap:wrap;padding:16px;border-radius:16px;background:var(--kp-subtle)}
.game-summary img{width:176px;aspect-ratio:2;object-fit:cover;border-radius:12px}
.game-summary strong,.game-end h2{color:var(--kp-primary)}
.game-summary small{color:var(--kp-muted)}
.game-end{max-width:600px;margin:30px auto;text-align:center}
.game-end img{max-height:165px;max-width:100%;border-radius:20px}
</style>
