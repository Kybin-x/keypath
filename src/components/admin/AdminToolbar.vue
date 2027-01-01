<script setup>
import { NInput } from 'naive-ui'
import SiteIcon from '../SiteIcon.vue'
const query = defineModel({ type: String, required: true })
defineProps({ placeholder: String, count: String })
</script>
<template>
  <div class="toolbar">
    <n-input v-model:value="query" clearable :placeholder="placeholder" :input-props="{ 'aria-label': placeholder, autocomplete: 'off' }">
      <template #prefix><SiteIcon name="search" :size="17" /></template>
    </n-input>
    <slot />
    <span class="count" role="status">{{ count }}</span>
    <slot name="actions" />
  </div>
</template>
<style scoped>
.toolbar { display:flex; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:18px; }
.n-input { width:clamp(230px,22vw,310px); }
.n-input svg,.count { color:var(--kp-muted); }
.count { font-size:13px; margin-right:auto; }
.toolbar :slotted(.n-select) { width:158px; }
@media(max-width:680px) {
  .n-input { width:100%; }
  .toolbar :slotted(.n-select) { flex:1 1 126px; min-width:0; }
  .toolbar { gap:8px; margin-bottom:12px; }
}
</style>
