<script setup>
import { h, useId } from 'vue'

defineProps({ rank: Number, rope: Boolean, still: Boolean, attacking: Boolean })
const gold = useId()
const fur = useId()

// Source rectangles in the shared 1254 px sprite sheet. Limb pivots use arena coordinates.
const parts = {
  face: '16 0 630 620',
  body: '645 95 578 510',
  tail: '18 630 592 624',
  paw: '665 740 535 320',
}
function Part({ name, x, y, width, height }) {
  return h('svg', {
    x, y, width, height, viewBox: parts[name], overflow: 'hidden', preserveAspectRatio: 'none',
  }, [h('image', { href: '/art/flame-fox.webp', width: 1254, height: 1254 })])
}
</script>

<template>
  <g :class="{ moving: !still, pulling: rope, punching: attacking }">
    <defs>
      <linearGradient :id="gold" x2=".25" y2="1">
        <stop stop-color="#fffde1"/>
        <stop offset=".38" stop-color="#ffda48"/>
        <stop offset=".72" stop-color="#ff9718"/>
        <stop offset="1" stop-color="#af4608"/>
      </linearGradient>
      <linearGradient :id="fur" x2="0" y2="1">
        <stop stop-color="#ffb440"/>
        <stop offset=".6" stop-color="#ee7010"/>
        <stop offset="1" stop-color="#ac3907"/>
      </linearGradient>
    </defs>
    <g class="brush">
      <Part name="tail" x="-161" y="-40" width="141" height="145"/>
    </g>
    <g v-if="rank >= 3" :fill="'url(#'+gold+')'" stroke="#fff5bb" stroke-width="3">
      <path v-for="i in [0,1,2]" :key="i" :transform="'rotate('+(-i*19)+' -38 36)'"
        d="M-38 15Q-114-14-147-87Q-155-8-38 40Z"/>
    </g>
    <Part name="body" x="-82" y="-21" width="166" height="145"/>
    <path v-if="!rope" :fill="'url(#'+fur+')'" d="M29 16Q51 11 82 10L85 40Q57 55 37 51Z"/>
    <g class="face">
      <Part name="face" x="-105" y="-168" width="216" height="202"/>
      <g v-if="rank >= 2" transform="translate(2 -136) rotate(-5)" stroke-linejoin="round">
        <path d="M-42 14L-53-26L-22-10L0-43L22-10L53-26L42 14Q0 6-42 14Z"
          :fill="'url(#'+gold+')'" stroke="#c36b12" stroke-width="3"/>
        <path d="M-42 9Q0 1 42 9M-48-19L-22-5L0-36L22-5L48-19" fill="none" stroke="#fff5b2" stroke-width="4"/>
        <path d="M-11-9L0-24L11-9L0 4Z" fill="#ce1536" stroke="#fff8ca" stroke-width="2"/>
        <path d="M-7-9L0-19L-2-7Z" fill="#ffaf86"/>
      </g>
    </g>
    <g :transform="rope ? 'translate(40 26)' : 'translate(39 13) rotate(-12)'">
      <g class="lead">
        <Part name="paw" x="0" y="0" width="90" height="54"/>
      </g>
    </g>
    <g :transform="rope ? 'translate(-64 28)' : 'translate(-85 27) rotate(-8)'">
      <g class="guard">
        <Part name="paw" x="0" y="0" width="86" height="52"/>
      </g>
    </g>
  </g>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
  .moving .brush { transform-origin: -41px 77px; animation: swish 1.4s ease-in-out infinite alternate }
  .moving .face { transform-origin: 0 12px; animation: look 1.8s ease-in-out infinite alternate }
  .moving:not(.pulling) .lead, .moving:not(.pulling) .guard { animation: ready .85s ease-in-out infinite alternate }
  .moving:not(.pulling) .guard { animation-delay: -.6s }
  .moving.punching .lead { animation: jab .38s ease-out }
  .moving.pulling .face { animation: brace 1s ease-in-out infinite alternate }
}
@keyframes swish { from { rotate: -6deg } to { rotate: 9deg } }
@keyframes look { from { rotate: -2deg; translate: 0 -3px } to { rotate: 1deg } }
@keyframes ready { to { translate: 0 -5px } }
@keyframes jab { 20% { translate: -7px 1px } 48% { translate: 25px 0 } }
@keyframes brace { to { rotate: -6deg; translate: -5px 1px } }
</style>
