import { hasInjectionContext, inject, onMounted, watch } from 'vue'

export const assignmentKey=Symbol('game-assignment')
// 无尽模式完成目标后直接结算，避免学生为结束游戏故意输掉生命。
export function hitAccuracy(hits, misses) {
  return hits + misses ? Math.round(hits / (hits + misses) * 1000) / 10 : 100
}
export function reachedGoal(assignment, score, hits, misses) {
  return !!assignment && score >= assignment.config.minScore &&
    hitAccuracy(hits, misses) >= assignment.config.minAccuracy
}

// 只有由任务页挂载的实例收到锁定的题库和结算回调。普通游戏和联机房间不受影响。
export function useGameAssignment(start,score){
  const assignment=hasInjectionContext()?inject(assignmentKey,null):null
  if(assignment && start){
    onMounted(()=>start(assignment.config,assignment.material))
    if(score) watch(score,value=>assignment.progress(value))
  }
  return assignment
}
