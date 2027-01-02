<script setup>
import { checkRecordLanguages } from '../lib/textLanguage'
import { computed, onMounted, ref } from 'vue'
import { NButton, NSpin } from 'naive-ui'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/pagination'
import { studentBadges, studentProgress } from '../lib/studentProgress'
import AchievementBadge from './AchievementBadge.vue'

const props = defineProps({ uid:String })
const stats = ref(null)
const badges = ref(null)
const failed = ref(false)
const loading = ref(true)
const target = 3
const max = computed(() => Math.max(1,...stats.value.week.map(d => d.seconds)))
function time(seconds) {
  return seconds < 60 ? Math.round(seconds) + ' 秒' : Number((seconds / 60).toFixed(1)) + ' 分钟'
}
async function load() {
  loading.value = true
  failed.value = false
  const id = props.uid
  const metrics = 'lang,cpm,wpm,accuracy,errors,duration_sec'
  try {
    const [logs, tasks, days, defs, owned] = await Promise.all([
      fetchAllRows(() => supabase.from('practice_logs').select('kind,score,text_id,created_at,' + metrics).eq('user_id',id).order('created_at').order('id')),
      fetchAllRows(() => supabase.from('task_records').select('tasks(text_id),completed,ended_paused,submitted_at,' + metrics).eq('student_id',id).eq('completed',true).order('submitted_at').order('id')),
      fetchAllRows(() => supabase.from('checkins').select('day').eq('user_id',id).order('day')),
      supabase.from('achievements').select('id,icon,title,description,hidden,threshold,rule_type').order('sort'),
      supabase.from('user_achievements').select('achievement_id,unlocked_at').eq('user_id',id),
    ])
    const verified = await checkRecordLanguages(supabase,logs,tasks)
    stats.value = studentProgress(verified.practice,verified.submissions,days,new Date())
    badges.value = defs.error || owned.error ? null : studentBadges(defs.data,owned.data,stats.value.best)
  } catch { failed.value = true }
  finally { loading.value = false }
}
onMounted(load)
</script>

<template>
  <n-spin :show="loading">
    <div v-if="failed" class="panel" role="alert">学习数据暂时无法加载。<n-button size="small" @click="load">重试</n-button></div>
    <div v-else-if="stats" class="dashboard">
      <section class="panel records">
        <div class="heading"><b>个人最佳</b><router-link to="/profile">全部记录 →</router-link></div>
        <div class="pair">
          <div v-for="lang in ['zh','en']" :key="lang" class="speed" :class="lang">
            {{ lang === 'zh' ? '中文' : '英文' }}
            <div><strong>{{ stats.best[lang] ? stats.best[lang].speed : '—' }}</strong> {{ lang === 'zh' ? '字/分' : 'WPM' }}</div>
            <small v-if="stats.best[lang]" :title="stats.best[lang].date">准确率 {{ stats.best[lang].accuracy }}%</small>
            <small v-else>等待首条记录</small>
          </div>
        </div>
        <small>计入有效练习满 10 秒的自由练习和已完成任务。</small>
      </section>
      <section class="panel growth">
        <div class="heading"><b>近 7 天练习</b><strong>{{ time(stats.seconds) }}</strong></div>
        <div class="bars">
          <div v-for="(d,i) in stats.week" :key="d.date" :title="d.date + ' · ' + time(d.seconds) + ' · ' + d.count + ' 次'">
            <small>{{ d.seconds ? time(d.seconds).replace(' 分钟','分').replace(' 秒','秒') : '—' }}</small>
            <i :style="{height:(d.seconds ? 4 + d.seconds / max * 56 : 2)+'px'}"></i>
            <small>{{ i===6 ? '今天' : d.date.slice(5).replace('-','/') }}</small>
          </div>
        </div>
        <small>{{ stats.previous === stats.seconds ? '与前 7 天持平' : '比前 7 天' + (stats.seconds > stats.previous ? '多 ' : '少 ') + time(Math.abs(stats.seconds-stats.previous)) }}
          <template v-if="stats.accuracy"> · 平均准确率 {{ stats.accuracy }}%</template></small>
      </section>
      <section class="panel">
        <div class="heading"><b>徽章收藏</b><router-link to="/profile?tab=ach">{{ badges ? badges.earned.length + ' / ' + badges.total : '查看' }} →</router-link></div>
        <template v-if="badges">
          <div class="badges" v-if="badges.earned.length">
            <div v-for="a in badges.earned.slice(0,3)" :key="a.id" :title="a.description">
              <AchievementBadge :badge="a" :size="52"/><small>{{ a.title }}</small>
            </div>
          </div>
          <div v-else class="empty">完成练习，点亮第一枚徽章</div>
          <template v-if="badges.next">
            <small>下个目标 · {{ badges.next.title }}　{{ Math.floor(badges.next.speed) }} / {{ badges.next.threshold }} {{ badges.next.unit }}</small>
            <progress :value="badges.next.fraction" max="1" aria-label="下个速度目标"/>
          </template>
          <small v-else-if="badges.earned.length">最近解锁 · {{ badges.earned[0].title }}</small>
        </template>
        <n-button v-else size="small" @click="load">徽章读取失败，重试</n-button>
      </section>
      <section class="panel daily">
        <b>{{ stats.today >= target ? '今日目标已达成' : '今日目标' }}　{{ stats.today }} / {{ target }} 次</b>
        <progress :value="stats.today" :max="target" aria-label="今日目标"/>
        <small>含有效练习、游戏和已完成任务</small>
        <span>连续打卡 <b>{{ stats.streak }} 天</b></span>
        <span>练习与游戏 <b>{{ stats.count }} 次</b></span>
      </section>
    </div>
    <div v-else style="min-height:135px"/>
  </n-spin>
