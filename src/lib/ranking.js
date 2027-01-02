import { compareGrade, preferRecord } from './taskGrade'

export const minPracticeSeconds = 10
export const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100
export const speedUnit = lang => lang === 'en' ? 'WPM' : 'CPM'
export function speedOf(row, lang = row.lang) {
  const cpm = Number(row.cpm)
  if (lang !== 'en') return cpm
  // 早期记录的两个速度分别取整。缺少 WPM 时按每 5 个字符一词换算。
  const wpm = Number(row.wpm)
  return wpm > 0 && wpm <= 120 && cpm > 0 && Math.abs(wpm - cpm / 5) <= 0.61 ? wpm : round2(cpm / 5)
}
export const speedLabel = row => round2(speedOf(row)) + ' ' + speedUnit(row.lang)

// 满分标准保留教师设置的 CPM，英文同时给出等值 WPM。
export function targetLabel(cpm, lang) {
  if (cpm == null) return '—'
  return lang === 'en' ? round2(cpm / 5)+' WPM（'+cpm+' CPM）' : cpm+' CPM'
}

export function eligible(row) {
  const cpm = Number(row.cpm)
  const acc = Number(row.accuracy)
  if (!(cpm > 0 && cpm <= 600 && acc > 0 && acc <= 100) || (acc === 100 && row.errors > 0)) return false
  if (row.kind === 'practice') return Number(row.duration_sec) >= minPracticeSeconds
  return !row.kind && row.completed === true && !row.ended_paused
}

// 按本地自然日计算最近 7 / 30 天及前一个等长周期，与首页一致。
export function bounds(period, now) {
  if (period === 'all') return { current:-Infinity, previous:-Infinity }
  const days = period === 'month' ? 30 : 7
  const date = new Date(now)
  date.setHours(0,0,0,0)
  const current = date.setDate(date.getDate() - days + 1)
  return { current, previous:date.setDate(date.getDate() - days) }
}
export function compareRun(a,b) {
  return b.speed - a.speed || b.accuracy - a.accuracy || b.time - a.time
}
const compare = {
  speed: compareRun,
  accuracy: (a,b) => b.accuracy - a.accuracy || compareRun(a,b),
  composite: (a,b) => b.composite - a.composite || compareRun(a,b),
  game: (a,b) => b.score - a.score || b.time - a.time,
  progress: (a,b) => b.gain - a.gain || b.speed - a.speed,
  task: (a,b) => compareGrade(a.record, b.record),
}

export function buildRanking({ users, records, board, period, lang, metric, classId, game, task, now }) {
  // 进步榜始终比较中文，不能沿用其他榜单的英文或全语言筛选。
  const track = board === 'progress' ? 'zh' : lang
  const students = new Map(users.filter(u => u.role === 'student' && (board !== 'class' || (classId && u.class_id === classId))).map(u => [u.id,u]))
  const best = new Map()
  const progress = new Map()
  const {current, previous} = bounds(period, now)
  const order = compare[board] || compare[metric]
  for (const r of records) {
    const id = r.user_id ?? r.student_id
    const user = students.get(id)
    if (!user) continue
    const time = Date.parse(r.submitted_at || r.created_at)
    if (!Number.isFinite(time) || time > now) continue
    const old = best.get(id)
    const accuracy = Number(r.accuracy)
    const score = Number(r.score)
    if (board === 'task') {
      if (!task || r.task_id !== task.id || r.completed !== true || r.ended_paused) continue
      if (preferRecord(r,old?.record,task.score_rule)) best.set(id,{user,time,record:r,score,accuracy,speed:speedOf(r)})
      continue
    }
    if (board === 'game') {
      if (r.kind !== 'game' || r.game !== game || time < current || !Number.isFinite(score) || score <= 0) continue
      const entry = { user,time,record:r,score }
      if (!old || order(entry,old) < 0) best.set(id,entry)
      continue
    }
    if (!eligible(r) || (track !== 'all' && track !== r.lang)) continue
    const speed = speedOf(r,track)
    if (board === 'progress') {
      if (time < previous) continue
      const item = progress.get(id) || {user, sum:0, count:0, before:0, samples:0}
      if (time >= current) { item.sum += speed; item.count++ }
      else { item.before += speed; item.samples++ }
      progress.set(id,item)
    } else if (time >= current) {
      // 始终选择一条真实记录，不能分别取最高速度和最高准确率。
      const entry = { user,time,record:r,speed,accuracy,composite:round2(speed*accuracy/100) }
      if (!old || order(entry,old) < 0) best.set(id,entry)
    }
  }
  for (const [id,item] of progress) {
    if (!item.count || !item.samples) continue
    const speed = round2(item.sum/item.count)
    const prior = round2(item.before/item.samples)
    const gain = round2(speed-prior)
    if (gain>0) best.set(id,{user:item.user,speed,prior,gain,count:item.count,samples:item.samples})
  }
  const rows = [...best.values()].filter(row => board !== 'task' || (row.record.score != null && row.score >= 0 && row.score <= 100))
  rows.sort((a,b) => order(a,b) || a.user.id.localeCompare(b.user.id))
  return rows
}
