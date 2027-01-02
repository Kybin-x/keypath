// 旧成绩未设置满分标准，同类记录沿用原来的速度排序。
export function compareGrade(a, b) {
  return Number(b.completed !== false) - Number(a.completed !== false)
    || Number(b.game_score ?? -1) - Number(a.game_score ?? -1)
    || Number(b.score ?? -1) - Number(a.score ?? -1)
    || Number(b.cpm) - Number(a.cpm)
    || Number(b.accuracy) - Number(a.accuracy)
    || String(a.student_id ?? a.sid ?? '').localeCompare(String(b.student_id ?? b.sid ?? ''))
}
export function preferRecord(candidate, current, rule) {
  if (!current) return true
  if ((candidate.completed === false) !== (current.completed === false)) return candidate.completed !== false
  if (rule === 'last' || (candidate.completed === false && candidate.game_score==null)) return Date.parse(candidate.submitted_at) >= Date.parse(current.submitted_at)
  return compareGrade(candidate, current) < 0
}
export function gradeLabel(r) {
  if(r.game_score!=null)return (r.completed?'已达标':'未达标')+' · '+r.game_score+' 分'
  if (r.completed === false) return '未完成'
  return r.score == null ? '未评分' : Number(r.score) + ' 分'
}
