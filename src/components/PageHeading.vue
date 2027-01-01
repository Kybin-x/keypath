<script setup>
defineProps({ title: String, art: String })
</script>

<template>
  <header class="page-heading">
    <img v-if="art" :src="`/brand/${art}.webp`" alt="" :class="{ large:['coach','champion','notes'].includes(art) }">
    <div class="caption">
      <h2>{{ title }}</h2>
      <div v-if="$slots.default" class="detail"><slot /></div>
    </div>
    <div v-if="$slots.action" class="action"><slot name="action"/></div>
  </header>
</template>

<style scoped>
.page-heading { display:flex; gap:15px; align-items:center; margin:0 0 20px; }
img { width:60px; height:60px; object-fit:contain; filter:drop-shadow(0 4px 4px #1e5d9820); }
.large { width:80px; height:80px; }
.caption { flex:1; min-width:0; }
h2 { margin:0; font-size:26px; font-weight:800; }
.detail { color:var(--kp-muted); font-size:14px; margin-top:3px; }
.action { flex:none; }
@media(max-width:650px),(max-height:780px) {
  .page-heading { gap:9px; margin-bottom:14px; }
  .page-heading img { width:46px; height:46px; }
  h2 { font-size:20px; }
  .detail { font-size:12px; }
}
@media(max-width:520px) {
  .page-heading:has(.action) .detail { display:none; }
}
</style>
