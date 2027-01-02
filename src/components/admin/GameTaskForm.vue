<script setup>
import { computed } from 'vue'
import { NSelect,NRadioGroup,NRadioButton,NInputNumber,NSwitch,NButton } from 'naive-ui'
import { games } from '../../data/games'
import { gameDefaults, difficulty, modes, modeNames, roundChoices, roundUnit, winLabel, hasWin, gameSummary, scoringHint, goals } from '../../lib/gameTasks'
import MaterialPicker from '../MaterialPicker.vue'
const g=defineModel()
defineProps({locked:Boolean})
const options=games.map(x=>({value:x.id,label:x.name}))
const info=computed(()=>games.find(x=>x.id===g.value.id))
function switchSource(mode,lang){
  Object.assign(g.value,{mode,lang:mode==='keys'?'letters':lang==='letters'?'en':lang,selection:null,stored:null})
}
</script>
<template>
<section class="game-options">
  <header><img :src="info.cover || '/art/'+g.id+'.webp'" alt="">
    <div><b>{{locked?gameSummary(g):info.name}}</b>
      <p v-if="locked">{{g.title}} · {{goals(g)}}<br>已发布的游戏和达标规则已锁定</p>
      <p v-else>{{info.desc}}</p>
    </div>
  </header>
  <template v-if="!locked">
    <div class="row">
      <n-select aria-label="选择游戏" style="width:160px" :options="options" :value="g.id" @update:value="g=gameDefaults($event)"/>
      <n-radio-group v-model:value="g.level" size="small"><n-radio-button v-for="(name,k) in difficulty" :key="k" :value="k">{{name}}</n-radio-button></n-radio-group>
    </div>
    <div class="row">
      <n-radio-group :value="g.mode" size="small" @update:value="switchSource($event,g.lang)">
        <n-radio-button v-for="m in modes(g.id)" :key="m" :value="m">{{modeNames[m]}}</n-radio-button>
      </n-radio-group>
      <n-radio-group v-if="g.mode!=='keys'" size="small" :value="g.lang" @update:value="switchSource(g.mode,$event)">
        <n-radio-button v-if="!['reef','bomb'].includes(g.id)" value="zh">中文</n-radio-button><n-radio-button value="en">英文</n-radio-button>
      </n-radio-group>
      <n-radio-group size="small" v-if="roundChoices(g.id).length" v-model:value="g.rounds">
        <n-radio-button v-for="n in roundChoices(g.id)" :key="n" :value="n">{{n}}{{roundUnit(g.id)}}</n-radio-button>
      </n-radio-group>
    </div>
    <div class="row" v-if="g.stored && g.mode!=='keys'">{{g.title}}<n-button size="small" @click="g.stored=null">更换资料</n-button></div>
    <MaterialPicker v-else-if="g.mode!=='keys'" v-model="g.selection" :lang="g.lang" :kind="g.mode" :game="g.id" :placeholder="g.mode==='text'?'选择任务文稿':undefined"/>
    <div class="row">
      <label>最低积分<n-input-number v-model:value="g.minScore" :min="1" :max="999999" :precision="0" /></label>
      <label>最低准确率<n-input-number v-model:value="g.minAccuracy" :min="0" :max="100" :precision="0"><template #suffix>%</template></n-input-number></label>
      <label v-if="hasWin(g.id)">{{winLabel(g.id)}} <n-switch v-model:value="g.requireWin"/></label>
    </div>
    <small><b>{{scoringHint(g)}}</b><br>单人挑战，对战游戏由电脑陪练。须在同一次结算中满足全部要求。发布后锁定规则，所选资料将复制给指定学生，仅在任务开放期间可读。</small>
  </template>
</section>
</template>
<style scoped>
.game-options{padding:14px;border-radius:15px;background:var(--kp-subtle);display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
header,.row,label{display:flex;gap:10px;align-items:center}
.row{flex-wrap:wrap;justify-content:space-between}
img{width:100px;aspect-ratio:1.6;object-fit:cover;border-radius:12px}
p,small{font-size:12px;margin:3px 0;color:var(--kp-muted)}
label{font-size:13px;flex-direction:column;align-items:flex-start;gap:4px}
label :deep(.n-input-number){width:135px}
.game-options :deep(.materials){margin:0}
</style>
