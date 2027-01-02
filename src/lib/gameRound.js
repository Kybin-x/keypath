import { useGameAssignment } from './gameAssignment'
import { ref } from 'vue'
import { saveLog } from './records'
import { useUserStore } from '../stores/user'

export function useGameRound(game) {
  const assignment=useGameAssignment()
  const user = useUserStore()
  const state = ref('ready')
  const score = ref(0)
  const status = ref('')
  let round = 0
  function begin() {
    round++
    status.value = ''
    score.value = 0
    state.value = 'playing'
  }
  async function finish(lang, stats) {
    if (state.value !== 'playing') return
    state.value = 'over'
    if(assignment)return assignment.finish(score.value,stats)
    if (!stats.accuracy && !score.value) {
      status.value = '本局没有答对，不计入游戏记录'
      return
    }
    if (!user.isLogin) {
      status.value = '访客模式，登录后可记录成绩'
      return
    }
    const id = round
    status.value = '正在保存…'
    try {
      const { saved, unlocked } = await saveLog({ kind: 'game', game, lang, result: { ...stats, score: score.value } })
      if (id === round) status.value = saved ? ['成绩已保存', ...unlocked.map(a => a.title)].join(' · ') : '未能保存本局成绩'
    } catch {
      if (id === round) status.value = '未能保存本局成绩'
    }
  }
  return { state, score, status, begin, finish }
}
