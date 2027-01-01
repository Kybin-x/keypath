import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import { localDay } from '../src/lib/records'
import TeacherAccounts from '../src/components/admin/TeacherAccounts.vue'
import Admin from '../src/views/Admin.vue'

const state = vi.hoisted(() => ({ tables: {}, isSuper: false, updates: [], mutations: [], failTextMutation: 0, failRecords: false, error: vi.fn() }))
vi.mock('echarts', () => ({}))
vi.mock('../src/stores/user', () => ({ useUserStore: () => ({ user: { id: 'teacher' }, isTeacher: true, isSuper: state.isSuper }) }))
vi.mock('naive-ui', async importOriginal => ({
  ...await importOriginal(), useMessage: () => ({ error: state.error, success: vi.fn(), warning: vi.fn() }),
}))
vi.mock('../src/lib/supabase', () => ({ supabase: {
  from(table) {
    const filters = []
    let from = 0, to = 999, single = false, mutation = null
    const q = {
      insert: input => {
        if (table === 'tasks') state.tables.tasks.push({ ...input, id: 'newTask' })
        if (table === 'task_students') {
          if (state.failAssignment) return Promise.resolve({ error: new Error('指派失败') })
          state.tables.task_students.push(...input)
        }
        filters.push(row => row.id === 'newTask')
        return q
      },
      update: fields => { mutation = "update"; state.updates.push({ table, fields }); return q },
      delete: () => { mutation = "delete"; return q },
      single: () => { single = true; return q },
      select: () => q, order: () => q, limit: () => q,
      eq: (key, value) => { filters.push(r => r[key] === value); return q },
      in: (key, values) => { filters.push(r => values.includes(r[key])); return q },
      range: (start, end) => { from = start; to = end; return q },
      maybeSingle: () => { single = true; return q },
      then(resolve) {
        const data = (state.tables[table] || []).filter(row => filters.every(f => f(row))).slice(from, to + 1)
        if (mutation) {
          state.mutations.push({ table, action: mutation, ids: data.map(r => r.id) })
          if (table === 'texts' && state.mutations.length === state.failTextMutation) return Promise.resolve({ data: null, error: new Error('保存连接失败') }).then(resolve)
        }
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
  state.failRecords = false; state.isSuper = false; state.updates = []; state.mutations = []; state.failTextMutation = 0; state.error.mockClear()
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
  vm.viewText(vm.texts[1])
  expect(vm.showTextPreview).toBe(true)
  expect(vm.previewText.content).toBe('共享')
  vm.editText(state.tables.texts[1]); expect(vm.showText).toBe(false)
})
it('管理员保存指定教师范围，切换为全站时清除指定列表', async () => {
  state.isSuper = true
  state.tables.texts = [{ id: 'shared', owner_id: 'admin', source: 'builtin', title: '共享', content: '共享' }]
  const vm = await setup()
  await vm.chooseTextScope([vm.texts[0]], 'selected'); vm.sharingTeachers = ['teacher']
  await vm.saveSharing()
  expect(state.updates.at(-1)).toEqual({ table: 'texts', fields: { is_global: false, shared_teacher_ids: ['teacher'] } })
  await vm.chooseTextScope([vm.texts[0]], 'global')
  expect(vm.showSharing).toBe(false)
  expect(state.updates.at(-1).fields).toEqual({ is_global: true, shared_teacher_ids: [] })
})

function passages(count = 3) {
  return Array.from({ length: count }, (_, i) => ({ id: `text-${i}`, owner_id: 'teacher', source: 'builtin', title: `文稿${i}`, content: '练习', category: i === 0 ? 'A' : 'B' }))
}
it('全选仅选择当前筛选中可编辑文稿，切换筛选移除隐藏选择', async () => {
  state.tables.texts = [...passages(), { id: 'readonly', owner_id: 'other', title: '共享', content: '内容', category: 'B' }]
  const vm = await setup()
  vm.toggleAllTexts(true)
  expect([...vm.textSelected]).toEqual(['text-0', 'text-1', 'text-2'])
  expect(vm.allTextsSelected).toBe(true)
  vm.tFilter.cats = ['A']; await flushPromises()
  expect([...vm.textSelected]).toEqual(['text-0'])
  vm.tFilter.cats = []; await flushPromises()
  expect(vm.someTextsSelected).toBe(true)
})
it('批量分类只提交选中文稿，成功后清除选择；支持清空分类', async () => {
  state.tables.texts = passages(); const vm = await setup()
  vm.toggleText(vm.texts[0], true); vm.toggleText(vm.texts[2], true)
  vm.bulkCategory = '专业术语'; await vm.setSelectedCategory()
  expect(state.mutations.at(-1).ids).toEqual(['text-0', 'text-2'])
  expect(vm.texts.map(t => t.category)).toEqual(['专业术语', 'B', '专业术语'])
  expect(vm.textSelected.size).toBe(0)
  vm.toggleAllTexts(true); await vm.setSelectedCategory(true)
  expect(state.updates.at(-1).fields).toEqual({ category: '' })
})
it('批量删除只移除确认选中的文稿', async () => {
  state.tables.texts = passages(); const vm = await setup()
  vm.toggleText(vm.texts[1], true); await vm.deleteSelectedTexts()
  expect(state.mutations.at(-1)).toEqual({ table: 'texts', action: 'delete', ids: ['text-1'] })
  expect(vm.texts.map(t => t.id)).toEqual(['text-0', 'text-2'])
})
it('批量更新中断后保留失败项并报告已完成数量', async () => {
  state.tables.texts = passages(101); state.failTextMutation = 2
  const vm = await setup(); vm.toggleAllTexts(true); vm.bulkCategory = '新分类'
  await vm.setSelectedCategory()
  expect(state.mutations).toHaveLength(2)
  expect(state.mutations[0].ids).toHaveLength(100)
  expect([...vm.textSelected]).toEqual(['text-100'])
  expect(vm.texts[100].category).toBe('B')
  expect(state.error).toHaveBeenCalledWith(expect.stringContaining('已完成 100 篇'))
  expect(vm.textBusy).toBe(false)
})
it('普通教师不能批量调整共享权限或修改他人的文稿', async () => {
  state.tables.texts = passages(); const vm = await setup()
  vm.toggleAllTexts(true); await vm.chooseTextScope(vm.selectedTexts, 'global')
  expect(state.updates).toHaveLength(0)
  await vm.mutateTexts([{ id: 'other', owner_id: 'other' }], { category: '禁止' }, '分类已更新')
  expect(state.updates).toHaveLength(0)
})
it('批量共享设置相同教师列表，直接切换私有无需再打开弹窗', async () => {
  state.isSuper = true; state.tables.texts = passages(); const vm = await setup()
  vm.toggleAllTexts(true); await vm.chooseTextScope(vm.selectedTexts, 'selected')
  expect(vm.sharingTargets).toHaveLength(3)
  vm.sharingTeachers = ['teacher-a', 'teacher-b']; await vm.saveSharing()
  expect(vm.texts.every(t => t.shared_teacher_ids.length === 2 && !t.is_global)).toBe(true)
  vm.toggleAllTexts(true); await vm.chooseTextScope(vm.selectedTexts, 'private')
  expect(vm.showSharing).toBe(false)
  expect(vm.texts.every(t => t.shared_teacher_ids.length === 0 && !t.is_global)).toBe(true)
})

it('成绩超时不会清空班级和学生，重新加载后恢复成绩', async () => {
  state.tables.classes = [{ id: 'c', name: '测试班' }]
  state.failRecords = true
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    const vm = await setup()
    expect(vm.classes).toEqual(state.tables.classes)
    expect(vm.students).toHaveLength(1)
    expect(vm.loadFailures).toEqual(['任务成绩'])
    state.failRecords = false
    await vm.loadAll()
    expect(vm.loadFailures).toEqual([])
    expect(vm.records).toHaveLength(1003)
    state.failRecords = true
    await vm.loadAll()
    expect(vm.records).toHaveLength(1003)
  } finally { spy.mockRestore() }
})

it('按打卡情况和学号筛选时清除隐藏选择，切换班级清空旧条件', async () => {
  state.tables.users[0].class_id = 'a'
  state.tables.users.push({ id: 'second', name: '小林', role: 'student', class_id: 'b', student_no: '02' })
  state.tables.checkins = [{ user_id: 'student', day: localDay() }]
  const vm = await setup()
  vm.toggleAll()
  vm.attendance = 'no'
  await flushPromises()
  expect([...vm.stuSelected]).toEqual(['second'])
  vm.studentSearch = '02'
  expect(vm.filteredStudents).toHaveLength(1)
  vm.openClass('a', 'students')
  expect(vm.filteredStudents.map(s => s.id)).toEqual(['student'])
  expect(vm.stuSelected.size).toBe(0)
})
it('按实际任务时间筛选，隐藏任务从批量操作中移除', async () => {
  const start = Date.now()
  state.tables.tasks = ['open', 'draft', 'closed'].map((status, id) => ({
    id, status, title: '练习', start_at: new Date(start).toISOString(), deadline: new Date(start + 1000).toISOString(),
  }))
  const vm = await setup()
  vm.taskNow = start - 1
  vm.toggleAllTasks()
  vm.statusFilter = 'upcoming'
  await flushPromises()
  expect([...vm.taskSelected]).toEqual([0])
  vm.taskNow = start
  await flushPromises()
  expect(vm.taskSelected.size).toBe(0)
  vm.statusFilter = 'closed'
  expect(vm.filteredTasks).toHaveLength(1)
  vm.taskNow = start + 1000
  expect(vm.filteredTasks).toHaveLength(2)
})
it('班级、文稿快捷布置预选对应内容，清除上次筛选和排除名单', async () => {
  const vm = await setup()
  vm.taskTextCat = '旧分类'
  vm.newTask('a')
  expect(vm.taskForm.class_ids).toEqual(['a'])
  vm.taskForm.excluded = ['student']
  vm.newTask(null, 'text')
  expect(vm.taskForm).toMatchObject({ text_id: 'text', class_ids: [], excluded: [] })
  expect(vm.taskTextCat).toBeNull()
})
it('新任务指派失败保留草稿和表单，重新提交不重复建任务', async () => {
  state.tables.users[0].class_id = 'a'
  const vm = await setup()
  vm.newTask('a', 'text')
  vm.taskForm.title = '第16周'
  state.failAssignment = true
  try { await vm.saveTask() } finally { state.failAssignment = false }
  await flushPromises()
  expect(vm.showTask).toBe(true)
  expect(state.tables.tasks.at(-1).status).toBe('draft')
  expect(state.error).toHaveBeenCalledWith(expect.stringContaining('指派失败'))
  expect(state.updates).toHaveLength(0)
  await vm.saveTask()
  await flushPromises()
  expect(state.tables.tasks).toHaveLength(2)
  expect(state.tables.task_students.at(-1)).toEqual({ task_id: 'newTask', student_id: 'student' })
  expect(state.updates.at(-1).fields.status).toBe('open')
  expect(vm.showTask).toBe(false)
})

it('教师账号筛选支持登录账号和班级，改名取消后不修改原数据', () => {
  state.isSuper = true
  const admin = { role: 'super', id: 'admin', name: '管理员', student_no: 'admin' }
  const teacher = { role: 'teacher', id: 't1', name: '小林', student_no: 'Lin' }
  wrapper = shallowMount(TeacherAccounts, { props: {
    teachers: [admin, teacher], classes: [{ id: 'a', name: '电商班', teacher_id: 't1' }],
  } })
  const vm = wrapper.vm.$.setupState
  vm.query = 'lin'
  expect(vm.visible.map(t => t.id)).toEqual(['t1'])
  vm.query = '电商'
  expect(vm.visible.map(t => t.id)).toEqual(['t1'])
  vm.filter = 'unassigned'
  expect(vm.visible).toHaveLength(0)
  vm.edit(admin)
  expect(vm.form).toBeNull()
  vm.edit(teacher)
  vm.form.name = '临时改名'
  vm.form = null
  expect(teacher.name).toBe('小林')
  expect(state.updates).toHaveLength(0)
})

it('普通教师不能通过教师账号组件进行操作', async () => {
  wrapper = shallowMount(TeacherAccounts, { props: { teachers: [], classes: [] } })
  const vm = wrapper.vm.$.setupState
  vm.edit()
  expect(vm.form).toBeNull()
  vm.form = { id: 't', name: '新姓名' }
  await vm.save()
  expect(state.updates).toHaveLength(0)
})
