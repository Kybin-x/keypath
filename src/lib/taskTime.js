import { supabase } from './supabase'

export async function serverClock() {
  const { data, error } = await supabase.rpc('fn_task_now')
  const time = Date.parse(data)
  if (error || !Number.isFinite(time)) throw error || new Error('无法校准任务时间')
  const base = performance.now()
  return () => time + performance.now() - base
}

export function taskState(task, now) {
  if (!task || task.status !== 'open' || !(now < Date.parse(task.deadline))) return 'closed'
  return now >= Date.parse(task.start_at) ? 'active' : 'upcoming'
}
