<script setup>
import { computed, useId } from 'vue'
import FlameFox from './FlameFox.vue'
const props = defineProps({ hero:{type:Number,default:0}, rank:{type:Number,default:1}, rope:Boolean, still:Boolean, attacking:Boolean })
const uid = useId()
const paint = name=>'url(#'+uid+name+')'
const inks = ['#14347b','#792744','#102f49']
const colors = computed(()=>[
  [['#fff','#e3f6ff','#80b1ef'],['#b7ffff','#258bff','#2335b9']],
  [['#fff593','#ff932c','#ca3420'],['#fff091','#ff4933','#a21047']],
  [['#fff','#f2fff6','#91c9c9'],['#ddff83','#14c5a3','#075371']],
][props.hero])
</script>

<template>
<svg viewBox="-165 -184 330 320" class="hero" :class="{still}" aria-hidden="true" overflow="visible">
  <defs>
    <radialGradient v-for="(stops,i) in [...colors,['#fffed1','#ffcc48','#c3670c'],['#6a819e','#23385b','#151337']]" :id="uid+i" :key="i" cx=".38" cy=".19" r=".8">
      <stop :stop-color="stops[0]"/><stop offset=".58" :stop-color="stops[1]"/><stop offset="1" :stop-color="stops[2]"/>
    </radialGradient>
    <linearGradient :id="uid+'glass'" x2=".25" y2="1"><stop stop-color="#95fffb"/><stop offset=".5" stop-color="#287bec"/><stop offset="1" stop-color="#282269"/></linearGradient>
  </defs>
  <FlameFox v-if="hero===1" :rank="rank" :rope="rope" :still="still" :attacking="attacking"/>
  <g v-else stroke-width="4" :stroke="inks[hero]" stroke-linejoin="round" stroke-linecap="round" :fill="paint(0)">
    <g class="tail">
      <path v-if="hero===0" d="M-34 91Q-136 105-125 36C-118 0-82 20-95 44Q-112 76-36 58Z"/>
      <path :fill="paint(1)" d="M-47 26Q-87 54-151 24L-130 10L-143-15Q-103 15-52-11Z"/>
      <path :fill="paint(2)" stroke="none" d="M-61 11Q-100 24-133 4L-126 15Q-88 32-61 11"/>
    </g>
    <g v-if="rank>=3" :fill="paint(2)" stroke="#fff9bb" stroke-width="3">
      <path v-for="i in [0,1,2]" :key="i" :transform="'rotate('+(-i*18)+' -52 24)'" d="M-54 4Q-118-26-167-87Q-148-4-54 24Z"/>
    </g>
    <path :fill="paint(3)" d="M-57 47Q-52 15-12 15Q50 12 56 73L68 93L37 102L4 78L-49 110L-75 96Z"/>
    <g v-for="(x,i) in [-54,53]" :key="x" :transform="'translate('+x+' 99) rotate('+(i?-5:8)+')'">
      <path :fill="paint(1)" d="M-29-21Q-1-10 18-27Q48-15 38 9Q-8 23-35 10Z"/>
      <path fill="#f4fbff" d="M-33 4Q3 11 39 0L40 12Q-12 24-36 14Z"/>
      <path d="M-3-12L12-17" stroke="#fffad5" stroke-width="7"/>
    </g>
    <path :fill="paint(1)" d="M-49 9L39 10L55 65Q22 86-57 65Z"/>
    <path :fill="paint(3)" d="M-55 52Q-2 67 50 50L52 68Q-4 85-56 68Z"/>
    <path :fill="paint(2)" d="M-9 64L6 48L23 64L6 80Z"/>
    <path :fill="paint(1)" d="M-69-5L66-3Q72 39-6 42Q-78 32-69-5Z"/>
    <path v-if="rank>=2" :fill="paint(2)" stroke="#fff2a2" d="M-64 3Q0 43 67 3L55 26L5 53L-55 26Z"/>
    <g class="head">
      <template v-if="hero===2">
        <circle v-for="x in [-72,73]" :key="x" :cx="x" cy="-105" r="36" :fill="paint(3)"/>
      </template>
      <template v-else>
        <g v-for="s in [-1,1]" :key="s" :transform="'scale('+s+' 1)'">
          <path d="M36-104Q79-157 98-153Q112-142 91-53Z"/>
          <path d="M54-101L89-136L82-81Z" fill="#ef798b" stroke="#ffd5bc"/>
        </g>
      </template>
      <path d="M-90-40Q-88-121-14-121Q66-134 93-63L104-42L93-42Q98 19 14 25Q-55 27-88-7L-108-27L-95-30L-108-45Z"/>
      <path v-if="hero===0" fill="#6e9ad4" stroke="none" d="M-94-43L-66-38L-87-30L-68-28L-82-20ZM87-47L67-40L90-36Z"/>
      <g v-if="hero===0">
        <path :fill="paint(3)" d="M-96-74Q-18-110 91-86L96-67Q-11-87-96-52Z"/>
        <g v-for="(x,i) in [-27,51]" :key="x" :transform="'translate('+x+' -96) rotate('+(i?9:-10)+')'">
          <rect x="-39" y="-25" rx="18" width="78" height="52" :fill="paint(2)"/>
          <rect x="-31" y="-20" rx="14" width="62" height="40" :fill="paint('glass')" stroke-width="3"/>
          <path d="M-12-15L-26 8L-17 12L1-15ZM9-15L-8 14L-3 14L16-15Z" stroke="none" fill="#fff" opacity=".74"/>
        </g>
        <circle cx="-90" cy="-54" r="19" :fill="paint(1)"/><path d="M-96-53L-91-48L-81-61" stroke="white" fill="none"/>
      </g>
      <g v-else>
        <path :fill="paint(1)" d="M-92-81Q-28-120 83-94L92-72Q7-90-95-59Z"/>
        <path d="M-22-92Q-80-120-67-164Q-22-146-22-104Q-7-150 28-147Q26-109-22-92" fill="#9bed62"/>
        <path d="M6-90L19-106L34-90L19-74Z" :fill="paint(2)"/>
      </g>
      <g v-for="(x,i) in [-26,55]" :key="x" :transform="'translate('+x+' -37)'">
        <ellipse v-if="hero===2" :fill="paint(3)" rx="26" ry="31" :transform="'rotate('+(i?-22:22)+')'"/>
        <g class="eye">
          <ellipse rx="15" ry="21" fill="#fff" stroke-width="2.5"/>
          <ellipse cx="4" rx="12" ry="18" fill="#171832" stroke="none"/>
          <path d="M-3 10Q4 18 11 8" :stroke="colors[1][1]" fill="none"/>
          <circle cy="-7" cx="1" r="5" fill="white" stroke="none"/>
          <path :d="i ? 'M-13-14L12-25' : 'M-18-25L13-14'" stroke-width="5"/>
        </g>
        <ellipse :cx="i?10:-20" cy="21" rx="13" ry="6" stroke="none" fill="#ff7883" opacity=".74"/>
      </g>
      <path d="M6-22Q15-26 22-22Q15-10 6-22" fill="#252039" stroke-width="2"/>
      <path d="M-1-10Q8-5 15-13Q22-6 30-10Q13 20-1-10" fill="#fc7084" stroke-width="3"/>
      <path v-if="rank>=2" d="M-46-117L-62-158L-22-140L0-174L25-140L53-158L43-117Z" :fill="paint(2)" stroke="#fffbc2"/>
      <path v-if="rank>=2" d="M-10-138L0-151L10-138L0-126Z" :fill="paint(1)"/>
    </g>
    <g v-for="(x,i) in (rope?[0,91]:[-53,86])" :key="x" :transform="'translate('+x+' '+(rope?54:i?19:42)+')'">
      <g class="glove">
        <path :fill="paint(3)" d="M-32-15L-6-20L-6 25L-33 16Z"/>
        <path :fill="paint(1)" d="M-19 20Q-32-23-6-28Q36-35 32 4Q31 36-19 20"/>
        <path :fill="paint(0)" d="M-8 11Q-13-4 0-4L22 0Q34 21 4 24Q-7 24-8 11" stroke-width="3"/>
        <path d="M-9-18Q0-24 13-18" fill="none" stroke="#fff9" stroke-width="5"/>
        <path :fill="paint(2)" d="M-27-20L-18-24L-18 24L-28 19Z" stroke-width="2"/>
      </g>
    </g>
  </g>
</svg>
</template>

<style scoped>
.hero {display:block;pointer-events:none}
@media(prefers-reduced-motion:no-preference) {
  .hero:not(.still) .head {animation:nod 2s ease-in-out infinite alternate;transform-origin:0 0}
  .hero:not(.still) .eye {animation:blink 4.3s infinite}
  .hero:not(.still) .tail {animation:swish 1.1s ease-in-out infinite alternate;transform-origin:-44px 40px}
  .hero:not(.still) .glove {animation:guard .86s ease-in-out infinite alternate}
}
@keyframes blink {0%,91%,96%,100% {scale:1}94% {scale:1 .09}}
@keyframes nod {from {translate:0 -4px;rotate:-2deg}to {translate:0 2px;rotate:1deg}}
@keyframes swish {to {rotate:8deg}}
@keyframes guard {to {translate:1px -3px}}
</style>
