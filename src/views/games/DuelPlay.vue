<script setup>
import { useGameAssignment } from '../../lib/gameAssignment'

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { NButton } from 'naive-ui'
import EnglishHint from '../../components/EnglishHint.vue'
import ResultStage from './ResultStage.vue'
import { articles } from '../../data/gameArticles'
import { boardTurn, acceptMove, botTarget, decide, flagOpportunities, isTeam, standings, starValue, targets, teamName } from '../../lib/duel'
import { useGameRound } from '../../lib/gameRound'
import { playFx } from '../../lib/sound'
import { confetti } from '../../lib/confetti'
import WorldLayer from './WorldLayer.vue'
import { fighters, botDelay, scenes, sceneIndex } from '../../lib/arcade'
import ArenaHero from './ArenaHero.vue'
import DuelScene from './DuelScene.vue'

const props = defineProps({round:Object,net:Object,botInterval:Number,rules:String})
defineEmits(['again','exit'])
const { net, botInterval } = props
const { game, lang, start } = props.round
const boardStart = computed(()=>props.round.boardStart ?? start)
const flags = game==='flags'
const fight = game==='arcade'
const level = computed(()=>props.round.level || 1)
// 保留上一关击败动画，答下一题时立即结束。输入框和计时一直运行。
const departing = ref(false)
const finishing = ref(true)
let sceneTimer
const displayLevel = computed(()=>level.value-Number(departing.value))
const place = computed(()=>sceneIndex(game,displayLevel.value,props.round.scene))
// 多人时保留自己的站位，另一侧展示刚得分的对手，所有人都在计分栏显示。
const heroes = computed(()=>{
  const players = props.round.players
  if (fight) return players.map(p=>departing.value && p.team===1 ? props.round.last.targetHero : p.hero)
  const me = player.value
  const other = last.value && last.value.team!==me.team ? last.value : players.find(p=>p.team!==me.team)
  return game==='tug' && me.team===1 ? [other.hero,me.hero] : [me.hero,other.hero]
})
const effect = computed(()=>last.value && {...props.round.last,
  side:game==='blitz' ? Number(last.value!==player.value) : last.value.team})
const article = props.round.material?.article || articles.find(a=>a.id===props.round.article)
const turn = computed(()=>boardTurn(props.round))
const sideName = side=>isTeam(game) ? teamName(side) : props.round.players[side].name
const delay = ()=>{
  const size = (article || props.round.material?.entries) ? botTarget(props.round)?.word.length || 1 : 0
  const factor = Math.max(1,size/(lang==='en'?7:3))
  return botInterval*1000*factor*(fight ? botDelay(level.value) : 1)
}
const { score, status, begin, finish } = useGameRound(game)
const assignment=useGameAssignment()
const player = computed(()=>props.round.players.find(p=>p.key===net.key))
const activeFlags = computed(()=>[0,1].map(side=>props.round.cells.filter(c=>c===side).length))
const words = computed(()=>targets(props.round,net.key))
const cursor = computed(()=>article && words.value.length ? words.value[0].index%article.segments.length : 0)
const passage = computed(()=>article?.segments[cursor.value])
const tiles = computed(()=>Object.fromEntries(words.value.map(t=>[t.index,t])))
const hints = computed(()=>flagOpportunities(props.round.cells,player.value.team))
const totals = computed(()=>standings(props.round,true))
const pull = computed(()=>game==='tug' ? (totals.value[1]-totals.value[0])/props.round.goal : 0)
const route = computed(()=>Array.from({length:props.round.rounds},(_,i)=>({
  scene:scenes[sceneIndex(game,i+1,props.round.scene)],
  rival:(player.value.hero+i+1)%fighters.length,
  passed:i+1<level.value || won.value,
})))
const ranking = computed(()=>[...props.round.players].sort((a,b)=>
  (props.round.wins ? props.round.wins[b.team]-props.round.wins[a.team] : 0) || b.points-a.points))
