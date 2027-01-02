<script setup>
import { ref, computed } from 'vue'
import { NButton, NEmpty, NInput, NInputNumber, NModal, NSelect, useMessage } from 'naive-ui'
import { supabase } from '../../lib/supabase'
import { matches } from '../../lib/teaching'
import { glyphs } from '../../data/badgeIcons'
import AchievementBadge from '../AchievementBadge.vue'
import AdminToolbar from './AdminToolbar.vue'
const props = defineProps({ items:Array })
const emit = defineEmits(['saved'])
const message = useMessage()
const query = ref('')
const category = ref(null)
const draft = ref(null)
const busy = ref(false)
const units = { cpm:'字/分', wpm:'WPM', accuracy:'%', retry:'次', streak:'天', slow_start:'字/分' }
const categories = computed(() => [...new Set(props.items.map(a => a.category))].map(value => ({ value, label:value })))
const visible = computed(() => props.items.filter(a => (!category.value || category.value === a.category) && matches(query.value,a.title,a.description)))
const icons = Object.keys(glyphs)
function threshold(value) {
  const a = draft.value
  if (value != null && a.threshold != null) {
    a.description = a.description.replace(/\d+(?:\.\d+)?/g, n => Number(n) === Number(a.threshold) ? String(value) : n)
  }
  a.threshold = value
}
async function save() {
  if (busy.value) return
  const a = draft.value
  if (!a.title.trim() || !a.description.trim() || !a.icon.trim() || (units[a.rule_type] && !a.threshold)) return message.warning('请填写完整成就内容')
  busy.value = true
  try {
    const fields = { title:a.title.trim(), description:a.description.trim(), threshold:a.threshold, icon:a.icon.trim() }
    const {error} = await supabase.from('achievements').update(fields).eq('id',a.id).select('id').single()
    if (error) throw error
    emit('saved',{ ...a, ...fields })
    draft.value = null
    message.success('成就已保存')
  } catch(e) { message.error(e.message) }
  finally { busy.value = false }
}
</script>
<template>
  <AdminToolbar v-model="query" placeholder="搜索成就名称或说明" :count="'共 ' + visible.length + ' 枚徽章'">
    <n-select v-model:value="category" clearable placeholder="全部类别" :options="categories"/>
  </AdminToolbar>
  <div class="gallery">
    <button v-for="a in visible" :key="a.id" @click="draft = {...a}">
      <AchievementBadge :badge="a" :size="65"/>
      <div>
        <small>{{ a.category }} {{ a.hidden ? '· 解锁前隐藏' : '' }}</small>
        <strong>{{ a.title }}</strong>
        <span>{{ a.description }}</span>
      </div>
      <em>编辑</em>
    </button>
  </div>
  <n-empty v-if="!visible.length" description="没有匹配的成就"/>
  <n-modal :show="!!draft" :closable="!busy" :mask-closable="false" :close-on-esc="!busy" @update:show="v => !v && (draft=null)" preset="card" title="编辑徽章" style="width:min(480px,94vw)">
    <div v-if="draft" class="editor">
      <div class="preview"><AchievementBadge :badge="draft" :size="78"/><strong>{{ draft.title }}</strong></div>
      <div class="palette">
        <button v-for="icon in icons" :key="icon" @click="draft.icon=icon" :aria-label="icon" :aria-pressed="draft.icon===icon">
          <AchievementBadge :badge="{...draft, icon}" :size="36"/>
        </button>
      </div>
      <label>自定义图标<n-input v-model:value="draft.icon" placeholder="输入一个表情" /></label>
      <label>成就名称<n-input v-model:value="draft.title"/></label>
      <label v-if="units[draft.rule_type]">触发条件
        <n-input-number :value="Number(draft.threshold)" :min="1" :precision="0" :max="draft.rule_type==='accuracy'?100:undefined" @update:value="threshold">
          <template #suffix>{{ units[draft.rule_type] }}</template>
        </n-input-number>
      </label>
      <label>解锁说明<n-input v-model:value="draft.description"/></label>
      <n-button type="primary" :loading="busy" @click="save">保存徽章</n-button>
    </div>
  </n-modal>
</template>
<style scoped>
.gallery { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,295px),1fr)); gap:12px; }
.gallery button,.palette button { background:transparent; border-radius:14px; border:1px solid var(--kp-line); cursor:pointer; font:inherit; color:var(--kp-text); }
.gallery button,.preview { display:flex; align-items:center; padding:15px 12px; gap:12px; text-align:left; overflow-wrap:anywhere; }
.gallery button:hover,.palette button:hover,.palette button[aria-pressed=true] { border-color:var(--kp-primary); background:var(--kp-subtle); }
strong { display:block; font-size:17px; margin:3px 0; }
small,span { color:var(--kp-muted); font-size:12px; }
em { margin-left:auto; color:var(--kp-primary); font-size:13px; white-space:nowrap; font-style:normal; align-self:flex-start; }
.palette { display:grid; grid-template-columns:repeat(auto-fit,minmax(40px,1fr)); gap:4px; }
.palette button { padding:4px 0; }
.editor { display:grid; gap:14px; }
.preview { background:var(--kp-subtle); border-radius:12px; }
label { display:grid; grid-template-columns:88px 1fr; align-items:center; }
</style>
