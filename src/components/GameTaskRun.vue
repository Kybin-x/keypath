<script setup>
import { defineAsyncComponent, provide, onErrorCaptured, ref } from 'vue'
import { assignmentKey } from '../lib/gameAssignment'
import { duels,gameSummary,goals,gameResult } from '../lib/gameTasks'
const props=defineProps({config:Object,material:Object})
const emit=defineEmits(['finish','progress','exit'])
const files=import.meta.glob('../views/games/{DuelArena,BombType,GlowGarden,MoleType,PearlDive,SpaceType,StarOrbit,TypeQuest,TypeRace,WordCrush}.vue')
const names={race:'TypeRace',quest:'TypeQuest',orbit:'StarOrbit',mole:'MoleType',space:'SpaceType',bomb:'BombType',crush:'WordCrush',reef:'PearlDive',garden:'GlowGarden'}
const duel=duels.includes(props.config.id)
const component=defineAsyncComponent(files['../views/games/'+(duel?'DuelArena':names[props.config.id])+'.vue'])
const error=ref(false)
onErrorCaptured(()=>{error.value=true;return false})
provide(assignmentKey,{
  config:props.config,material:{...props.material,mine:true},
  progress:gameScore=>emit('progress',{gameScore}),
  finish:(score,stats)=>emit('finish',gameResult(score,stats)),
})
</script>
<template>
  <div class="task-bar">
    <b>{{gameSummary(config)}} · {{config.title}}</b>
    <span>达标要求　{{goals(config)}}</span>
    <button @click="$emit('exit')">退出本次</button>
  </div>
  <p v-if="error" role="alert">游戏加载失败，请退出本次并刷新后重试。</p>
  <component v-else :is="component" :settings="config.settings" v-bind="duel?{game:config.id}:{}"/>
</template>
<style scoped>
.task-bar{display:flex;align-items:center;gap:8px 22px;flex-wrap:wrap;margin-bottom:16px;background:var(--kp-surface);border-radius:14px;padding:12px 18px;font-size:14px}
.task-bar span{color:var(--kp-muted)}
button{margin-left:auto;color:var(--kp-primary);font:inherit;border:0;cursor:pointer;background:transparent}
</style>