const result = computed(()=>props.round.result)
const victor = computed(()=>{
  const side = result.value?.winner
  if (side==null) return ''
  return isTeam(game) ? teamName(side) : props.round.players[side].name
})
const won = computed(()=>result.value?.winner===player.value.team)
const last = computed(()=>props.round.players.find(p=>p.key===props.round.last?.key))
const history = computed(()=>props.round.history || [])
const elapsed = computed(()=>history.value.length ? history.value.reduce((ms,board)=>ms+board.elapsedMs,0) : result.value?.at-start)
const duration = computed(()=>Math.max(1,Math.round(elapsed.value/1000)))
const previous = computed(()=>history.value.at(-1))
const owners = computed(()=>props.round.owners?.map(key=>props.round.players.find(p=>p.key===key)))
const now = ref(net.now())
const countdown = computed(()=>Math.min(3,Math.max(0,Math.ceil((boardStart.value-now.value)/1000))))
const seconds = computed(()=>Math.max(0,Math.ceil((props.round.end-Math.max(boardStart.value,now.value))/1000)))
const playing = computed(()=>!countdown.value && seconds.value>0 && !result.value)
const input = ref(null)
const prefix = ref('')
const hint = ref('')
const pending = ref(null)
let mistakes = 0, botAt = start+delay()
let composing = false, stale = false, pendingTimer, hintTimer

function tick() {
  now.value = net.now()
  if (now.value>=props.round.end) {
    if (botInterval) decide(props.round,now.value)
    else net.expire()
  } else if (botInterval && now.value>=boardStart.value && now.value>=botAt) {
    const bot = props.round.players[1]
    const target = botTarget(props.round)
    if (target) acceptMove(props.round,{id:props.round.id,key:bot.key,hits:bot.hits,...target},now.value)
    botAt = now.value+delay()
  }
}
function clearEntry() {
  prefix.value = ''
  if (composing) stale = true
  else if (input.value) input.value.value = ''
  pending.value = null
  clearTimeout(pendingTimer)
}
function flash(text) {
  hint.value = text
  clearTimeout(hintTimer)
  hintTimer = setTimeout(()=>{ hint.value='' },950)
}
function type(e) {
  if (composing || e.isComposing) return
  const el = e.target
  if (!playing.value || pending.value || stale || /^insertFrom(Paste|Drop)/.test(e.inputType)) {
    el.value = prefix.value
    stale = false
    return
  }
  let value = el.value.trimStart().toLowerCase()
  if (!article && !words.value.some(t=>t.word.includes(' '))) value=value.trimEnd()
  if(lang==='en') el.value=value
  const target = words.value.find(t=>t.word===value)
  if (!target) {
    if (words.value.some(t=>t.word.startsWith(value))) prefix.value = value
    else {
      mistakes++
      el.value = prefix.value
      flash('再看一下题目')
    }
    return
  }
  clearEntry()
  hint.value = ''
  const move = {id:props.round.id,key:net.key,hits:player.value.hits,level:target.level,index:target.index,word:value}
  if (botInterval) acceptMove(props.round,move,net.now())
  else {
    pending.value = target
    net.submit(move)
    pendingTimer = setTimeout(()=>{ pending.value=null; flash('未收到确认，请重试') },2500)
  }
}
function endComposition(e) {
  composing = false
  type(e)
}

