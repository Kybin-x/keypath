<script setup>
import ArenaHero from './ArenaHero.vue'
import WorldLayer from './WorldLayer.vue'
defineProps({hero:Number,scene:Number,score:Number,title:String,win:Boolean})
</script>

<template>
  <div class="result-stage" :class="{victory:win}" role="status">
    <WorldLayer :scene="scene"/>
    <div class="lights" aria-hidden="true"></div>
    <div class="deck" aria-hidden="true"></div>
    <ArenaHero :hero="hero" :rank="win?3:1" class="champion"/>
    <svg v-if="win" class="stars" viewBox="0 0 260 80" aria-hidden="true">
      <defs>
        <linearGradient id="sunrise" x2="0" y2="1">
          <stop stop-color="#ffffce"/><stop offset=".45" stop-color="#ffd72e"/><stop offset="1" stop-color="#ff8d09"/>
        </linearGradient>
        <path id="prize" d="M0-30 10-11 32-8 16 8 20 30 0 20-20 30-16 8-32-8-10-11Z" stroke="#fff6bb" stroke-width="4" stroke-linejoin="round" fill="url(#sunrise)"/>
      </defs>
      <use href="#prize" transform="translate(65 51) rotate(-18) scale(.62)"/>
      <use href="#prize" transform="translate(130 34)"/>
      <use href="#prize" transform="translate(195 51) rotate(18) scale(.62)"/>
    </svg>
    <div class="caption">
      <h2>{{title}}</h2>
      <strong>{{score}} <small>分</small></strong>
      <slot/>
    </div>
  </div>
</template>

<style scoped>
.result-stage {position:relative;isolation:isolate;overflow:hidden;border-radius:18px;background:#1b2559;color:white;text-align:center;--shine:#81e6ff}
.victory {--shine:#ffe069}
.result-stage::after {content:'';position:absolute;inset:0;background:linear-gradient(#0c124458,transparent 38%,#101344ee 77%,#10143f);pointer-events:none}
.lights {position:absolute;width:135%;aspect-ratio:1;left:50%;top:140px;translate:-50% -50%;background:repeating-conic-gradient(#fff3 0 7deg,transparent 7deg 18deg);mask-image:radial-gradient(#000 10%,transparent 55%)}
.deck {position:absolute;top:188px;left:50%;translate:-50%;height:44px;width:min(65%,295px);border-radius:50%;background:radial-gradient(#ffeab4,#584b98 64%,#312966 65%);border:4px solid var(--shine);box-shadow:0 0 26px var(--shine),0 10px 0 #413c77,0 13px 0 var(--shine)}
.champion {display:block;position:relative;z-index:1;width:175px;margin:59px auto 0;filter:drop-shadow(0 4px 9px #15134482)}
.stars {position:absolute;z-index:1;width:212px;top:10px;left:50%;margin-left:-106px;filter:drop-shadow(0 3px 0 #a95210) drop-shadow(0 0 10px #ffcf6f)}
.caption {position:relative;z-index:1;padding:20px 12px;line-height:1.4;overflow-wrap:anywhere;text-shadow:0 2px 6px #17163c}
.caption h2 {font-size:clamp(26px,4vw,36px);letter-spacing:.08em;color:var(--shine);font-weight:1000;margin:0;text-shadow:0 3px 0 #562e60,0 0 25px #fff5}
.caption strong {font-size:30px;font-weight:900;display:block;margin-bottom:5px;font-variant-numeric:tabular-nums}
.caption small {font-size:15px}
@media(prefers-reduced-motion:no-preference) {
  .victory .lights {animation:rotate 23s linear infinite}
  .victory .stars {animation:rise .5s .18s backwards}
  .caption {animation:rise .35s ease-out}
}
@keyframes rotate {to{rotate:360deg}}
@keyframes rise {from{translate:0 14px;opacity:0}70%{scale:1.08}}
</style>
