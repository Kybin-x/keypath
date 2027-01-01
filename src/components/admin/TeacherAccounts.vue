<script setup>
import { computed, ref } from 'vue'
import { NInput, NSelect, NButton, NTag, NModal, NPopconfirm, NEmpty, useMessage } from 'naive-ui'
import { supabase } from '../../lib/supabase'
import { useUserStore } from '../../stores/user'
import SiteIcon from '../SiteIcon.vue'
import AdminToolbar from './AdminToolbar.vue'

const props = defineProps({ teachers: Array, classes: Array })
const emit = defineEmits(['reload', 'openClass'])
const user = useUserStore()
const message = useMessage()
const query = ref('')
const filter = ref(null)
const filters = [
  { label: '已分配班级', value: 'assigned' },
  { label: '未分配班级', value: 'unassigned' },
  { label: '超级管理员', value: 'super' },
]
const roster = computed(() => {
  const groups = new Map()
  for (const c of props.classes) {
    if (!groups.has(c.teacher_id)) groups.set(c.teacher_id, [])
    groups.get(c.teacher_id).push(c)
  }
  return props.teachers.map(t => ({ ...t, classes: groups.get(t.id) || [] }))
})
const visible = computed(() => {
  const term = query.value.trim().toLowerCase()
  return roster.value.filter(t => {
    const group = t.role === 'super' ? 'super' : t.classes.length ? 'assigned' : 'unassigned'
    return (!filter.value || filter.value === group) &&
      [t.name, t.student_no, ...t.classes.map(c => c.name)].some(v => String(v ?? '').toLowerCase().includes(term))
  })
})