begin()
const timer = setInterval(tick,80)
watch(playing,async active=>{
  if (active) {
    await nextTick()
    input.value?.focus()
  }
},{immediate:true})
watch(level,()=>{
  if (props.round.history) {
    clearEntry()
    hint.value = ''
    botAt = boardStart.value+delay()
    if (previous.value?.winner===player.value.team) playFx('win')
    else playFx('tick')
    return
  }
  if (props.round.last?.ko) {
    departing.value = true
    sceneTimer = setTimeout(()=>{ departing.value=false },520)
  }
  botAt = net.now()+delay()
  playFx('win')
})
watch(countdown,()=>playFx('tick'))
watch(()=>props.round.turn,()=>{
  if (!props.round.last?.ko) {
    clearTimeout(sceneTimer)
    departing.value = false
  }
  if (game==='blitz') botAt = Math.max(boardStart.value,net.now())+delay()
  if (last.value?.key===net.key) {
    playFx(effect.value?.ko ? 'knockout' : effect.value?.special ? 'power' : fight ? 'punch' : 'pop')
    clearEntry()
  } else if (fight) {
    playFx('tick')
  } else if (game==='flags' && pending.value && props.round.cells[pending.value.index]!==null) {
    clearEntry()
    flash('这格已被抢占，试试其他格')
  } else if (game==='blitz' || (prefix.value && !words.value.some(t=>t.word.startsWith(prefix.value)))) {
    clearEntry()
  }
})
// 连续两次快照间可能有多人得分，个人答题数也要单独检查。
watch(()=>player.value.hits,clearEntry)
watch(()=>player.value.points,v=>assignment?.progress(v*10))
watch(()=>!!result.value,done=>{
  if (!done) return
  clearInterval(timer)
  clearTimeout(sceneTimer)
  departing.value=false
  sceneTimer=setTimeout(()=>{ finishing.value=false },750)
  const p = player.value
  // 换场倒计时禁用输入，只统计各局实际可答题的时长。
  const durationSec = duration.value
  const cpm = Math.min(600, Math.round(p.chars*60/durationSec))
  score.value = p.points*10
  finish(lang,{won:won.value,durationSec,cpm,wpm:lang==='en' ? Math.round(cpm/5) : 0,errors:mistakes,
    accuracy:p.hits ? Math.round(100*p.hits/(p.hits+mistakes)) : 0})
  if (won.value) {
    playFx('win')
    confetti({count:60})
  } else if (result.value.winner!==null) playFx('lose')
},{immediate:true})
onBeforeUnmount(()=>{
  clearInterval(timer)
  clearTimeout(hintTimer)
  clearTimeout(sceneTimer)
  clearTimeout(pendingTimer)
})
</script>

