<script setup>
import { useGameAssignment } from '../../lib/gameAssignment'

import { gameSettings } from '../../lib/gameConfig'
// 🐍 文字冒险：打字推进故事，速度影响分支结局
import { useRoute } from 'vue-router'
import { ref, computed } from 'vue'
import MaterialPicker from '../../components/MaterialPicker.vue'
import { textAdventure } from '../../lib/materials'
import { articles } from '../../data/gameArticles'
import { NRadioGroup, NRadioButton, NButton, NSpace, NCard, useMessage } from 'naive-ui'
import { confetti } from '../../lib/confetti'
import { playFx } from '../../lib/sound'
import { saveLog } from '../../lib/records'
import GameShell from './GameShell.vue'
import TypingEngine from '../../components/TypingEngine.vue'

const { settings } = defineProps({ settings: { type: Object, default: () => gameSettings('quest') } })

const message = useMessage()
const state = ref('ready')
const score = ref(0)
const chapter = ref(null)
const story = ref([])     // 已展示的剧情
const results = ref([])
const engineKey = ref(0)
const choice = ref(useRoute().query.mode==='article' ? articles[0].id : '')
const material=ref(null)
const article = computed(()=>material.value ? textAdventure(material.value) : articles.find(a=>a.id===choice.value))
const storyLang = ref('zh')
const lang = computed(()=>material.value?.lang || storyLang.value)
const retry = ref('')
const stage = computed(()=>article.value ? Math.min(results.value.length+1,article.value.paragraphs.length) : Math.max(1,Math.min(story.value.length,3)))
const accuracy = computed(()=>{
  const correct = results.value.reduce((n,r)=>n+r.correctChars,0)
  const errors = results.value.reduce((n,r)=>n+r.errors,0)
  return Math.round(1000*correct/Math.max(1,correct+errors))/10
})
function readChapter() {
  const paragraph = article.value.paragraphs[stage.value-1]
  chapter.value = {typing:paragraph[lang.value],translation:lang.value==='en'?paragraph.zh:'',name:paragraph.name}
  engineKey.value++
}

// 故事树：每章打一段文字，按 CPM 分支
const STORY = {
  start: {
    text: '夜幕降临，你独自走进了传说中的键盘神殿。石门上刻着一行字，只有打出它才能开门。',
    typing: '芝麻开门 键盘神殿欢迎勇敢的打字者',
    branch: r => r.cpm >= settings.entry ? 'hall_fast' : 'hall_slow',
  },
  hall_fast: {
    text: '⚡ 石门轰然洞开！守门人惊叹于你的手速："年轻人，你有成为键盘大师的潜质！"他递给你一把金钥匙。',
    typing: 'The golden key shines in the dark hall like a small sun',
    branch: r => r.accuracy >= 95 ? 'treasure' : 'trap',
  },
  hall_slow: {
    text: '石门缓缓打开了一条缝，你侧身挤了进去。大厅里有两条路：左边火光摇曳，右边寒气逼人。你需要快速决定。',
    typing: '熟能生巧 坚持练习就一定会进步',
    branch: r => r.cpm >= 50 ? 'treasure' : 'trap',
  },
  trap: {
    text: '💀 糟糕！是陷阱房！地板开始塌陷，你必须立刻打出咒语逃生！',
    typing: 'escape now run fast do not look back',
    branch: r => r.accuracy >= 90 ? 'ending_ok' : 'ending_bad',
  },
  treasure: {
    text: '✨ 你找到了宝藏室！中央的水晶键盘悬浮在空中。完成最后的试炼，它就属于你。',
    typing: '十指如飞 心键合一 这就是打字的最高境界',
    branch: r => (r.cpm >= settings.final && r.accuracy >= settings.accuracy) ? 'ending_best' : 'ending_good',
  },
  ending_best: { text: '🏆 完美结局：水晶键盘认可了你！你成为新一代键盘大师，神殿的传说将由你续写！', end: true, bonus: 500 },
  ending_good: { text: '🌟 圆满结局：你带着宝藏平安离开神殿，打字技艺大有长进！', end: true, bonus: 300 },
  ending_ok: { text: '😅 惊险结局：你死里逃生，虽然两手空空，但这次冒险让你明白了练习的重要性。', end: true, bonus: 100 },
  ending_bad: { text: '💫 重生结局：你掉入了地下河，被冲出了神殿…再练练再来吧！', end: true, bonus: 50 },
}

function start() {
  state.value = 'playing'
  score.value = 0; story.value = []; results.value = []
  retry.value=''
  if (article.value) readChapter()
  else goto('start')
}

function goto(key) {
  const node = STORY[key]
  chapter.value = { key, ...node }
  story.value.push(node.text)
  if (node.end) {
    score.value += node.bonus
    if (node.bonus >= 300) confetti({ count: 90 })
    else if (node.bonus >= 100) confetti({ count: 40 })
    finish()
  } else {
    engineKey.value++
  }
}

async function onSegmentDone(r) {
  if (article.value) {
    const required=settings.segmentAccuracy ?? 90
    if (r.accuracy<required) {
      retry.value='本段准确率 '+r.accuracy+'%，达到 '+required+'% 即可过关。再试一次！'
      engineKey.value++
      return
    }
    retry.value=''
    results.value.push(r)
    score.value+=Math.round(r.accuracy)
    playFx('win')
    if (results.value.length===article.value.paragraphs.length) {
      chapter.value={end:true}
      confetti({count:90})
      finish()
    } else readChapter()
    return
  }
  results.value.push(r)
  score.value += Math.round(r.cpm * (r.accuracy / 100))
  playFx('win')
  goto(chapter.value.branch(r))
}

