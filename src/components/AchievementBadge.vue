<script setup>
import { computed, useId } from 'vue'
import { glyphs } from '../data/badgeIcons'
const props = defineProps({ badge:Object, size:{type:Number,default:60}, locked:Boolean })
const uid = useId()
const palette = {
  cpm:['#53caff','#2856dc'], wpm:['#c49aff','#7135da'], accuracy:['#ffad7d','#e53964'],
  streak:['#ffd05d','#e26c15'], first_game:['#60ddd1','#098577'], first_task:['#65daa8','#008476'],
  all_tasks:['#ffd849','#da7e06'], night:['#8a9afb','#343a99'],
}
const colors = computed(() => palette[props.badge.rule_type] || ['#75bcff','#4160c3'])
</script>
<template>
  <svg :width="size" :height="size" viewBox="0 0 64 72" :class="{locked}" aria-hidden="true">
    <defs><linearGradient :id="uid" x2=".45" y2="1">
      <stop :stop-color="colors[0]"/><stop offset="1" :stop-color="colors[1]"/>
    </linearGradient></defs>
    <path d="M17 39 9 68l11-4 7 7 6-24 5 24 7-7 11 4-8-29" :fill="colors[1]"/>
    <path d="M23 44 17 63m25-19 6 19" stroke="#fff7b8" stroke-width="3"/>
    <path d="M32 2 56 12v21Q54 49 32 59 10 49 8 33V12Z" fill="#e6a348"/>
    <path d="M32 2 56 12v18Q54 46 32 56 10 46 8 30V12Z" :fill="'url(#'+uid+')'" stroke="#ffe38a" stroke-width="3"/>
    <path d="m14 16 18-8 18 8v11Q29 21 14 33Z" fill="#fff" opacity=".16"/>
    <path v-if="locked || glyphs[badge.icon]" :d="locked ? 'M22 26h20v16H22ZM25 26v-5a7 7 0 0 1 14 0v5m-7 6v4' : glyphs[badge.icon]" :fill="badge.icon==='⚡' && !locked ? '#ffe27a':'none'" stroke="white" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
    <text v-else x="32" y="37" text-anchor="middle" fill="white" font-size="24">{{ badge.icon }}</text>
    <path d="m53 3 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill="#fff5ac"/>
  </svg>
</template>
<style scoped>
svg { flex:none; vertical-align:middle; filter:drop-shadow(0 3px 3px #24376a20); }
.locked { filter:grayscale(1); opacity:.48; }
</style>