<template>
  <div class="layout">
    <section class="field">
      <template v-if="!result || (fight && round.last?.ko && finishing)">
      <div v-if="fight" class="health">
        <div v-for="(p,i) in round.players" :key="p.key" class="fighter" :class="{right:i}">
          <span>{{ fighters[heroes[i]].name }}{{p===player?' · 我':''}} <b>{{departing && i ? 0 : p.hp}} {{p.shield?'＋盾'+p.shield:''}}</b></span>
          <div class="life"><i :style="{width:(departing && i ? 0 : p.hp)*100/p.maxHp+'%'}"></i></div>
          <div class="charge"><i v-for="j in 4" :key="j" :class="{full:j<=p.charge}"></i></div>
        </div>
        <strong :class="{urgent:seconds<=10}">{{seconds}}s</strong>
      </div>
      <div v-else class="bar">
        <b v-if="isTeam(game)" class="blue">蓝队 {{ flags ? round.wins[0]+' 胜' : totals[0] }}</b>
        <b v-else class="purple">{{ starValue(turn)===2 && !result ? '双倍星 ★ ×2' : '闪电抢星' }}</b>
        <strong :class="{urgent:seconds<=10}">{{ seconds }} s</strong>
        <b v-if="isTeam(game)" class="orange">{{ flags ? round.wins[1]+' 胜' : totals[1] }} 橙队</b>
        <b v-else class="purple">目标 {{ round.goal }} ★</b>
      </div>
      <div v-if="round.history" class="series">
        <span>第 {{ level }} / {{round.rounds}} 局 · {{ scenes[place].name }}</span>
        <span v-if="flags">本局 {{activeFlags[0]}} ∶ {{activeFlags[1]}} 旗 · {{round.rounds===5?'五局三胜':'三局两胜'}}</span>
        <span v-else-if="game==='blitz'">我的胜场 {{round.wins[player.team]}} · 本局 {{totals[player.team]}} ★</span>
        <span v-else>胜场 {{round.wins.join(' ∶ ')}}</span>
      </div>
      <div class="stage" @click="input?.focus()">
        <div v-if="game==='flags'" class="board">
          <WorldLayer :scene="place"/>
          <div v-for="(owner,i) in round.cells" :key="i" class="tile"
            :class="[{line:result?.line?.includes(i)},owner===null ? '' : owner ? 'orange':'blue']">
            <span v-if="owner!==null" class="claimed">
              <ArenaHero :hero="owners[i].hero" :rank="level" still/>
              <svg class="pennant" viewBox="0 0 32 38" aria-hidden="true">
                <path d="M4 35V3" stroke="#ffe784" stroke-width="4" stroke-linecap="round"/>
                <path d="M6 4Q12 0 21 5L31 5L26 13L31 22Q21 24 15 20L6 20Z" fill="#fff"/>
                <path d="M16 7L18 11L23 12L19 15L20 19L16 16L12 19L13 15L9 12L14 11Z" fill="#ffb625"/>
              </svg>
              <small>{{ owners[i].key===net.key ? '我' : owners[i].name }} · {{ teamName(owner) }}</small>
            </span>
            <template v-else-if="!result && !countdown">
              <span v-if="hints[i]" :class="['strategy',{block:hints[i]==='封堵'}]">{{hints[i]}}</span>
              <span :data-word="tiles[i].word">
                <template v-if="tiles[i].word.startsWith(prefix)"><em>{{ prefix }}</em>{{ tiles[i].word.slice(prefix.length) }}</template>
                <template v-else>{{ tiles[i].word }}</template>
              </span>
              <small v-if="tiles[i].meaning">{{ tiles[i].meaning }}</small>
            </template>
            <template v-else>·</template>
          </div>
        </div>
        <DuelScene v-else :game="game" :pull="pull" :pulse="round.turn" :last="effect?.ko && !result && !departing ? null : effect" :winner="departing ? 0 : game==='blitz'?null:result?.winner"
          :heroes="heroes" :scene="round.scene" :level="displayLevel" :double="starValue(turn)===2"/>
        <template v-if="fight && !countdown && !result">
          <div class="bonus">{{ round.campaign?'第 '+displayLevel+' / '+round.rounds+' 关 · ':'' }}{{ scenes[place].name }}</div>
          <div v-if="round.campaign && displayLevel>1" :key="displayLevel" class="promote" role="status">{{ displayLevel===round.rounds?'最终关 · 全力出击':displayLevel===2?'升级 · 星冠觉醒':displayLevel===3?'升级 · 金翼觉醒':'进阶 · 强敌来袭' }}</div>
        </template>
        <div v-if="game==='blitz' && !countdown && !result" :class="['bonus',{gold:starValue(turn)===2}]">
          第 {{ turn+1 }} 题 · ★ ×{{ starValue(turn) }}
        </div>
        <div v-if="game==='tug' && !countdown && !result" class="bonus">
          {{ pull ? (pull>0 ? '橙队' : '蓝队')+'领先 '+Math.abs(totals[0]-totals[1])+(article?' 句':' 词') : '势均力敌' }}
        </div>
        <div v-if="fight && result" :class="['finish', {loss:!won}]">
          <strong>{{result.winner===null?'平局':won ? (round.campaign?'通关':'胜利'):'惜败'}}</strong>
          <span>{{player.hits}} 次命中</span>
        </div>
        <div v-if="countdown" class="count">
          <span v-if="previous" role="status">上局{{ previous.winner===null ? '平局' : sideName(previous.winner)+'获胜' }} · {{previous.reason}}<br>第 {{level}} 局即将开始</span>
          {{ countdown }}
        </div>
      </div>
      </template>
      <div v-else class="summary">
        <ResultStage :hero="player.hero" :scene="place" :score="score" :win="won"
          :title="result.winner===null ? '势均力敌 · 平局' : won ? (round.campaign?'闯关胜利！':'对战胜利！') : '惜败，再接再厉'">
          {{ result.reason }}{{ victor ? ' · '+victor+'获胜' : '' }}
        </ResultStage>
        <div class="recap">
          <span><strong>{{player.hits}}</strong>{{ article?'答对句数':'答对题数' }}</span>
          <span><strong>{{player.chars}}</strong>正确字符</span>
          <span><strong>{{duration}} 秒</strong>有效用时</span>
        </div>
        <small>{{ status }}</small>
        <div class="buttons">
          <n-button v-if="net.host.value || botInterval" type="primary" @click="$emit('again')">再来一局</n-button>
          <span v-else>等待房主再开</span>
          <n-button @click="$emit('exit')">返回</n-button>
        </div>
      </div>
      <template v-if="!result">
        <div v-if="article && playing && words.length" class="reading">
          <small>《{{article.title}}》 · {{passage.name}} · 第 {{cursor+1}} / {{article.segments.length}} 句</small>
          <strong :data-word="words[0].word"><em>{{passage[lang].slice(0,prefix.length)}}</em>{{passage[lang].slice(prefix.length)}}</strong>
          <EnglishHint v-if="article.custom && lang==='en'" :text="passage.en" :position="prefix.length"/>
          <span v-else-if="lang==='en'">{{passage.zh}}</span>
        </div>
        <div v-else-if="game!=='flags'" class="prompt">
          <template v-if="playing && words.length">
            <strong :data-word="words[0].word"><em>{{ prefix }}</em>{{ words[0].word.slice(prefix.length) }}</strong>
            <span>{{ words[0].meaning }}</span>
          </template>
          <span v-else>{{ countdown ? '准备好了吗？' : '正在结算…' }}</span>
        </div>
        <input ref="input" aria-label="对战输入" :disabled="!playing" :maxlength="Math.max(80,...words.map(w=>w.word.length))"
          :placeholder="article ? (lang==='num'?'按原文输入数字和符号':lang==='en'?'保留空格，忽略大小写，不打句号':'输入上方整句，不打句号') : game==='flags' ? '输入任意未占格中的词' : '在这里打字，打对自动提交'"
          autocomplete="off" autocapitalize="off" spellcheck="false"
          @input="type" @compositionstart="composing=true" @compositionend="endComposition"
          @paste.prevent @dragover.prevent @drop.prevent/>
        <div class="notice" aria-live="polite">
          <span v-if="hint">{{ hint }}</span>
          <template v-else-if="pending">等待判定…</template>
          <template v-else-if="fight && player.bonus">已蓄雷 · 下一击额外造成 {{player.bonus}} 点伤害</template>
          <template v-else-if="fight && player.charge===3">下一题释放大招 · {{ fighters[player.hero].skill }}</template>
          <template v-else-if="flags && !last">输入任意一格的词，横、竖或斜向连成三格</template>
          <template v-else-if="fight && last">{{last.name}} · {{round.last.title}} · 造成 {{round.last.damage}} 点伤害</template>
          <template v-else-if="last">{{ last.name }} {{ {flags:'插旗',tug:'拉绳',blitz:'摘星'}[game] }} +{{ round.last.value }}</template>
          <template v-else>{{ lang==='en' ? '英文模式 · 请切换到英文输入法' : '中文模式 · 请使用中文输入法' }}</template>
        </div>
      </template>
    </section>
    <section class="side">
      <h3 v-if="result">{{round.campaign?'闯关回顾':'本场战报'}}</h3>
      <h3 v-else>{{round.campaign ? '擂台闯关' : botInterval ? '电脑陪练' : '房间 '+net.code.value }}</h3>
      <p v-if="result">{{article?'《'+article.title+'》':round.material?.title || (lang==='en'?'英文单词':'中文词语')}} · {{round.campaign ? '通过 '+route.filter(s=>s.passed).length+' / '+round.rounds+' 关' : '共 '+(history.length || 1)+' 局'}}</p>
      <p v-else>{{ scenes[place].name }} · {{ rules }}</p>
      <div v-if="result && round.campaign" class="journey">
        <div v-for="(stop,i) in route" :key="i" :class="{passed:stop.passed}">
          <img :src="'/art/'+stop.scene.art+'.webp'" alt="">
          <ArenaHero :hero="stop.rival" still/>
          <span>第 {{i+1}} 关 · {{stop.scene.name}}<small>{{fighters[stop.rival].name}}</small></span>
          <strong>{{stop.passed?'已通过':i+1===level?'止步':'未到达'}}</strong>
        </div>
      </div>
      <div v-if="round.history" class="rounds">
        <div v-for="(board,i) in history" :key="i" class="series">
          <span>第 {{i+1}} 局 · {{ board.reason }}<small v-if="result"> · {{Math.max(1,Math.round(board.elapsedMs/1000))}} 秒</small></span>
          <b :class="board.winner===null?'purple':board.winner?'orange':'blue'">{{board.winner===null?'平局':sideName(board.winner)+'胜'}} {{board.counts.length===2 ? board.counts.join(' ∶ ') : ''}}</b>
        </div>
      </div>
      <div v-for="p in ranking" :key="p.key" class="rank" :class="{me:p.key===net.key}">
        <ArenaHero v-if="!fight || result" class="avatar" :hero="p.hero" :rank="level" still/>
        <b v-if="isTeam(game)" :class="p.team ? 'orange':'blue'">{{ teamName(p.team) }}</b>
        <span>{{ p.name }}{{ p.key===net.key ? '（我）' : '' }}<small v-if="!fight">{{fighters[p.hero].name}}{{game==='blitz' && round.wins?' · '+round.wins[p.team]+' 胜':''}}</small></span>
        <div v-if="game==='blitz' && !result" class="meter"><i :style="{width:Math.min(100,totals[p.team]*100/round.goal)+'%'}"></i></div>
        <strong v-if="fight">{{p.points*10}} 分</strong>
        <strong v-else>{{ p.points }} {{ {tug:article?'句':'词',blitz:'★',flags:'旗'}[game] }}</strong>
      </div>
      <div v-if="result && !round.campaign" class="tip">
        <strong>我的贡献</strong>
        <p>答对 {{player.hits}} {{article?'句':'题'}} · {{score}} 分</p>
        {{history.length ? '本场按胜局数判定，个人得分为各局累计。' : result.reason}}
      </div>
      <template v-if="!result">
      <template v-if="fight">
        <div class="skill" v-for="p in round.players" :key="p.key">
          <strong>{{p===player?'我方':'对手'}} · {{fighters[heroes[p.team]].skill}}</strong>
          <small>{{fighters[heroes[p.team]].desc}}</small>
        </div>
        <p>每 4 题放一次大招。普攻 10 分，大招 20 分，绝杀另加 30 分。</p>
      </template>
      <p v-else>每{{ {tug:'答对一题',blitz:'获得一颗星',flags:'插一面旗'}[game] }}得 10 分。</p>
      <div v-if="game==='flags'" class="tip">先抢中心，再抢对角。看到「连线」可拿下本局，看到「封堵」要小心对方抢先。</div>
      <div v-else-if="game==='tug'" class="tip">盯住红色绸带，把它拉到己方终点线。每位队员可以按自己的速度打字。</div>
      <div v-else-if="game==='blitz'" class="tip">抢答相同的题，第 4、8、12 等题得双倍星。题目切换后直接输入新题。</div>
      <div v-if="article" class="tip">
        《{{article.title}}》按顺序逐句输入，完成一句自动提交，整篇结束后循环。文章计时为词语模式的三倍。
      </div>
      <div v-if="round.campaign" class="route">
        <b v-for="n in round.rounds" :key="n" :class="{here:displayLevel===n}">{{n<displayLevel || won ? '✓' : n}} {{scenes[sceneIndex(game,n,round.scene)].name}}</b>
      </div>
      <small v-if="!botInterval">以房主收到正确答案的顺序判定。中途有人离开会取消本局。</small>
      </template>
    </section>
  </div>
