import { compareRun, eligible, speedOf } from './ranking'
import { localDay } from './records'

// 按本地自然日比较最近两周，空白日期不计为 0 分。
export function studentProgress(logs, tasks, checkins, now) {
  const day = offset => {
    const d = new Date(now)
    d.setDate(d.getDate() + offset)
    return localDay(d)
  }
  const today = day(0)
  const calendar = new Set(checkins.map(c => c.day))
  let streak = 0
  const base = calendar.has(today) ? 0 : -1
  while (calendar.has(day(base - streak))) streak++
  const days = Array.from({ length:14 }, (_,i) => ({ date:day(i-13), seconds:0, count:0, accuracy:0 }))
  const dates = new Map(days.map(d => [d.date,d]))
  const best = { zh:null, en:null }
  let todayCount = 0
  function add(r, date, task) {
    const key = localDay(new Date(date))
    if (key === today && (task || r.cpm > 0 || r.score > 0)) todayCount++
    if (!task && r.kind !== 'practice') return
    const entry = { speed:speedOf(r), accuracy:Number(r.accuracy), date:key, time:new Date(date).getTime() }
    if (!Number.isFinite(entry.time) || entry.time > Number(now) || r.cpm > 600 || r.ended_paused) return
    if (['zh','en'].includes(r.lang) && eligible(r) && (!best[r.lang] || compareRun(entry,best[r.lang]) < 0)) {
      best[r.lang] = entry
    }
    const d = dates.get(key)
    if (!d) return
    d.seconds += Number(r.duration_sec) || 0
    d.accuracy += Number(r.accuracy) || 0
    d.count++
  }
  for (const r of logs) add(r,r.created_at,false)
  for (const r of tasks) if (r.completed === true) add(r,r.submitted_at,true)
  const week = days.slice(7)
  const sum = (arr, field) => arr.reduce((n, d) => n + d[field],0)
  const seconds = sum(week,'seconds')
  const previous = sum(days.slice(0,7),'seconds')
  const count = sum(week,'count')
  return { today:todayCount, count:logs.length, streak, week, seconds, previous, best,
    accuracy: count ? (sum(week,'accuracy') / count).toFixed(1) : null }
}

export function studentBadges(items, unlocked, best) {
  const definitions = new Map(items.map(a => [a.id,a]))
  const earned = [...unlocked].sort((a,b) => Date.parse(b.unlocked_at) - Date.parse(a.unlocked_at))
    .map(r => definitions.get(r.achievement_id)).filter(Boolean)
  const targets = items.filter(a => !a.hidden && !earned.includes(a) && ['cpm','wpm'].includes(a.rule_type) && a.threshold > 0)
    .map(a => {
      const unit = a.rule_type === 'cpm' ? '字/分' : 'WPM'
      const speed = best[a.rule_type === 'cpm' ? 'zh' : 'en']?.speed || 0
      return { ...a, unit, speed, fraction:speed / a.threshold }
    }).filter(a => a.fraction < 1)
    .sort((a,b) => b.fraction - a.fraction || a.threshold - b.threshold)
  return { earned, next: targets[0], total: items.length }
}
