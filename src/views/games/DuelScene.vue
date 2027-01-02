<script setup>
import { computed, useId } from 'vue'
import { fighters, sceneIndex } from '../../lib/arcade'
import ArenaHero from './ArenaHero.vue'
import WorldLayer from './WorldLayer.vue'
const props = defineProps({
  game:String, pull:{type:Number,default:0}, pulse:Number, last:Object, winner:Number,
  heroes:{type:Array,default:()=>[0,1]}, level:{type:Number,default:1}, scene:Number, double:Boolean,
})
const uid = useId()
const url = id=>'url(#'+uid+id+')'
const bg = computed(()=>sceneIndex(props.game,props.level,props.scene))
const tug = computed(()=>props.game==='tug')
const fight = computed(()=>props.game==='arcade')
const beam = computed(()=>fighters[props.last?.hero ?? 0].color)
const star = 'M-9-76Q0-93 9-76L29-40L73-33Q91-30 77-16L46 14L53 57Q56 76 38 67L0 47L-38 67Q-56 76-53 57L-46 14L-77-16Q-91-30-73-33L-29-40Z'
</script>
<template>
<div class="scene" aria-hidden="true">
  <WorldLayer :scene="bg"/>
  <svg viewBox="0 0 900 450" class="stage-art">
    <defs>
      <linearGradient :id="uid+'metal'" x2="0" y2="1">
        <stop stop-color="#f2ffff"/><stop offset=".3" stop-color="#87b1e4"/><stop offset=".44" stop-color="#334785"/><stop offset=".8" stop-color="#121636"/><stop offset="1" stop-color="#667ccc"/>
      </linearGradient>
      <linearGradient :id="uid+'gold'" x2=".15" y2="1">
        <stop stop-color="#fff9af"/><stop offset=".52" stop-color="#ffcf2c"/><stop offset="1" stop-color="#ff810e"/>
      </linearGradient>
      <radialGradient :id="uid+'aura'"><stop stop-color="#fff"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient>
      <pattern :id="uid+'rope'" patternUnits="userSpaceOnUse" width="22" height="22" patternTransform="skewX(-24)">
        <rect width="22" height="22" :fill="url('gold')"/><path d="M0 0V22" stroke="#9c420c" stroke-width="5"/>
      </pattern>
    </defs>
    <g v-if="tug">
      <path d="M-10 22Q450 135 910 22" fill="none" stroke="white" stroke-width="5"/>
      <path v-for="i in 18" :key="i" :transform="'translate('+(i*50-25)+' '+(79-Math.pow(i-9.5,2)*.695)+') rotate('+((i-9)*-1.5)+')'" d="M-21 0H21L3 40Z" :fill="['#faf9ff','#ffc438','#ff5c4a','#317df7'][i%4]"/>
    </g>
    <g v-if="tug">
      <path d="M-40 359L940 359L1000 450H-100Z" fill="#965022"/>
      <path v-for="i in 24" :key="i" :d="'M'+(450+(i-12)*40)+' 365l'+(i-12)*3+' 86'" stroke="#eda34d" stroke-width="38"/>
      <path d="M0 357H900M0 368H900" stroke="#ffe8a0" stroke-width="8"/>
      <path d="M450 337V450" stroke="white" stroke-dasharray="12 8" stroke-width="6"/>
      <path v-for="i in [0,1]" :key="i" :d="'M'+(i?536:364)+' 310v140'" :stroke="i?'#f43b17':'#1677fc'" stroke-width="11"/>
    </g>
    <g v-else v-for="(x,i) in [209,691]" :key="x" :style="{color:fighters[heroes[i]].color}">
      <ellipse :cx="x" cy="396" rx="183" ry="38" :fill="url('metal')" stroke="#15123b" stroke-width="6"/>
      <ellipse :cx="x" cy="388" rx="182" ry="34" fill="#191837" stroke="currentColor" stroke-width="8"/>
      <ellipse :cx="x" cy="384" rx="153" ry="24" fill="currentColor" fill-opacity=".28" stroke="white" stroke-width="2"/>
      <ellipse class="orbit" :cx="x" cy="383" rx="136" ry="22" stroke="currentColor" stroke-dasharray="27 11" stroke-width="4" fill="none"/>
    </g>
    <g :style="{transform:'translateX('+(pull*86)+'px)', transition:'transform .32s cubic-bezier(.15,1.6,.45,1)'}">
      <g v-if="tug">
        <path d="M100 319H800" stroke="#913307" stroke-width="29" stroke-linecap="round"/>
        <path d="M100 319H800" :stroke="url('rope')" stroke-width="22" stroke-linecap="round"/>
        <path d="M426 301L469 301L486 387L450 361L417 387Z" fill="#ed284d" stroke="#fff" stroke-width="5"/>
        <rect x="422" y="300" width="56" height="36" rx="10" fill="#fe4866" stroke="#9b153b" stroke-width="3"/>
      </g>
      <g v-for="(id,i) in heroes" :key="i" :transform="'translate('+(i?691:209)+' 268) scale('+(i?-1:1)+' 1)'">
        <ellipse rx="110" ry="16" cy="115" fill="#180c4580"/>
        <g :class="{down:winner===1-i,victory:winner===i}">
          <g :key="pulse" :class="pulse && last ? (last.side===i ? 'dash' : 'strike') : ''">
            <ArenaHero x="-165" y="-184" width="330" height="320" :hero="id" :rank="level" :rope="tug" :attacking="fight && last?.side===i"/>
          </g>
        </g>
      </g>
    </g>
    <g v-if="game==='blitz'" transform="translate(450 202)">
      <circle r="154" :fill="url('aura')"/>
      <g :key="pulse" class="star">
        <path :d="star" fill="#e77211" stroke-width="10" stroke="#fff3ad" transform="translate(0 8)"/>
        <path :d="star" :fill="url('gold')" stroke="#fffcbb" stroke-width="6"/>
        <path d="M-49-23L-23-27L0-68L-7-22L-44-13Z" fill="white"/>
        <path v-if="!double" d="M-21-5v9M21-5v9M-9 14Q0 24 9 14" fill="none" stroke="#8c3700" stroke-width="8" stroke-linecap="round"/>
        <text v-else text-anchor="middle" y="16" font-size="42" font-weight="1000" fill="#ad3c0e">×2</text>
      </g>
      <ellipse rx="135" ry="54" transform="rotate(-20)" stroke="#fff5ab" stroke-width="4" fill="none" stroke-dasharray="50 24 5 85" class="orbit"/>
    </g>
    <g v-if="game==='flags'" transform="translate(450 220) rotate(-5)">
      <g v-for="i in 9" :key="i" :transform="'translate('+((i-1)%3*83-83)+' '+(Math.floor((i-1)/3)*83-83)+')'">
        <rect x="-37" y="-37" rx="14" width="76" height="79" fill="#142357" stroke="#67dffa" stroke-width="2"/>
        <rect x="-37" y="-37" rx="14" width="76" height="73" :fill="[3,5,7].includes(i)?'#2c73ef':[1,6].includes(i)?'#ff6c33':'#d2f7ff'" stroke="white" stroke-width="3"/>
        <path v-if="[1,3,5,6,7].includes(i)" d="M-13 21V-21L21-11L-13 0" stroke="white" fill="white" stroke-width="5"/>
        <path v-else :d="star" :fill="url('gold')" transform="scale(.28)"/>
      </g>
    </g>
    <g v-if="fight && !pulse" transform="translate(450 232) skewX(-13)">
      <path d="M30-99L-55 9H-12L-38 104L57-12H12Z" fill="#ffb740" stroke="#fff6ac" stroke-width="5"/>
      <text text-anchor="middle" y="23" font-size="75" fill="white" stroke="#301856" paint-order="stroke" stroke-width="12" font-style="italic" font-weight="1000">VS</text>
    </g>
    <g v-if="last && pulse" :key="'effect'+pulse">
      <g v-if="fight" :transform="last.side ? 'translate(900 0) scale(-1 1)' : ''">
        <g v-if="last.hero>=3 && (last.special || last.thunder || last.ko)" :style="{color:beam}" class="shot signature">
          <g v-if="last.hero===3" fill="currentColor" stroke="#fff4ff" stroke-width="4">
            <path v-for="i in 3" :key="i" :transform="'translate('+(235+i*110)+' 275) scale('+(0.42+i*.21)+')'"
              d="M-20-109C44-78 34 65-38 110C105 86 112-76-20-109Z"/>
            <path v-for="i in 9" :key="i" :transform="'translate('+(275+i*40)+' '+(i%2?225:332)+')'" d="M0-12L4-3L12 0L4 3L0 12L-4 3L-12 0L-4-3Z"/>
          </g>
          <g v-else-if="last.hero===4" stroke-linejoin="round">
            <path d="M270 284L410 215L387 264L533 208L508 268L691 247L452 333L485 277L328 348L365 287Z" fill="currentColor" stroke="#fff" stroke-width="5"/>
            <path v-if="last.special" d="M717 35L574 174L646 163L590 290L763 119L686 136Z" fill="#fff" stroke="#ffca27" stroke-width="8"/>
          </g>
          <g v-else v-for="i in (last.chase ? 5 : 3)" :key="i"
             :transform="'translate('+(635-i*23)+' '+(273+(i%2?1:-1)*(i-1)*30)+') rotate('+((i%2?-1:1)*(i-1)*5)+')'">
            <path d="M0-18L-270 1L0 18Z" fill="currentColor"/>
            <path :d="star" transform="scale(.43)" stroke="#fff" stroke-width="8" fill="#ffe069"/>
          </g>
        </g>
        <g v-else class="shot" :class="{super:last.special||last.ko}" :style="{color:beam}">
          <g v-if="last.hero===1 && (last.special || last.ko)">
            <path fill="#ff4822" d="M268 265Q355 267 412 244L397 257Q470 229 554 244L529 230Q615 226 664 282Q643 331 509 340L535 322Q460 332 350 303L391 304Z"/>
            <path fill="#ffdf4d" d="M325 269L467 255L449 264Q529 230 635 282Q594 310 508 316L524 305L385 297Z"/>
          </g>
          <path d="M266 283Q433 230 646 271L588 302L638 337Q416 282 266 283" fill="currentColor"/>
          <path d="M289 280L620 271L616 293Z" fill="#fff"/>
          <g v-if="last.special||last.ko" stroke="#fff" fill="none" stroke-width="6">
            <ellipse v-for="x in [370,448,526]" :key="x" :cx="x" cy="282" rx="24" ry="76"/>
          </g>
        </g>
      </g>
      <g v-if="fight && last.special && (last.hero===0 || last.hero===2)" :transform="'translate('+(last.side?691:209)+' 250)'">
        <g class="aegis" :stroke="beam" stroke-width="7" fill="none">
          <path v-if="last.hero===0" d="M0-151L132-91V5Q132 94 0 146Q-132 94-132 5V-91Z"/>
          <path v-else v-for="i in 6" :key="i" :transform="'rotate('+(i*60)+') translate(0 -108)'" d="M-14 0H14M0-14V14"/>
        </g>
      </g>
      <g :transform="'translate('+(fight ? last.side?225:675 : 450)+' 225)'">
        <g class="burst">
          <path v-for="j in 14" :key="j" :transform="'rotate('+j*25.7+')'" d="M-6-69L0-148L6-82Z" :fill="j%2 ? '#fff' : '#ffdc47'"/>
        </g>
        <text class="hit" :y="fight ? 76 : -50" text-anchor="middle" font-weight="1000" stroke-width="10" stroke="#30134b" paint-order="stroke" fill="#ffe876" font-size="57">{{ fight ? '−'+last.damage : '+'+last.value }}</text>
      </g>
    </g>
    <g v-if="fight && last" :key="pulse+'title'" class="call">
      <text x="450" y="163" text-anchor="middle" fill="#fff5bb" font-size="47" font-style="italic" font-weight="1000" stroke="#361947" paint-order="stroke" stroke-width="11">{{ last.ko && last.special ? fighters[last.hero].skill+' · 绝杀' : last.title }}</text>
    </g>
  </svg>
