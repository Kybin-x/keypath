<script setup>
import { computed, onMounted, ref } from 'vue'
import { NCard, NButton } from 'naive-ui'
import { games } from '../data/games'
import { useUserStore } from '../stores/user'
import { supabase } from '../lib/supabase'

const user = useUserStore()
const skill = ref('全部')
const filters = ['全部', ...new Set(games.map(g => g.skill))]
const visible = computed(() => games.filter(g => skill.value === '全部' || g.skill === skill.value))
const best = ref({})
onMounted(async () => {
  if (!user.isLogin) return
  const { data } = await supabase.from('practice_logs').select('game,score').eq('user_id', user.user.id)
    .eq('kind', 'game').order('created_at', { ascending: false }).limit(100)
  for (const row of data || []) best.value[row.game] = Math.max(best.value[row.game] || 0, row.score)
})
</script>

<template>
  <div class="games">
    <header class="kp-heading">
      <h2>🎮 打字游戏</h2>
      <n-button secondary type="primary" @click="$router.push('/leaderboard?board=game')">游戏排行 ↗</n-button>
    </header>
    <div class="filters">
      <button v-for="f in filters" :key="f" :aria-pressed="skill === f" @click="skill = f">{{ f }}</button>
      <span>{{ user.isLogin ? '个人最佳取最近 100 局' : '登录后可保存游戏成绩' }}</span>
    </div>
    <div class="catalog">
      <router-link v-for="g in visible" :key="g.id" :to="'/games/' + g.id" :style="{ '--ink': g.color }">
        <n-card class="game-card" content-style="padding:0" hoverable>
          <div class="art">
            <span class="badge">{{ g.skill }}</span>
            <strong v-if="g.fresh">新游戏</strong>
            <div class="icon">{{ g.icon }}</div>
          </div>
          <div class="copy">
            <h3>{{ g.name }}</h3>
            <p>{{ g.desc }}</p>
            <footer><span>{{ best[g.id] != null ? '个人最佳 ' + best[g.id] + ' 分' : '' }}</span>去挑战 →</footer>
          </div>
        </n-card>
      </router-link>
    </div>
  </div>
</template>

<style scoped>
.games { container-type: inline-size; }
a { text-decoration: none; }
.filters { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 18px; }
.filters button { border-radius: 9px; background: var(--kp-surface); color: inherit; font: inherit; border: 1px solid var(--kp-line); padding: 6px 16px; cursor: pointer; }
.filters button[aria-pressed=true] { background: var(--kp-primary); color: white; }
.filters span { margin-left: auto; opacity: .72; font-size: 13px; }
.catalog { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 18px; }
.game-card { height: 100%; overflow: hidden; transition: transform .2s; }
a:hover .game-card { transform: translateY(-3px); border-color: var(--ink); }
.game-card :deep(.n-card__content) { display: flex; flex-direction: column; padding: 0; }
.art { position: relative; padding: 24px 0 16px; text-align: center; background: radial-gradient(circle, color-mix(in srgb,var(--ink) 16%, transparent) 1px, transparent 1.4px) 0 0 / 14px 14px, linear-gradient(125deg,color-mix(in srgb,var(--ink) 17%, transparent),color-mix(in srgb,var(--ink) 6%, transparent)); }
.icon { font-size: 52px; line-height: 1.4; filter: drop-shadow(0 5px 4px #0002); }
.badge, strong { position: absolute; top: 10px; font-size: 12px; padding: 2px 8px; border-radius: 6px; }
.badge { left: 10px; background: var(--kp-surface); }
strong { right: 10px; color: white; background: var(--ink); }
.copy { display: flex; flex: 1; flex-direction: column; padding: 15px 18px; }
h3, p { margin: 0; }
p { flex: 1; margin: 6px 0 16px; font-size: 13px; opacity: .72; }
footer { display: flex; align-items: center; justify-content: space-between; color: color-mix(in srgb, var(--ink) 75%, var(--kp-text)); font-weight: 600; }
footer span { font-size: 12px; }
@container (max-width: 940px) { .catalog { grid-template-columns: repeat(3,minmax(0,1fr)); } }
@container (max-width: 680px) { .catalog { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; } .filters span { width: 100%; } }
@container (max-width: 440px) { .catalog { grid-template-columns: 1fr; } .filters button { padding: 5px 9px; } }
</style>
