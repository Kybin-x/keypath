<script setup>
import PageHeading from '../components/PageHeading.vue'
import { computed, onMounted, ref } from 'vue'
import { NCard, NButton } from 'naive-ui'
import { useRouter } from 'vue-router'
import { gameForCode } from '../lib/duel'
import { games } from '../data/games'
import { useUserStore } from '../stores/user'
import { supabase } from '../lib/supabase'

const user = useUserStore()
const router = useRouter()
const code = ref('')
const room = computed(()=>code.value.trim().toUpperCase())
const selected = computed(()=>gameForCode(room.value) || (/^[A-Z0-9]{4}$/.test(room.value) ? 'race' : null))
function enter() {
  if (selected.value) router.push({path:'/games/'+selected.value,query:{room:room.value}})
}
const skill = ref('全部')
const filters = ['全部', ...new Set(games.map(g => g.skill))]
const articleGames = ['quest','arcade','tug','blitz','race']
const visible = computed(() => skill.value==='文章'
  ? articleGames.map(id=>games.find(g=>g.id===id))
  : games.filter(g=>skill.value==='全部' || g.skill===skill.value || (skill.value==='同学 PK' && g.id==='race')))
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
    <PageHeading title="打字游戏" art="games">
      {{ games.length }} 款游戏，练习键位、拼写和文章输入。
      <template #action><n-button secondary type="primary" @click="$router.push('/leaderboard?board=game')">游戏排行 ↗</n-button></template>
    </PageHeading>
    <div class="filters">
      <button v-for="f in filters" :key="f" :aria-pressed="skill === f" @click="skill = f">{{ f }}</button>
      <span>{{ user.isLogin ? '个人最佳取最近 100 局' : '登录后可保存游戏成绩' }}</span>
    </div>
    <form v-if="['全部','同学 PK'].includes(skill)" @submit.prevent="enter">
      <div><h3>同学 PK</h3>选游戏开房，或输入同学分享的房间码</div>
      <div class="join">
        <input v-model="code" aria-label="房间码" maxlength="6" autocomplete="off" placeholder="4 位或 6 位房间码"/>
        <n-button attr-type="submit" type="primary" :disabled="!selected">前往对战</n-button>
      </div>
    </form>
    <div class="catalog">
      <router-link v-for="g in visible" :key="g.id" :to="{path:'/games/'+g.id,query:skill==='文章' && g.id!=='race' ? {mode:'article'} : {}}" :style="{ '--ink': g.color }">
        <n-card class="game-card" content-style="padding:0; display:flex; flex-direction:column" hoverable>
          <div class="art"><img :src="g.cover || `/art/${g.id}.webp`" alt="" />
            <span class="badge">{{ g.skill }}</span>
            <strong v-if="skill==='文章'">{{g.id==='quest'?'全文闯关':g.id==='race'?'全文竞速':'逐句对战'}}</strong>
            <strong v-else-if="g.fresh">{{g.id==='flags'?'多局对战':'支持文章'}}</strong>
          </div>
          <div class="copy">
            <h3>{{ g.name }}</h3>
            <p>{{ g.desc }}</p>
            <footer><span>{{ best[g.id] != null ? '个人最佳 ' + best[g.id] + ' 分' : '' }}</span>{{ g.skill==='同学 PK' || g.id==='race' ? '邀请同学' : '去挑战' }} →</footer>
          </div>
        </n-card>
      </router-link>
    </div>
  </div>
</template>

<style scoped>
.games { container-type: inline-size; }
a { color:inherit; display:flex; text-decoration: none; }
.filters { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 18px; }
.filters button { border-radius: 9px; background: var(--kp-surface); color: inherit; font: inherit; border: 1px solid var(--kp-line); padding: 6px 16px; cursor: pointer; }
.filters button[aria-pressed=true] { background: var(--kp-primary); color: var(--kp-on-primary); }
.filters span { margin-left: auto; opacity: .72; font-size: 13px; }
form,.join { display:flex; align-items:center; gap:10px; }
form { justify-content:space-between; flex-wrap:wrap; padding:14px 18px; background:var(--kp-surface); color:var(--kp-muted); border:1px solid var(--kp-line); border-radius:16px; margin-bottom:18px; }
form h3 { color:var(--kp-text); }
.join { max-width:100%; }
input { text-transform:uppercase; border:1px solid var(--kp-line); border-radius:9px; padding:8px 12px; min-width:0; background:var(--kp-subtle); font:inherit; color:var(--kp-text); outline-color:var(--kp-primary); }
.catalog { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
.game-card { overflow: hidden; transition: transform .2s; }
a:hover .game-card { transform: translateY(-3px); border-color: var(--ink); }
.art { position:relative; aspect-ratio: 2; overflow:hidden; background:var(--ink); }
.art img { display:block; width:100%; height:100%; object-fit:cover; transition:transform .4s; }
@media(prefers-reduced-motion:no-preference) { a:hover img { transform:scale(1.06); } }
.badge, strong { position: absolute; top: 10px; font-size: 12px; padding: 2px 8px; border-radius: 6px; }
.badge { left: 10px; background: var(--kp-surface); }
strong { right: 10px; color: white; background: var(--ink); }
.copy { display: flex; flex: 1; flex-direction: column; padding: 15px 18px; }
h3, p { margin:0; }
h3 { font-size:19px; }
p { flex: 1; margin: 6px 0 16px; font-size: 14px; color:var(--kp-muted); }
footer { display: flex; align-items: center; justify-content: space-between; color: color-mix(in srgb, var(--ink) 75%, var(--kp-text)); font-weight: 600; }
footer span { font-size: 12px; }
@container (max-width: 680px) { .catalog { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; } .filters span { width: 100%; } }
@container (max-width: 440px) { .catalog { grid-template-columns: 1fr; } .filters button { padding: 5px 9px; } }
</style>