const form = ref(null)
const busy = ref(false)
function edit(t) {
  if (!user.isSuper || busy.value || (t && t.role !== 'teacher')) return
  form.value = { id: t?.id, name: t?.name || '', account: t?.student_no || '', password: '' }
}
async function save() {
  if (!form.value || !user.isSuper || busy.value) return
  const { id, password } = form.value
  const name = form.value.name.trim()
  const account = form.value.account.trim()
  if (!name || (!id && (!account || !password.trim()))) return message.warning('请填写完整的教师信息')
  busy.value = true
  try {
    if (id) {
      const { error } = await supabase.from('users').update({ name }).eq('id', id).eq('role', 'teacher').select('id').single()
      if (error) throw error
    } else {
      const { data, error } = await supabase.rpc('fn_create_teacher', {
        p_actor: user.user.id, p_account: account, p_name: name, p_password: password,
      })
      if (error || !data?.ok) throw error || new Error(data?.msg || '创建失败')
    }
    message.success(id ? '教师姓名已更新' : '教师账号已创建')
    form.value = null
    filter.value = null
    query.value = ''
    emit('reload')
  } catch (error) {
    message.error(error.message)
  } finally {
    busy.value = false
  }
}
async function changeAccount(t, action) {
  if (!user.isSuper || t.role !== 'teacher' || busy.value) return
  const reset = action === 'reset'
  busy.value = true
  try {
    const { data, error } = await supabase.rpc(reset ? 'fn_reset_password' : 'fn_delete_teacher', {
      p_actor: user.user.id, p_user_id: t.id,
    })
    if (error || !data?.ok) throw error || new Error(data?.msg || '操作失败')
    message.success(reset ? t.name + ' 的密码已重置为 123' : '已删除教师账号')
    if (!reset) emit('reload')
  } catch (error) {
    message.error(error.message)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <AdminToolbar v-model="query" placeholder="搜索姓名、账号或班级" :count="'共 ' + visible.length + ' 个账号'">
    <n-select v-model:value="filter" clearable placeholder="账号筛选" :options="filters"/>
    <template #actions>
      <n-button type="primary" @click="edit()" :disabled="busy"><template #icon><SiteIcon name="plus" :size="17"/></template>新增教师</n-button>
    </template>
  </AdminToolbar>
  <div class="roster" role="table" aria-label="教师账号列表">
    <div class="row labels" role="row">
      <span v-for="label in ['教师姓名','登录账号','角色','管理班级','操作']" :key="label" role="columnheader">{{ label }}</span>
    </div>
    <div class="row" role="row" v-for="t in visible" :key="t.id">
      <div class="identity" role="cell">
        <span aria-hidden="true" class="avatar" :class="{ admin:t.role === 'super' }">{{ t.name?.slice(0,1) }}</span>
        <strong>{{ t.name }}</strong>
      </div>
      <code role="cell">{{ t.student_no }}</code>
      <div class="role" role="cell">
        <n-tag size="small" round :bordered="false" :type="t.role === 'super' ? 'warning' : 'info'">{{ t.role === 'super' ? '超级管理员' : '教师' }}</n-tag>
      </div>
      <div class="groups" role="cell">
        <button v-for="c in t.classes" :key="c.id" @click="emit('openClass', c.id)" :title="'查看' + c.name + '学生名单'">{{ c.name }} <SiteIcon name="next" :size="12"/></button>
        <span v-if="!t.classes.length">未分配班级</span>
      </div>
      <div class="controls" role="cell">
        <template v-if="t.role === 'teacher'">
          <n-button text type="primary" :disabled="busy" @click="edit(t)">改名</n-button>
          <n-popconfirm @positive-click="changeAccount(t, 'reset')">
            <template #trigger><n-button text :disabled="busy">重置密码</n-button></template>
            确认将 {{ t.name }}（{{ t.student_no }}）的密码重置为 123？
          </n-popconfirm>
          <n-popconfirm @positive-click="changeAccount(t, 'delete')">
            <template #trigger><n-button text type="error" :disabled="busy">删除</n-button></template>
            确认删除教师账号 {{ t.name }}（{{ t.student_no }}）？此操作无法撤销。
          </n-popconfirm>
        </template>
        <span v-else>管理员账号</span>
      </div>
    </div>
    <n-empty v-if="!visible.length" description="没有匹配的账号"/>
  </div>
  <n-modal :show="!!form" preset="card" :title="form?.id ? '修改教师姓名' : '新增教师账号'"
    style="width:min(440px,94vw)" :mask-closable="false" :closable="!busy" :close-on-esc="!busy"
    @update:show="v => !v && !busy && (form = null)">
    <form v-if="form" autocomplete="off" @submit.prevent="save">
      <label>登录账号<n-input v-model:value="form.account" :disabled="!!form.id" placeholder="请输入登录账号" :input-props="{ name:'teacher-account', autocomplete:'off' }"/></label>
      <label>教师姓名<n-input v-model:value="form.name" placeholder="请输入姓名" :input-props="{ name:'teacher-display', autocomplete:'off' }"/></label>
      <label v-if="!form.id">初始密码<n-input v-model:value="form.password" type="password" show-password-on="click" placeholder="设置初始密码" :input-props="{ name:'teacher-new-password', autocomplete:'new-password' }"/></label>
      <footer>
        <n-button :disabled="busy" @click="form = null">取消</n-button>
        <n-button type="primary" attr-type="submit" :loading="busy">{{ form.id ? '保存姓名' : '创建账号' }}</n-button>
      </footer>
    </form>
  </n-modal>
</template>

<style scoped>
.roster { border:1px solid var(--kp-line); border-radius:14px; overflow:hidden; color:var(--kp-text); }
.row { display:grid; grid-template-columns:1.2fr 1fr 105px 2.6fr 178px; align-items:center; gap:16px; padding:17px 20px; overflow-wrap:anywhere; }
.row + .row { border-top:1px solid var(--kp-line); }
.labels,.row:hover { background:var(--kp-subtle); }
.labels,.groups,.controls span { color:var(--kp-muted); font-size:13px; }
.labels { padding-block:12px; font-weight:600; }
.identity,.controls,.groups,footer { display:flex; align-items:center; gap:10px; }
.controls { gap:16px; }
.groups { flex-wrap:wrap; gap:6px; }
.groups button { display:inline-flex; align-items:center; gap:4px; font:inherit; background:var(--kp-subtle); color:var(--kp-text); cursor:pointer; border:1px solid var(--kp-line); border-radius:7px; padding:4px 8px; }
.groups button:hover { color:var(--kp-primary); border-color:currentColor; }
code { font-size:14px; }
.avatar { flex:none; display:grid; place-items:center; width:36px; height:36px; border-radius:50%; color:#285bb9; background:#e6efff; font-weight:700; font-size:16px; }
.row:nth-child(3n) .avatar { color:#00786d; background:#d9f6ee; }
.row:nth-child(3n+1) .avatar { color:#8142bb; background:#f3e7ff; }
.row .avatar.admin { color:#a75e08; background:#fff0cf; }
label { display:grid; gap:5px; margin-bottom:16px; }
footer { margin-top:24px; justify-content:flex-end; }
@media(max-width:950px) {
  .roster { border:none; display:grid; grid-template-columns:repeat(auto-fit,minmax(min(310px,100%),1fr)); gap:12px; }
  .row.labels { display:none; }
  .row { border:1px solid var(--kp-line); border-radius:12px; padding:14px; grid-template-columns:1fr auto; gap:6px 10px; }
  .role { grid-column:2; grid-row:1; }
  code { font-size:13px; margin-left:46px; margin-top:-10px; color:var(--kp-muted); }
  .groups,.controls { grid-column:1/-1; padding-top:8px; }
  .controls { margin-top:6px; border-top:1px solid var(--kp-line); justify-content:flex-end; min-height:28px; }
}
</style>
