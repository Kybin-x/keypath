import { fetchAllRows } from './pagination'

export async function readAssignments(db, taskId) {
  const rows = await fetchAllRows(() => db.from('task_students')
    .select('student_id').eq('task_id', taskId).order('student_id'))
  return new Set(rows.map(row => row.student_id))
}

// 只更新指派差集。先增后删，重试时重新读取，避免全班被清空或重复指派。
export async function syncAssignments(db, taskId, targetIds) {
  const current = await readAssignments(db, taskId)
  const missing = [...targetIds].filter(id => !current.has(id))
  const removed = [...current].filter(id => !targetIds.has(id))
  if (missing.length) {
    const { error } = await db.from('task_students').insert(missing.map(student_id => ({ task_id: taskId, student_id })))
    if (error) throw error
  }
  // 限制每条删除请求的 URL 长度。
  for (let i = 0; i < removed.length; i += 80) {
    const { error } = await db.from('task_students').delete().eq('task_id', taskId).in('student_id', removed.slice(i, i + 80))
    if (error) throw error
  }
}