</div>
</template>
<style scoped>
.scene {position:relative;overflow:hidden;aspect-ratio:2}
.stage-art {position:relative;width:100%;display:block}
.down {transform:translate(0,47px) rotate(-32deg);opacity:.73;filter:grayscale(.6)}
.hit,.burst,.shot,.call,.aegis {opacity:0}
.shot {filter:drop-shadow(0 0 12px currentColor);transform-origin:266px 283px}
.super {scale:1 1.9}
@media(prefers-reduced-motion:no-preference) {
.down {transition:transform .45s .18s}
.victory {animation:jump .55s .35s ease-out 2}
.orbit {animation:orbit 5s linear infinite}
.star {animation:jump 2s ease-in-out infinite}
.dash {animation:dash .4s ease-out}
.strike {animation:strike .28s .13s ease-out}
.shot {animation:blast .43s ease-out}
.super,.signature {animation-duration:.68s}
.signature {animation-name:launch}
.burst {animation:burst .42s .12s ease-out}
.hit,.call,.aegis {animation:hit .68s ease-out}
}
@keyframes jump {50% {translate:0 -20px}}
@keyframes dash {35% {translate:24px -5px;rotate:6deg}}
@keyframes strike {40% {translate:-14px 4px;rotate:-6deg}}
@keyframes orbit {to {stroke-dashoffset:-340}}
@keyframes launch {0% {transform:translateX(-180px) scale(.25);opacity:0}35%,66% {transform:translateX(0);opacity:1}100% {transform:translateX(50px);opacity:0}}
@keyframes blast {0% {transform:scaleX(.05);opacity:0}30%,60% {opacity:1;transform:scaleX(1)}100% {opacity:0;transform:scaleX(1.2)}}
@keyframes burst {0% {opacity:1;scale:.25}100% {opacity:0;scale:1.15}}
@keyframes hit {0% {opacity:0;translate:0 6px}20%,68% {opacity:1}100% {opacity:0;translate:0 -57px}}
</style>