</template>

<style scoped>
.layout {display:grid;grid-template-columns:minmax(0,2fr) minmax(270px,1fr);gap:18px;align-items:stretch}
section {padding:18px;border-radius:20px;background:var(--kp-surface);border:1px solid var(--kp-line)}
.field {text-align:center}
.bar,.rank,.buttons,.prompt {display:flex;align-items:center;gap:10px}
.bar {justify-content:space-between;font-size:17px;margin-bottom:14px}
.bar strong {font:800 25px monospace}
.urgent,.notice span {color:#d44f32}
b {padding:4px 12px;border-radius:10px}
.blue {background:#dcecff;color:#164d9e}
.orange {background:#ffe6d2;color:#ae4500}
.purple {background:#ece4ff;color:#6933be}
.stage {position:relative;border-radius:15px;overflow:hidden;cursor:text}
.board {display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:clamp(12px,3cqw,28px);position:relative;background:#142946}
.tile {position:relative;display:grid;border:2px solid #d4edff96;align-content:center;line-height:1.25;height:clamp(76px,10cqw,110px);border-radius:12px;font-weight:800;font-size:clamp(17px,3cqw,28px);box-shadow:0 5px #0a234b92,inset 0 -6px #04266128;text-shadow:0 1px 4px #081a4b}
.tile:not(.orange,.blue) {background:linear-gradient(145deg,#4b7ab7df,#18244fec);color:white}
.tile small {font-size:14px;margin-top:4px}
.strategy {position:absolute;right:4px;top:3px;font-size:11px;line-height:1.2;color:#533400;padding:1px 4px;border-radius:6px;background:#ffdf76;text-shadow:none}
.strategy.block {color:#7c2133;background:#ffcfce}
.tile:has(.strategy) {border-color:#ffdf76}
.tile:has(.block) {border-color:#ff8976}
.finish {position:absolute;inset:0;display:grid;align-content:center;justify-items:center;pointer-events:none;color:white;background:linear-gradient(transparent,#2e0b5333,transparent);text-shadow:0 3px 6px #1a174a}
.finish strong {font-size:clamp(30px,5.5cqw,62px);font-style:italic;color:#ffe368;font-weight:1000;line-height:1.3;text-shadow:0 4px 0 #933c1d,0 0 16px #e2811b;-webkit-text-stroke:1px #fff7bd}
.finish span {font-size:clamp(11px,1.4cqw,16px);border-radius:20px;padding:3px 11px;font-weight:bold;background:#13123ecf}
.finish.loss strong {color:#e4f4ff;text-shadow:0 4px #285aa4,0 0 10px #113962}
@media(prefers-reduced-motion:no-preference) {
  .finish {animation:finish .46s .55s both}
  .finish.loss {animation:fade .6s .55s both}
}
@keyframes finish {from {opacity:0;scale:2.1}70% {scale:.86}to {scale:1}}
.tile small {color:#ffe399}
.tile.orange {background:linear-gradient(#ffa43a,#e54a24);color:#fe6e17}
.tile.blue {background:linear-gradient(#33cfff,#2357ed);color:#255cf5}
.tile.line {outline:3px solid #ffd66b;box-shadow:0 0 22px #ffb632}
.claimed {display:grid;justify-items:center;color:white;font-size:14px}
.claimed .hero {height:clamp(43px,6cqw,64px)}
.pennant {position:absolute;right:5%;top:7%;width:clamp(16px,2.4cqw,26px);filter:drop-shadow(0 2px 2px #1e21403b)}
.claimed small {color:white;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;max-width:100%;font-size:12px}
.claimed {grid-template-columns:minmax(0,1fr);min-width:0}
.rank .avatar {width:36px;flex:none}
.rank small {display:block;font-weight:400;font-size:12px}
.series {display:flex;gap:4px;flex-wrap:wrap;justify-content:space-between;align-items:center;font-weight:700;font-size:14px;color:var(--kp-muted);margin-bottom:8px}
.series b {font-size:12px;overflow-wrap:anywhere}
.journey>div {display:flex;align-items:center;gap:9px;position:relative;overflow:hidden;padding:9px;border-radius:12px;margin-bottom:8px;color:white;background:#101d43;font-weight:700}
.journey img {position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.32}
.journey .hero {width:48px;flex:none}
.journey :not(img) {position:relative}
.journey small {display:block;color:white;font-weight:400;font-size:12px}
.journey strong {margin-left:auto;font-size:12px}
.journey .passed strong {color:#ffed97}
.rounds .series {padding:8px;background:var(--kp-subtle);border-radius:10px}
.count span {font-size:18px;line-height:1.6}
.stage .count {align-content:center}
.tile em {color:#7affd0}
.tip,.skill {border-radius:12px;margin:14px 0;padding:14px;font-size:14px;background:var(--kp-subtle)}
.skill small {display:block;margin-top:4px}
.side {display:flex;flex-direction:column}
.side>small {margin-top:auto}
.route {display:flex;flex-wrap:wrap;gap:5px;margin-top:auto}
.route b {padding:4px 6px;color:var(--kp-muted);font-size:12px}
.route .here {background:#e3eaff;color:#214eaa}
.health {display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:12px;margin-bottom:14px}
.health strong {grid-area:1/2;font:900 clamp(17px,2.8cqw,26px) monospace}
.fighter {font-weight:800;font-size:14px}
.fighter span {display:flex;justify-content:space-between;flex-wrap:wrap}
.fighter b {padding:0}
.right span {flex-direction:row-reverse}
.life {height:12px;border:2px solid #201c49;background:#3c375b;overflow:hidden;border-radius:8px}
.life i {display:block;height:100%;background:linear-gradient(#6cefff,#1877ee);transition:width .24s}
.right .life i {margin-left:auto;background:linear-gradient(#ffc43b,#ff573b)}
.charge {display:flex;gap:3px;margin-top:4px}
.right .charge {flex-direction:row-reverse}
.charge i {height:5px;background:#859ac655;border-radius:6px;flex:1}
.charge .full {background:#ffae24;box-shadow:0 0 5px #ffde6f}
.promote {position:absolute;bottom:6%;left:50%;transform:translateX(-50%);font-weight:900;white-space:nowrap;color:#714513;background:#ffe888;padding:2px 10px;border-radius:14px;pointer-events:none;animation:promote 1.6s forwards}
.reading {display:grid;gap:2px;margin:10px 0}
.reading strong {font-size:clamp(18px,2.4cqw,25px);white-space:pre-wrap}
.reading span {color:var(--kp-muted)}
.recap {display:grid;grid-template-columns:repeat(3,1fr);background:var(--kp-subtle);border-radius:14px;margin:12px 0;padding:14px 0;font-size:13px;color:var(--kp-muted)}
.recap strong {display:block;font-size:20px;color:var(--kp-text)}
.recap span+span {border-left:1px solid var(--kp-line)}
@media(prefers-reduced-motion:no-preference){.claimed {animation:plant .4s ease-out}}
@keyframes promote {0%,75% {opacity:1}100% {opacity:0}}
@keyframes plant {from {scale:.4;opacity:0}70% {scale:1.14}}
@keyframes fade {from {opacity:0;translate:0 -10px}}
@container(max-width:470px){.fighter {font-size:11px}.health {gap:6px}.tile {min-width:0}.tile span {overflow-wrap:anywhere}.tile small {font-size:12px}}

.bonus {position:absolute;left:50%;transform:translateX(-50%);top:5%;background:#14184dcc;color:white;border:1px solid #fff6;font-size:clamp(12px,1.6cqw,16px);border-radius:40px;padding:3px 14px;font-weight:700;white-space:nowrap}
.bonus.gold {background:#ffe77d;color:#7b3e08}
.meter {width:23%;height:7px;border-radius:9px;background:var(--kp-line);overflow:hidden}
.meter i {display:block;height:100%;background:linear-gradient(90deg,#8557e8,#f96598);transition:width .25s}
.count {position:absolute;inset:0;background:#15295660;display:grid;place-items:center;color:white;font:bold 84px system-ui;text-shadow:0 5px #26447c}
.prompt {justify-content:center;min-height:64px;font-size:17px}
.prompt {flex-wrap:wrap;gap:4px 12px}
.prompt strong {font-size:clamp(20px,3cqw,32px);letter-spacing:1px;overflow-wrap:anywhere;white-space:pre-wrap}
.tile [data-word] {overflow-wrap:anywhere;line-height:1.1;font-size:clamp(14px,2cqw,22px)}
.tile small {max-height:2.5em;overflow:auto}
em {font-style:normal;color:#0da887}
input {width:100%;box-sizing:border-box;padding:10px 6px;font-family:inherit;font-size:20px;text-align:center;border:2px solid var(--kp-line);color:inherit;background:var(--kp-subtle);border-radius:14px;outline:none}
input:focus {border-color:var(--kp-primary)}
input::placeholder {font-size:15px}
.stage:has(.board)+input {margin-top:14px}
.notice,small,p {color:var(--kp-muted);font-size:14px}
.notice {margin-top:12px}
h2,h3 {margin:0}
.buttons {justify-content:center;margin-top:14px}
.rank {padding:11px 8px;border-bottom:1px solid var(--kp-line)}
.rank b {font-size:12px;padding:3px 6px}
.rank span {flex:1;overflow-wrap:anywhere}
.rank.me {background:var(--kp-subtle);border-radius:9px;font-weight:700}
@container(max-width:760px){.layout {grid-template-columns:minmax(0,1fr);gap:10px}section {padding:12px}.bar {font-size:14px}.board {gap:6px;padding:6px}.bar b {padding:4px 6px}.bar strong {font-size:20px}}
</style>
