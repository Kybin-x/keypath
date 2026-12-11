import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import Admin from '../src/views/Admin.vue'

const state = vi.hoisted(() => ({ tables: {}, isSuper: false, updates: [], failRecords: false, error: vi.fn() }))
vi.mock('echarts', () => ({}))
vi.mock('../src/stores/user', () => ({ useUserStore: () => ({ user: { id: 'teacher' }, isTeacher: true, isSuper: state.isSuper }) }))
vi.mock('naive-ui', async importOriginal => ({
  ...await importOriginal(), useMessage: () => ({ error: state.error, success: vi.fn(), warning: vi.fn() }),
}))
vi.mock('../src/lib/supabase', () => ({ supabase: {
  from(table) {
    const filters = []
    let from = 0, to = 999, single = false
    const q = {
      update: fields => { state.updates.push({ table, fields }); return q },
      single: () => { single = true; return q },
      select: () => q, order: () => q, limit: () => q,
      eq: (key, value) => { filters.push(r => r[key] === value); return q },
      in: (key, values) => { filters.push(r => values.includes(r[key])); return q },
      range: (start, end) => { from = start; to = end; return q },
      maybeSingle: () => { single = true; return q },
      then(resolve) {
        const data = (state.tables[table] || []).filter(row => filters.every(f => f(row))).slice(from, to + 1)
        return Promise.resolve(table === 'task_records' && state.failRecords
          ? { data: null, error: new Error('读取失败') }
          : { data: single ? data[0] || null : data, error: null }).then(resolve)
      },
    }
    return q
  },
} }))
let wrapper
beforeEach(() => {
  state.failRecords = false; state.isSuper = false; state.updates = []
  state.tables = {
    users: [{ id: 'student', role: 'student', name: '测试学生', student_no: '01' }],
    tasks: [{ id: 'latest', title: '最新任务', score_rule: 'best' }],
    task_students: Array.from({ length: 1002 }, (_, i) => ({ task_id: 'task-' + i, student_id: 'student' })),
    task_records: Array.from({ length: 1002 }, (_, i) => ({ id: String(i), task_id: 'old', student_id: 'student', cpm: 1 })),
  }
  state.tables.task_records.push({ id: 'new', task_id: 'latest', student_id: 'student', cpm: 45, submitted_at: '2026-12-09' })
})
afterEach(() => wrapper?.unmount())
async function setup() {
  wrapper = shallowMount(Admin)
  await flushPromises()
  return wrapper.vm.$.setupState
}
it('教师页面完整加载超过1000条的成绩和任务分配，打开详情后重新读取新提交', async () => {
  const vm = await setup()
  expect(vm.records).toHaveLength(1003)
  expect(vm.taskStudents).toHaveLength(1002)
  state.tables.task_records.push({ id: 'newer', task_id: 'latest', student_id: 'student', cpm: 55, submitted_at: '2026-12-10' })
  vm.viewTask = state.tables.tasks[0]
  await flushPromises()
  expect(vm.taskDetailRecs).toHaveLength(1)
  expect(vm.taskDetailRecs[0]).toMatchObject({ cpm: 55, stu: { name: '测试学生' } })
  expect(vm.detailLoading).toBe(false)
})
it('成绩详情读取失败显示错误并保留已有成绩，重试恢复', async () => {
  const vm = await setup()
  state.failRecords = true
  vm.viewTask = state.tables.tasks[0]
  await flushPromises()
  expect(vm.detailError).toContain('读取失败')
  expect(vm.records).toHaveLength(1003)
  state.failRecords = false
  await vm.refreshDetail()
  expect(vm.detailError).toBe('')
  expect(vm.taskDetailRecs[0].cpm).toBe(45)
})

it('指定共享文稿保留在教师列表和任务选项中，编辑权限只属于所有者', async () => {
  state.tables.texts = [
    { id: 'own', owner_id: 'teacher', source: 'builtin', title: '自己的', content: '自己的' },
    { id: 'shared', owner_id: 'admin', source: 'builtin', title: '指定共享', content: '共享', is_global: false, shared_teacher_ids: ['teacher'] },
  ]
  const vm = await setup()
  expect(vm.visibleTexts.map(t => t.id)).toEqual(['own', 'shared'])
  expect(vm.taskTextOptions.map(t => t.value)).toContain('shared')
  expect(vm.canEditText(state.tables.texts[0])).toBe(true)
  expect(vm.canEditText(state.tables.texts[1])).toBe(false)
  vm.editText(state.tables.texts[1]); expect(vm.showText).toBe(false)
})
it('管理员保存指定教师范围，切换为全站时清除指定列表', async () => {
  state.isSuper = true
  state.tables.texts = [{ id: 'shared', owner_id: 'admin', title: '共享', content: '共享' }]
  const vm = await setup()
  vm.editSharing(vm.texts[0]); vm.sharingScope = 'selected'; vm.sharingTeachers = ['teacher']
  await vm.saveSharing()
  expect(state.updates.at(-1)).toEqual({ table: 'texts', fields: { is_global: false, shared_teacher_ids: ['teacher'] } })
  vm.editSharing(vm.texts[0]); vm.sharingScope = 'global'; await vm.saveSharing()
  expect(state.updates.at(-1).fields).toEqual({ is_global: true, shared_teacher_ids: [] })
})
