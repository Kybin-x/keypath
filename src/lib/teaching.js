export function matches(query, ...fields) {
  const term = query.trim().toLowerCase()
  return !term || fields.some(value => String(value ?? '').toLowerCase().includes(term))
}

// 按班级一次汇总，避免每个班分别遍历全校练习、成绩和打卡记录。
export function summarizeClasses(classes, students, records, logs, checked) {
  const stats = new Map(classes.map(c => [c.id, { count: 0, checkedToday: 0, speed: 0, accuracy: 0, samples: 0 }]))
  const byStudent = new Map()
  for (const s of students) {
    const group = stats.get(s.class_id)
    if (!group) continue
    group.count++
    if (checked.has(s.id)) group.checkedToday++
    byStudent.set(s.id, group)
  }
  function add(id, entry) {
    const group = byStudent.get(id)
    if (!group) return
    group.speed += Number(entry.cpm) || 0
    group.accuracy += Number(entry.accuracy) || 0
    group.samples++
  }
  for (const r of records) if (r.completed !== false) add(r.student_id, r)
  for (const l of logs) add(l.user_id, l)
  return classes.map(c => {
    const { count, checkedToday, speed, accuracy, samples } = stats.get(c.id)
    return {
      ...c, count, checkedToday, checkRate: count ? checkedToday / count : 0,
      avgCpm: samples ? Math.round(speed / samples) : null,
      avgAcc: samples ? (accuracy / samples).toFixed(1) : null,
    }
  })
}

// 重复提交只计一次完成人数，未完成记录仍计入提交次数。
export function taskProgress(assignments, records) {
  const tasks = new Map()
  function get(id) {
    if (!tasks.has(id)) tasks.set(id, { assigned: new Set(), finished: new Set(), submissions: 0 })
    return tasks.get(id)
  }
  for (const a of assignments) get(a.task_id).assigned.add(a.student_id)
  for (const r of records) {
    const t = get(r.task_id)
    t.submissions++
    if (r.completed !== false && t.assigned.has(r.student_id)) t.finished.add(r.student_id)
  }
  return Object.fromEntries([...tasks].map(([id, t]) => [id, {
    total: t.assigned.size, done: t.finished.size, submissions: t.submissions,
  }]))
}
