import { typingSpeed } from './typingStats'
import { TASK_LIVE_PROTOCOL } from './version'

export function acceptProgress(student, payload, now = Date.now()) {
  if (!student || !payload || typeof payload.attemptId !== 'string') return false
  if (payload.protocol !== TASK_LIVE_PROTOCOL) return false
  if (!['typing', 'saving', 'saved', 'error', 'abandoned'].includes(payload.state)) return false
  for (const key of ['chars', 'typedChars', 'elapsedSec', 'idleSec', 'accuracy', 'errors', 'attemptStartedAt', 'sequence']) {
    if (!Number.isFinite(payload[key]) || payload[key] < 0) return false
  }
  if (payload.chars > payload.typedChars || payload.accuracy > 100) return false
  if (student.attemptId === payload.attemptId) {
    if (payload.sequence <= student.sequence) return false
    if (student.state === 'saved' && payload.state !== 'saved') return false
  } else if (student.attemptStartedAt && payload.attemptStartedAt <= student.attemptStartedAt) return false
  Object.assign(student, {
    needsRefresh: false,
    attemptId: payload.attemptId, attemptStartedAt: payload.attemptStartedAt,
    sequence: payload.sequence, state: payload.state,
    chars: payload.chars, typedChars: payload.typedChars, elapsedSec: payload.elapsedSec,
    idleSec: payload.idleSec, accuracy: payload.accuracy, errors: payload.errors, lastTs: now,
  })
  return true
}

export function liveStudent(student, now, durationSec) {
  const s = { ...student }
  if (s.needsRefresh) return { ...s, cpm: 0, wpm: 0, accuracy: 0, started: false, done: false, typing: false }
  const age = Math.max(0, (now - (s.lastTs || now)) / 1000)
  // 最终成绩只能来自数据库，广播中的 done/cpm 都不是保存凭据。
  if (s.record && (!s.attemptId || s.savedAttempt || s.state === 'abandoned')) {
    return { ...s, cpm: Math.round(s.record.cpm), wpm: Math.round(s.record.wpm),
      accuracy: Number(s.record.accuracy), errors: s.record.errors, started: true, done: true, typing: false }
  }
  const typing = s.state === 'typing'
  const elapsed = (s.elapsedSec || 0) + (typing ? age : 0)
  const speed = typingSpeed(s.chars || 0, durationSec > 0 ? Math.min(elapsed, Math.max(durationSec, s.elapsedSec || 0)) : elapsed)
  return { ...s, ...speed, cpm: s.state === 'abandoned' ? 0 : speed.cpm,
    started: (s.typedChars || 0) > 0, done: false, typing,
    pending: ['saving', 'saved'].includes(s.state), saveFailed: s.state === 'error',
    idle: typing && ((s.idleSec || 0) + age >= 8 || age >= 8) || s.state === 'abandoned',
  }
}

export function selectTaskRecord(current, next, rule) {
  if (!current) return next
  return (rule === 'best' ? Number(next.cpm) > Number(current.cpm)
    : new Date(next.submitted_at) > new Date(current.submitted_at)) ? next : current
}