</template>
<style scoped>
.dashboard { display:grid; grid-template-columns:1fr 1.18fr 1fr; gap:14px; color:var(--kp-text); }
.panel { background:var(--kp-surface); box-shadow:var(--kp-shadow); border:1px solid var(--kp-line); border-radius:18px; padding:18px; min-width:0; font-variant-numeric:tabular-nums; }
.heading,.daily,.badges,.pair,.bars { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.heading { margin-bottom:13px; font-size:17px; }
.heading a { color:var(--kp-primary); font-size:13px; }
small { display:block; color:var(--kp-muted); font-size:12px; }
.speed { flex:1; border-radius:13px; padding:10px 13px; font-weight:600; background:color-mix(in srgb,var(--tone) 9%,transparent); }
.speed strong { font-size:28px; color:var(--tone); line-height:1.5; }
.zh { --tone:var(--kp-primary); }
.en { --tone:#0ba38b; }
.speed small { font-weight:400; }
.bars,.pair,.badges,.empty { margin-bottom:12px; min-height:104px; }
.bars { align-items:flex-end; gap:2px; }
.bars div,.badges div { flex:1; text-align:center; overflow-wrap:anywhere; }
.bars i { display:block; width:53%; margin:4px auto; background:color-mix(in srgb,var(--kp-primary) 52%,transparent); border-radius:5px; }
.bars div:last-child i { background:var(--kp-primary); }
.empty { display:grid; place-items:center; color:var(--kp-muted); }
.daily { grid-column:1/-1; flex-wrap:wrap; gap:12px 20px; }
progress { display:block; width:100%; height:11px; accent-color:var(--kp-primary); margin-top:4px; }
.daily progress { flex:1; min-width:80px; margin:0; }
.daily span { color:var(--kp-muted); }
.daily span b { color:var(--kp-text); }
@container(max-width:970px) {
  .dashboard { grid-template-columns:1fr 1fr; }
  .growth { grid-column:1/-1; order:1; }
  .daily { order:2; }
}
@container(max-width:630px) {
  .dashboard { grid-template-columns:100%; }
  .growth { order:0; }
  .daily small { width:100%; }
  .panel { padding:14px; }
}
</style>