async function finish() {
  state.value = 'over'
  const sum = key=>results.value.reduce((n,r)=>n+r[key],0)
  const durationSec = sum('durationSec')
  const cpm = Math.round(60*sum('correctChars')/Math.max(1,durationSec,sum('correctChars')/10))
  const en = article.value && lang.value==='en'
  if(assignment)return assignment.finish(score.value,{accuracy:accuracy.value,durationSec,errors:sum('errors')})
  try {
    const { unlocked } = await saveLog({kind:'game',game:'quest',lang:article.value ? lang.value : undefined,
      result:{score:score.value,cpm,wpm:en?Math.round(cpm/5):0,accuracy:accuracy.value,durationSec,errors:sum('errors'),activeSec:sum('activeSec')}})
    unlocked.forEach(a=>message.info(a.icon+' 解锁成就：'+a.title))
  } catch { message.warning('本局成绩未能保存') }
}

const ending = computed(() => story.value[story.value.length - 1])
const assignment=useGameAssignment((g,row)=>{material.value=row;start()},score)
</script>

<template>
  <GameShell :level="stage" :win="!!article || chapter?.bonus>=300" @setup="state='ready'" game="quest" title="文字冒险 TypeQuest" :score="score" :state="state" @restart="start">
    <template #setup>
      <n-space vertical align="center">
        <h2>文稿闯关</h2>
        <MaterialPicker kind="text" v-model="material" placeholder="搜索文稿，或选择下方冒险路线" style="width:min(420px,75vw)"/>
        <b>冒险路线</b>
        <div class="books">
          <button :aria-pressed="!choice && !material" @click="choice='';material=null">键盘神殿<small>分支故事 · 3 关</small></button>
          <button v-for="a in articles" :key="a.id" :aria-pressed="a.id===choice && !material" @click="choice=a.id;material=null">{{a.title}}<small>双语文章 · 5 关</small></button>
        </div>
        <n-radio-group v-if="!material && choice" v-model:value="storyLang">
            <n-radio-button value="zh">中文</n-radio-button><n-radio-button value="en">英文</n-radio-button>
        </n-radio-group>
        <template v-if="article">
          <p v-if="material">《{{material.title}}》 · {{article.paragraphs.length}} 段</p>
          <p>逐段输入全文，包含标点。每段准确率达到 90% 即可前进，每关最高 100 分。</p>
        </template>
        <p v-else>通过打字推进故事，你的速度和准确率决定故事走向与结局！</p>
        <n-button type="primary" size="large" @click="start">开始冒险</n-button>
      </n-space>
    </template>
    <template #over>
      <strong v-if="article">《{{article.title}}》 · 全文完成</strong>
      <p v-else style="max-width:380px">{{ ending }}</p>
      <p>已完成 {{results.length}} 段 · 准确率 {{accuracy}}%</p>
      <div v-if="article" class="stamps"><span v-for="(r,i) in results" :key="i">{{article.paragraphs[i].name}} · {{r.accuracy}}%</span></div>
    </template>

    <div class="quest world-stage">
      <div v-if="article" class="chapter">
        <b>《{{article.title}}》 · 第 {{stage}} / {{article.paragraphs.length}} 章</b>
        <div>{{chapter.name}}</div>
        <p v-if="chapter.translation">{{chapter.translation}}</p>
        <strong role="status">{{retry}}</strong>
      </div>
      <n-card v-for="(s, i) in story" :key="i" size="small" class="story-card">{{ s }}</n-card>
      <div v-if="chapter && !chapter.end" class="typing-zone">
        <p v-if="!article" class="prompt"><img src="/art/icons/quest.webp" alt="" width="46"> 打出下面的文字继续冒险</p>
        <TypingEngine prevent-paste :translate-english="!article || !!material" :key="engineKey" :text="chapter.typing" :duration-sec="0" :loop="false" :show-keyboard="false" @finish="onSegmentDone" />
      </div>
    </div>
  </GameShell>
</template>

<style scoped>
.books {display:grid;grid-template-columns:1fr 1fr;gap:8px}
.books button {padding:10px 14px;border-radius:12px;border:2px solid transparent;color:inherit;background:var(--kp-subtle);font:700 16px system-ui;cursor:pointer}
.books button[aria-pressed=true] {border-color:var(--kp-primary);color:var(--kp-primary)}
.books small {display:block;font-weight:500;font-size:12px;margin-top:4px}
.chapter {padding:12px 16px;color:white;background:#122050da;border-radius:16px;margin-bottom:12px}
.chapter div {font-size:22px;font-weight:800}
.chapter strong {color:#ffe172}
.chapter p {margin:4px 0}
.stamps {max-height:170px;overflow:auto;display:flex;justify-content:center;flex-wrap:wrap;gap:8px}
.stamps span {background:var(--kp-subtle);padding:4px 10px;border-radius:8px;font-size:13px}
.typing-zone :deep(.textarea-wrap) {padding-bottom:26px;word-break:normal;overflow-wrap:anywhere;max-height:40vh}
.quest { max-width: 720px; margin: 0 auto; }
.story-card { margin-bottom: 10px; font-size: 15px; line-height: 1.7; animation: fadein .5s; }
@keyframes fadein { from { opacity: 0; transform: translateY(8px); } }
.prompt { display:flex; gap:8px; align-items:center; font-weight: 600; }
</style>
