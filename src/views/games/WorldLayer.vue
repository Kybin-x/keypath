<script setup>
import { scenes } from '../../lib/arcade'
defineProps({scene:Number})
</script>
<template>
  <div class="world" :style="{'--glow': scenes[scene].glow}" aria-hidden="true">
    <div :key="scene" class="land" :style="{backgroundImage:'url(/art/'+scenes[scene].art+'.webp)'}"></div>
    <div class="mist"></div>
    <i v-for="i in 20" :key="i" :class="{orb:scene===2}" :style="{left:i*47%100+'%',bottom:i*13%32-16+'%',width:3+i%5+'px',animationDuration:4+i%6+'s',animationDelay:-i*1.3+'s'}"></i>
  </div>
</template>
<style scoped>
.world,.land,.mist {position:absolute;inset:0;overflow:hidden;pointer-events:none}
.world {background:#12214a}
.land {background-position:center;background-size:cover;inset:-3%}
.mist {background:radial-gradient(ellipse at 30% 65%,var(--glow),transparent 48%);opacity:.25}
i {position:absolute;aspect-ratio:1;background:white;box-shadow:0 0 7px 2px var(--glow);border-radius:50%}
i.orb {background:transparent;border:1px solid white;scale:1.5}
@media(prefers-reduced-motion:no-preference) {
.land {animation:enter .45s ease-out, wind 14s ease-in-out infinite alternate}
.mist {animation:drift 8s ease-in-out infinite alternate}
i {animation:rise linear infinite}
}
@keyframes enter {from {opacity:.4}}
@keyframes wind {from {translate:-2% 0}to {translate:2% -1%}}
@keyframes drift {to {translate:40% 14%}}
@keyframes rise {0% {opacity:0}22% {opacity:.9}85%,100% {opacity:0;translate:25px -340px}}
</style>
