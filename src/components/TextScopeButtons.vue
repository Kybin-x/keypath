<script setup>
import { NButton, NSpace } from 'naive-ui'
defineProps({ scope: { type: String, default: '' }, disabled: Boolean })
defineEmits(['select'])
const scopes = [
  { value: 'private', label: '私有', title: '仅所属教师及其学生可见' },
  { value: 'global', label: '全站', title: '全站通用' },
  { value: 'selected', label: '指定', title: '选择可使用文稿的教师及其学生' },
]
</script>
<template>
  <n-space :size="4" :wrap="false" aria-label="文稿可见范围">
    <n-button v-for="item in scopes" :key="item.value" size="tiny" secondary
      :type="scope === item.value ? 'primary' : 'default'" :aria-pressed="scope === item.value"
      :title="item.title" :disabled="disabled" @click="$emit('select', item.value)">{{ item.label }}</n-button>
  </n-space>
</template>
