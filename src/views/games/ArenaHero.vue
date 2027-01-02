<script setup>
import { computed, h, useId } from 'vue'
import { heroIndex } from '../../lib/arcade'

const props = defineProps({
  hero: { type: Number, default: 0 },
  rank: { type: Number, default: 1 },
  rope: Boolean,
  still: Boolean,
  attacking: Boolean,
})
const gold = useId()
const fur = useId()

// 共用 1254 × 1254 素材坐标。各角色的裁切框保留毛边，尾巴单独定位。
const skins = [
  {
    src: '/art/frost-cat.webp',
    face: '21 26 619 594', body: '639 105 588 508',
    tail: '61 637 504 603', paw: '626 746 573 318',
    tailBox: { x: -149, y: -40, width: 124, height: 148 },
    fur: ['#fff', '#e6efff', '#849ec8'], jewel: ['#144dca', '#91efff'],
  },
  {
    src: '/art/flame-fox.webp',
    face: '16 0 630 620', body: '645 95 578 510',
    tail: '18 630 592 624', paw: '665 740 535 320',
    tailBox: { x: -161, y: -40, width: 141, height: 145 },
    fur: ['#ffb440', '#ee7010', '#ac3907'], jewel: ['#ce1536', '#ffaf86'],
  },
  {
    src: '/art/bamboo-panda.webp',
    face: '17 42 629 602', body: '644 105 588 532',
    tail: '59 710 496 496', paw: '636 746 579 342',
    tailBox: { x: -117, y: 16, width: 78, height: 78 },
    fur: ['#575059', '#282529', '#17151a'], jewel: ['#008463', '#afff9c'],
  },
  {
    src: '/art/rabbit.webp',
    face: '48 10 594 697', body: '645 115 592 540',
    tail: '63 760 499 481', paw: '627 789 588 335',
    tailBox: { x: -112, y: 18, width: 75, height: 72 },
    fur: ['#e4c3ff','#b986dc','#813ea1'], jewel: ['#922fe2','#eddcff'],
    faceBox: { x: -97, y: -185, width: 196, height: 222 },
  },
  {
    src: '/art/tiger.webp',
    face: '12 20 631 598', body: '643 87 590 526',
    tail: '24 626 602 610', paw: '639 731 566 334',
    tailBox: { x: -156, y: -29, width: 133, height: 135 },
    fur: ['#ffe963','#ffac12','#a95014'], jewel: ['#c86a08','#fffada'],
  },
  {
    src: '/art/squirrel.webp',
    face: '64 31 580 582', body: '643 100 585 505',
    tail: '27 622 588 615', paw: '648 738 568 332',
    tailBox: { x: -165, y: -46, width: 143, height: 151 },
    fur: ['#efac7c','#b85119','#793819'], jewel: ['#f12b7a','#ffe2ee'],
  },
]
const defaultFace = { x: -105, y: -168, width: 216, height: 202 }
const skin = computed(() => skins[heroIndex(props.hero)])
function Part({ name, x, y, width, height }) {
  return h('svg', {
    x, y, width, height, viewBox: skin.value[name], overflow: 'hidden', preserveAspectRatio: 'none',
  }, [h('image', { href: skin.value.src, width: 1254, height: 1254 })])
}
</script>

<template>
  <svg viewBox="-165 -184 330 320" class="hero" aria-hidden="true" overflow="visible">
    <g :class="{ moving: !still, pulling: rope, punching: attacking }">
      <defs>
        <linearGradient :id="gold" x2=".25" y2="1">
          <stop stop-color="#fffde1"/>
          <stop offset=".38" stop-color="#ffda48"/>
          <stop offset=".72" stop-color="#ff9718"/>
          <stop offset="1" stop-color="#af4608"/>
        </linearGradient>
        <linearGradient :id="fur" x2="0" y2="1">
          <stop :stop-color="skin.fur[0]"/>
          <stop offset=".6" :stop-color="skin.fur[1]"/>
          <stop offset="1" :stop-color="skin.fur[2]"/>
        </linearGradient>
      </defs>
      <g class="brush">
        <Part name="tail" v-bind="skin.tailBox"/>
      </g>
      <g v-if="rank >= 3" :fill="'url(#'+gold+')'" stroke="#fff5bb" stroke-width="3">
        <path v-for="i in [0,1,2]" :key="i" :transform="'rotate('+(-i*19)+' -38 36)'"
          d="M-38 15Q-114-14-147-87Q-155-8-38 40Z"/>
      </g>
      <Part name="body" x="-82" y="-21" width="166" height="145"/>
      <path v-if="!rope" :fill="'url(#'+fur+')'" d="M29 16Q51 11 82 10L85 40Q57 55 37 51Z"/>
      <g class="face">
        <Part name="face" v-bind="skin.faceBox || defaultFace"/>
        <g v-if="rank >= 2" transform="translate(2 -136) rotate(-5)" stroke-linejoin="round">
          <path d="M-42 14L-53-26L-22-10L0-43L22-10L53-26L42 14Q0 6-42 14Z"
            :fill="'url(#'+gold+')'" stroke="#c36b12" stroke-width="3"/>
          <path d="M-42 9Q0 1 42 9M-48-19L-22-5L0-36L22-5L48-19" fill="none" stroke="#fff5b2" stroke-width="4"/>
          <path d="M-11-9L0-24L11-9L0 4Z" :fill="skin.jewel[0]" stroke="#fff8ca" stroke-width="2"/>
          <path d="M-7-9L0-19L-2-7Z" :fill="skin.jewel[1]"/>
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
  </svg>
</template>

<style scoped>
.hero { display: block; pointer-events: none }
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
