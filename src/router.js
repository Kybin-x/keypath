import { createRouter, createWebHashHistory } from 'vue-router'
import { useUserStore } from './stores/user'
import { sessionToken } from './lib/session'

import { duelCodes } from './lib/duel'
import { gameSettings } from './lib/gameConfig'
import { supabase } from './lib/supabase'

// 进入游戏时获取本局配置，断网时可用默认值继续练习。
function configuredGame(id, component) {
  return {
    path: '/games/' + id, component, props: route => ({ settings: route.meta.settings, ...(duelCodes[id] ? { game:id } : {}) }),
    async beforeEnter(to) {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 4000)
      try {
        const { data } = await supabase.from('app_config').select('value').eq('key', 'game_config')
          .abortSignal(controller.signal).maybeSingle()
        to.meta.settings = gameSettings(id, data?.value)
      } catch { to.meta.settings = gameSettings(id) }
      finally { clearTimeout(timeout) }
    },
  }
}

const routes = [
  { path: '/', component: () => import('./views/Home.vue') },
  { path: '/login', component: () => import('./views/Login.vue') },
  { path: '/practice', component: () => import('./views/Practice.vue') },
  { path: '/games', component: () => import('./views/Games.vue') },
  ...Object.keys(duelCodes).map(id => configuredGame(id, () => import('./views/games/DuelArena.vue'))),
  configuredGame('reef', () => import('./views/games/PearlDive.vue')),
  configuredGame('garden', () => import('./views/games/GlowGarden.vue')),
  configuredGame('orbit', () => import('./views/games/StarOrbit.vue')),
  configuredGame('space', () => import('./views/games/SpaceType.vue')),
  configuredGame('crush', () => import('./views/games/WordCrush.vue')),
  configuredGame('race', () => import('./views/games/TypeRace.vue')),
  configuredGame('bomb', () => import('./views/games/BombType.vue')),
  configuredGame('quest', () => import('./views/games/TypeQuest.vue')),
  configuredGame('mole', () => import('./views/games/MoleType.vue')),
  { path: '/tasks', component: () => import('./views/Tasks.vue'), meta: { auth: true } },
  { path: '/tasks/:id/run', component: () => import('./views/TaskRun.vue'), meta: { auth: true } },
  { path: '/leaderboard', component: () => import('./views/Leaderboard.vue') },
  { path: '/profile', component: () => import('./views/Profile.vue'), meta: { auth: true } },
  { path: '/admin', component: () => import('./views/Admin.vue'), meta: { teacher: true } },
  { path: '/admin/live/:id', component: () => import('./views/AdminTaskLive.vue'), meta: { teacher: true } },
]

const router = createRouter({ history: createWebHashHistory(), routes })

router.beforeEach((to) => {
  const u = useUserStore()
  if (to.meta.auth && (!u.isLogin || !sessionToken())) return '/login'
  if (to.meta.teacher && (!u.isTeacher || !sessionToken())) return '/login'
})

export default router
