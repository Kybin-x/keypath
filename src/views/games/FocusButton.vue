<script setup>
import {onBeforeUnmount,onMounted,ref} from 'vue'
import {NButton} from 'naive-ui'
const supported = typeof document!=='undefined' && document.fullscreenEnabled
const active = ref(false)
function sync(){ active.value=!!document.fullscreenElement }
onMounted(()=>document.addEventListener('fullscreenchange',sync))
onBeforeUnmount(()=>document.removeEventListener('fullscreenchange',sync))
async function toggle(event){
  const root=event.currentTarget.closest('.arena,.shell')
  try {
    if(document.fullscreenElement) await document.exitFullscreen()
    else await root.requestFullscreen()
  } catch { return }
  root.querySelector('input:not([disabled]):not([type=radio]),#bomb-input')?.focus()
}
</script>
<template>
  <n-button v-if="supported" size="small" @mousedown.prevent @click="toggle">{{ active?'退出全屏':'全屏' }}</n-button>
</template>
<style>
:is(.shell,.arena):fullscreen {height:100%;width:100%;max-width:none;box-sizing:border-box;padding:clamp(10px,2vw,32px) max(12px,calc((100vw - 1200px)/2));overflow:auto;background:var(--kp-surface);color:var(--kp-text)}
</style>
