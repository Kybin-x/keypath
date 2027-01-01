<script setup>
import AdminToolbar from '../components/admin/AdminToolbar.vue'
import TeacherAccounts from '../components/admin/TeacherAccounts.vue'
import { readAssignments, syncAssignments } from '../lib/taskAssignments'
import { matches, summarizeClasses, taskProgress } from '../lib/teaching'
import SiteIcon from '../components/SiteIcon.vue'
import PageHeading from '../components/PageHeading.vue'
// 教学管理：班级总览 / 学生管理 / 文稿管理 / 任务管理 / 出勤 / 成就配置 / 教师账号(超管)
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import * as echarts from 'echarts'
import {
  NCard, NTabs, NTabPane, NButton, NSpace, NInput, NSelect, NDatePicker, NInputNumber, NSwitch,
  NRadioGroup, NRadioButton, NTag, NEmpty, NSpin, NModal, NTransfer,
  NTable, useMessage, NCheckbox, NCheckboxGroup, NPopconfirm, NUpload,
} from 'naive-ui'
import { supabase } from '../lib/supabase'
import { useUserStore } from '../stores/user'
import { GAME_WORDS, EN_MEANINGS } from '../data/texts'
import { clearGameWordsCache } from '../lib/gameWords'
import { parseXlsxRows } from '../lib/zip'
import { localDay } from '../lib/records'
import { fetchAllRows } from '../lib/pagination'
import { serverClock, taskState } from '../lib/taskTime'
import { compareGrade, preferRecord, gradeLabel } from '../lib/taskGrade'
import TextScopeButtons from '../components/TextScopeButtons.vue'

const message = useMessage()
const user = useUserStore()

const loading = ref(true)
const classes = ref([])
const students = ref([])
const teachers = ref([])
const texts = ref([])
const tasks = ref([])
const taskStudents = ref([])
const records = ref([])
const checkinsToday = ref([])
const achievements = ref([])
const logs = ref([])

const loadFailures = ref([])
let loadVersion = 0
async function loadAll() {
  const version = ++loadVersion
  loading.value = true
  loadFailures.value = []
  const today = localDay()
  const requests = [
    ['班级', classes, () => supabase.from('classes').select('*').order('name')],
    ['学生', students, () => fetchAllRows(() => supabase.from('users').select('id, student_no, name, class_id, role').eq('role', 'student').order('student_no').order('id'))],
    ['教师', teachers, () => supabase.from('users').select('id, student_no, name, role, created_at').in('role', ['teacher', 'super']).order('created_at')],
    ['文稿', texts, () => fetchAllRows(() => supabase.from('texts').select('*').order('created_at').order('id'))],
    ['任务', tasks, () => fetchAllRows(() => supabase.from('tasks').select('*').order('created_at', { ascending: false }).order('id'))],
    ['学生指派', taskStudents, () => fetchAllRows(() => supabase.from('task_students').select('task_id, student_id').order('task_id').order('student_id'))],
    ['任务成绩', records, () => fetchAllRows(() => supabase.from('task_records').select('*').order('submitted_at').order('id'))],
    ['今日打卡', checkinsToday, () => fetchAllRows(() => supabase.from('checkins').select('user_id').eq('day', today).order('user_id'))],
    ['成就', achievements, () => supabase.from('achievements').select('*').order('sort')],
    ['练习记录', logs, () => supabase.from('practice_logs').select('user_id, kind, cpm, accuracy, created_at').eq('kind', 'practice').limit(5000)],
  ]
  // 每项独立提交，分页读取只有整项成功才替换旧数据。
  await Promise.all(requests.map(async ([label, target, read]) => {
    try {
      const result = await read()
      if (result.error) throw result.error
      if (version === loadVersion) target.value = Array.isArray(result) ? result : result.data || []
    } catch (error) {
      if (version !== loadVersion) return
      loadFailures.value.push(label)
      console.error(label + '加载失败', error)
    }
  }))
  if (version === loadVersion) loading.value = false
}
onMounted(() => { loadAll(); loadGameWordsConfig() })

const teacherMap = computed(() => Object.fromEntries(teachers.value.map(t => [t.id, t])))
const classMap = computed(() => Object.fromEntries(classes.value.map(c => [c.id, c.name])))
const stuMap = computed(() => Object.fromEntries(students.value.map(s => [s.id, s])))

// 每个任务涉及的班级 id 集合（用于任务列表班级筛选）
const taskClassMap = computed(() => {
  const map = {}
  for (const ts of taskStudents.value) {
    const stu = stuMap.value[ts.student_id]
    if (!stu) continue
    if (!map[ts.task_id]) map[ts.task_id] = new Set()
    map[ts.task_id].add(stu.class_id)
  }
  return map
})
const activeTab = ref('overview')
function openClass(id, tab) {
  if (tab === 'students') {
    stuSelected.value = new Set()
    studentSearch.value = ''
    attendance.value = null
    stuClassFilter.value = id
  } else {
    taskSelected.value = new Set()
    taskSearch.value = ''
    statusFilter.value = null
    taskClassFilter.value = id
  }
  activeTab.value = tab
}
const taskClassFilter = ref(null)
const taskSearch = ref('')
const statusFilter = ref(null)
const filteredTasks = computed(() => tasks.value.filter(t =>
  (!taskClassFilter.value || taskClassMap.value[t.id]?.has(taskClassFilter.value)) &&
  matches(taskSearch.value, t.title, t.note) &&
  (!statusFilter.value || taskStatus(t) === statusFilter.value)))
const progress = computed(() => taskProgress(taskStudents.value, records.value))
const classOptions = computed(() => classes.value.map(c => ({ label: c.name, value: c.id })))

// ---- 班级总览 ----
const checked = computed(() => new Set(checkinsToday.value.map(x => x.user_id)))
const classStats = computed(() => summarizeClasses(classes.value, students.value, records.value, logs.value, checked.value))
const classSearch = ref('')
const classSort = ref('name')
const sortOptions = [
  { label: '按班级名称', value: 'name' }, { label: '打卡率从低到高', value: 'checkRate' },
  { label: '平均速度从高到低', value: 'avgCpm' }, { label: '人数从多到少', value: 'count' },
]
const visibleClasses = computed(() => {
  const rows = classStats.value.filter(c => matches(classSearch.value, c.name, teacherMap.value[c.teacher_id]?.name))
  const key = classSort.value
  if (key === 'name') return rows
  return rows.sort((a, b) => key === 'checkRate' ? a.checkRate - b.checkRate : (b[key] ?? -1) - (a[key] ?? -1))
})

// ---- 学生导入 ----
const importText = ref('')
const importing = ref(false)
async function doImport() {
  const rows = importText.value.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const parts = l.split(/[,，\t]/).map(x => x.trim())
    return { student_no: parts[0], name: parts[1], class_name: parts[2] }
  }).filter(r => r.student_no && r.name && r.class_name)
  if (!rows.length) return message.warning('没有有效数据。格式：学号,姓名,班级（每行一个）')
  importing.value = true
  try {
    const { data, error } = await supabase.rpc('fn_import_students', { p_actor: user.user.id, p_rows: rows })
    if (error) throw error
    if (!data.ok) throw new Error(data.msg)
    message.success(`成功导入 ${data.count} 名学生（默认密码 123）`)
    importText.value = ''
    loadAll()
  } catch (e) { message.error('导入失败：' + e.message) } finally { importing.value = false }
}
// 导入模板下载 / 文件导入
function downloadTemplate() {
  const csv = '﻿学号,姓名,班级\n20240101,张三,电商2401\n20240102,李四,电商2401\n20240201,王五,电商2402\n'
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = '学生导入模板.csv'
  a.click()
}
async function importFromFile({ file }) {
  let text = await file.file.text()
  text = text.replace(/^﻿/, '')
  // 跳过表头行
  const lines = text.split('\n').filter(l => l.trim() && !/学号/.test(l))
  importText.value = lines.join('\n')
  message.info(`已读取 ${lines.length} 行，请核对后点击导入`)
  return false
}

async function resetPwd(s) {
  const { data, error } = await supabase.rpc('fn_reset_password', { p_actor: user.user.id, p_user_id: s.id })
  if (error || !data.ok) message.error('重置失败')
  else message.success(`${s.name} 的密码已重置为 123`)
}
async function removeStudent(s) {
  const { data, error } = await supabase.rpc('fn_delete_student', { p_actor: user.user.id, p_user_id: s.id })
  if (error || !data?.ok) return message.error('删除失败：' + (error?.message || data?.msg || '未知错误'))
  students.value = students.value.filter(x => x.id !== s.id)
  message.success('已删除')
  loadAll()
}
// ---- 导入折叠 ----
const showImport = ref(false)

// ---- 学生详情（打字曲线） ----
const viewStu = ref(null)
const stuChartEl = ref(null)
let stuChart = null

const stuDetailData = computed(() => {
  if (!viewStu.value) return []
  const sid = viewStu.value.id
  const practiceLogs = logs.value
    .filter(l => l.user_id === sid)
    .map(l => ({ date: l.created_at, cpm: Number(l.cpm), accuracy: Number(l.accuracy) }))
  const taskLogs = records.value
    .filter(r => r.completed !== false && r.student_id === sid)
    .map(r => ({ date: r.submitted_at, cpm: Number(r.cpm), accuracy: Number(r.accuracy) }))
  return [...practiceLogs, ...taskLogs].sort((a, b) => new Date(a.date) - new Date(b.date))
})

function renderStuChart() {
  if (!stuChartEl.value || !stuDetailData.value.length) return
  if (!stuChart) stuChart = echarts.init(stuChartEl.value)
  const data = stuDetailData.value
  stuChart.setOption({
    tooltip: { trigger: 'axis' },
    legend: { data: ['CPM', '准确率%'] },
    grid: { left: 52, right: 52, top: 36, bottom: 56 },
    xAxis: {
      type: 'category',
      data: data.map(r => new Date(r.date).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })),
      axisLabel: { rotate: 30, fontSize: 10 },
    },
    yAxis: [
      { type: 'value', name: 'CPM', minInterval: 1 },
      { type: 'value', name: '准确率%', min: 0, max: 100 },
    ],
    series: [
      { name: 'CPM', type: 'line', smooth: true, data: data.map(r => Math.round(r.cpm)) },
      { name: '准确率%', type: 'line', smooth: true, yAxisIndex: 1, data: data.map(r => r.accuracy), itemStyle: { color: '#10b981' } },
    ],
  })
}

watch(viewStu, val => {
  if (!val) { stuChart?.dispose(); stuChart = null }
  else nextTick(renderStuChart)
})

const stuClassFilter = ref(null)
const studentSearch = ref('')
const attendance = ref(null)
watch(loading, pending => {
  if (!pending && loadFailures.value.includes('今日打卡')) attendance.value = null
})
const attendanceOptions = [{ label: '今日已打卡', value: 'yes' }, { label: '今日未打卡', value: 'no' }]
const filteredStudents = computed(() => students.value.filter(s =>
  (!stuClassFilter.value || s.class_id === stuClassFilter.value) &&
  matches(studentSearch.value, s.student_no, s.name) &&
  (!attendance.value || checked.value.has(s.id) === (attendance.value === 'yes'))))

function keepVisibleSelection(rows, selected) {
  watch(rows, list => {
    if (!selected.value.size) return
    const visible = new Set(list.map(row => row.id))
    selected.value = new Set([...selected.value].filter(id => visible.has(id)))
  })
}

// ---- 学生批量操作 ----
const stuSelected = ref(new Set())
keepVisibleSelection(filteredStudents, stuSelected)
const allSelected = computed(() => filteredStudents.value.length > 0 && filteredStudents.value.every(s => stuSelected.value.has(s.id)))
const someSelected = computed(() => !allSelected.value && filteredStudents.value.some(s => stuSelected.value.has(s.id)))
function toggleAll() {
  const next = new Set(stuSelected.value)
  if (allSelected.value) filteredStudents.value.forEach(s => next.delete(s.id))
  else filteredStudents.value.forEach(s => next.add(s.id))
  stuSelected.value = next
}
function toggleStu(id) {
  const next = new Set(stuSelected.value)
  next.has(id) ? next.delete(id) : next.add(id)
  stuSelected.value = next
}
async function bulkDeleteStudents() {
  const ids = [...stuSelected.value]
  if (!ids.length) return
  const { data, error } = await supabase.rpc('fn_delete_students', { p_actor: user.user.id, p_ids: ids })
  if (error || !data?.ok) return message.error('批量删除失败：' + (error?.message || data?.msg || '未知错误'))
  students.value = students.value.filter(x => !ids.includes(x.id))
  stuSelected.value = new Set()
  message.success(`已删除 ${data.deleted ?? ids.length} 名学生`)
  loadAll()
}
async function deleteClass(classId) {
  if (loadFailures.value.includes('学生')) return message.warning('请先重新加载学生名单')
  const ids = students.value.filter(s => s.class_id === classId).map(s => s.id)
  if (ids.length) {
    const { data, error } = await supabase.rpc('fn_delete_students', { p_actor: user.user.id, p_ids: ids })
    if (error || !data?.ok) return message.error('删除学生失败：' + (error?.message || data?.msg || '未知错误'))
    students.value = students.value.filter(x => !ids.includes(x.id))
  }
  await supabase.from('classes').delete().eq('id', classId)
  stuClassFilter.value = null
  stuSelected.value = new Set()
  message.success('班级及全部学生已删除')
  loadAll()
}

// ---- 文稿管理（新增 / 编辑 / 分类 / 班级范围） ----
const showText = ref(false)
const previewText = ref(null)
const showTextPreview = ref(false)
function viewText(t) {
  previewText.value = t
  showTextPreview.value = true
}
const textForm = ref({ id: null, title: '', content: '', lang: 'zh', difficulty: 1, category: '' })
// 读取范围由数据库校验；共享文稿只读，所属教师或管理员可编辑。
const visibleTexts = computed(() => texts.value)
const canEditText = t => user.isSuper || t.owner_id === user.user.id
const actualCategories = computed(() => [...new Set(texts.value.map(t => t.category).filter(Boolean))])
const categoryOptions = computed(() => {
  const set = new Set(actualCategories.value)
  // 没有任何分类时给出常用预设，引导教师建立分类体系
  if (!set.size) ['课文', '单词', '数字符号', '专业术语'].forEach(c => set.add(c))
  return [...set].map(c => ({ label: c, value: c }))
})

// ---- 文稿表格筛选（分类多选 / 语言 / 难度 / 来源） ----
const textSearch = ref('')
const emptyFilters = () => ({ cats: [], lang: null, diff: null, source: null, scope: null })
const tFilter = ref(emptyFilters())
const scopes = [
  { label: '全站通用', value: 'global' }, { label: '指定教师', value: 'selected' },
  { label: '私有文稿', value: 'private' }, { label: '个人文稿', value: 'user' },
]
function sourceOf(t) {
  if (t.source !== 'builtin') return 'student'
  return teacherMap.value[t.owner_id]?.role === 'teacher' ? 'teacher' : 'builtin'
}
const tableTexts = computed(() => visibleTexts.value.filter(t => {
  const f = tFilter.value
  if (!matches(textSearch.value, t.title, t.content)) return false
  if (f.scope && f.scope !== (t.source === 'builtin' ? textScope(t) : 'user')) return false
  if (f.cats.length && !f.cats.includes(t.category || '__none__')) return false
  if (f.lang && t.lang !== f.lang) return false
  if (f.diff && t.difficulty !== f.diff) return false
  if (f.source && sourceOf(t) !== f.source) return false
  return true
}))
const catFilterOptions = computed(() => [
  ...actualCategories.value.map(c => ({ label: c, value: c })),
  { label: '未分类', value: '__none__' },
])
const DIFF_OPTS = [{ label: '初级', value: 1 }, { label: '中级', value: 2 }, { label: '高级', value: 3 }]
const SOURCE_OPTS = [{ label: '内置', value: 'builtin' }, { label: '教师', value: 'teacher' }, { label: '学生', value: 'student' }]

// ---- 任务发布的文稿选择：分类筛选 + 输入搜索 ----
const taskTextCat = ref(null)
const taskTextOptions = computed(() => visibleTexts.value
  .filter(t => !taskTextCat.value || (taskTextCat.value === '__none__' ? !t.category : t.category === taskTextCat.value))
  .map(t => ({
    label: `${t.category ? `[${t.category}] ` : ''}${t.title}（${t.content.length}字 · ${LANGS.find(l => l.value === t.lang)?.label || ''}）`,
    value: t.id,
  })))
function newText() {
  textForm.value = { id: null, title: '', content: '', lang: 'zh', difficulty: 1, category: '' }
  showText.value = true
}
function editText(t) {
  if (!canEditText(t)) return
  textForm.value = { id: t.id, title: t.title, content: t.content, lang: t.lang, difficulty: t.difficulty, category: t.category || '' }
  showText.value = true
}
async function saveText() {
  const f = textForm.value
  if (!f.title || !f.content) return message.warning('请填写标题和内容')
  const fields = { title: f.title, content: f.content, lang: f.lang, difficulty: f.difficulty, category: f.category || '' }
  if (f.id) {
    const { error } = await supabase.from('texts').update(fields).eq('id', f.id)
    if (error) return message.error(error.message)
    message.success('文稿已更新')
  } else {
    // 新文稿默认私有，由管理员按需开放共享。
    const { error } = await supabase.from('texts').insert({ ...fields, source: 'builtin', owner_id: user.user.id, is_global: false })
    if (error) return message.error(error.message)
    message.success('文稿已添加（仅所属教师及其学生可见）')
  }
  showText.value = false
  loadAll()
}
// 选择只针对当前筛选结果中可编辑的文稿；切换筛选后清除隐藏选择。
const textSelected = ref(new Set())
const textBusy = ref(false)
const selectedTexts = computed(() => tableTexts.value.filter(t => textSelected.value.has(t.id) && canEditText(t)))
const selectableTexts = computed(() => tableTexts.value.filter(canEditText))
const allTextsSelected = computed(() => selectableTexts.value.length > 0 && selectedTexts.value.length === selectableTexts.value.length)
const someTextsSelected = computed(() => selectedTexts.value.length > 0 && !allTextsSelected.value)
const canShareSelected = computed(() => user.isSuper && selectedTexts.value.length > 0 && selectedTexts.value.every(t => t.source === 'builtin'))
const selectedScope = computed(() => {
  const scopes = new Set(selectedTexts.value.map(textScope))
  return scopes.size === 1 ? [...scopes][0] : ''
})
watch(tableTexts, rows => {
  const visible = new Set(rows.filter(canEditText).map(t => t.id))
  textSelected.value = new Set([...textSelected.value].filter(id => visible.has(id)))
})
function toggleText(t, checked) {
  if (textBusy.value || !canEditText(t)) return
  const next = new Set(textSelected.value)
  checked ? next.add(t.id) : next.delete(t.id)
  textSelected.value = next
}
function toggleAllTexts(checked) {
  if (textBusy.value) return
  textSelected.value = checked ? new Set(selectableTexts.value.map(t => t.id)) : new Set()
}

// 分批提交以控制请求长度；以服务端实际返回的 ID 确认结果，失败时保留未完成项。
async function mutateTexts(targets, fields, successLabel) {
  if (textBusy.value || !targets.length) return false
  const snapshot = [...targets]
  if (snapshot.some(t => !canEditText(t))) { message.error('包含无权修改的文稿'); return false }
  textBusy.value = true
  const changed = new Set()
  try {
    for (let start = 0; start < snapshot.length; start += 100) {
      const ids = snapshot.slice(start, start + 100).map(t => t.id)
      const query = fields === null ? supabase.from('texts').delete() : supabase.from('texts').update(fields)
      const { data, error } = await query.in('id', ids).select('id')
      if (error) throw error
      for (const row of data || []) changed.add(row.id)
      if (ids.some(id => !changed.has(id))) throw new Error('部分文稿已删除或权限已变更，请刷新后重试')
    }
    message.success(`${successLabel}（${changed.size} 篇）`)
    return true
  } catch (e) {
    message.error(`${successLabel}未全部完成：${e.message}${changed.size ? `；已完成 ${changed.size} 篇` : ''}`)
    return false
  } finally {
    if (fields === null) texts.value = texts.value.filter(t => !changed.has(t.id))
    else for (const t of texts.value) if (changed.has(t.id)) Object.assign(t, fields)
    textSelected.value = new Set([...textSelected.value].filter(id => !changed.has(id)))
    textBusy.value = false
  }
}
async function deleteSelectedTexts() {
  await mutateTexts(selectedTexts.value, null, '文稿已删除')
}
const bulkCategory = ref(null)
async function setSelectedCategory(clear = false) {
  const category = clear ? '' : bulkCategory.value?.trim()
  if (!clear && !category) return message.warning('请选择或输入分类')
  await mutateTexts(selectedTexts.value, { category }, clear ? '分类已清空' : '分类已更新')
}
const showSharing = ref(false)
const sharingTargets = ref([])
const sharingTeachers = ref([])
const teacherSearch = ref('')
const teacherOptions = computed(() => teachers.value.filter(t => t.role === 'teacher')
  .map(t => ({ label: `${t.name}（${t.student_no}）`, value: t.id })))
const filteredTeacherOptions = computed(() => teacherOptions.value.filter(t => t.label.toLowerCase().includes(teacherSearch.value.trim().toLowerCase())))
function textScope(t) {
  return t.is_global ? 'global' : t.shared_teacher_ids?.length ? 'selected' : 'private'
}
function sharingLabel(t) {
  return t.is_global ? '全站通用' : t.shared_teacher_ids?.length ? `指定 ${t.shared_teacher_ids.length} 位教师` : '仅所属教师及其学生'
}
async function chooseTextScope(targets, scope) {
  if (!user.isSuper || textBusy.value || !targets.length || targets.some(t => t.source !== 'builtin')) return
  if (scope === 'selected') {
    sharingTargets.value = [...targets]
    // 批量修改会替换所选文稿的共享对象，初始仅勾选所有文稿共同的教师。
    sharingTeachers.value = (targets[0].shared_teacher_ids || []).filter(id => targets.every(t => (t.shared_teacher_ids || []).includes(id)))
    teacherSearch.value = ''
    showSharing.value = true
  } else if (['private', 'global'].includes(scope)) {
    await mutateTexts(targets, { is_global: scope === 'global', shared_teacher_ids: [] }, '可见范围已更新')
  }
}
async function saveSharing() {
  if (!user.isSuper) return
  if (!sharingTeachers.value.length) return message.warning('请选择至少一位教师')
  const ok = await mutateTexts(sharingTargets.value, { is_global: false, shared_teacher_ids: [...sharingTeachers.value] }, '可见范围已更新')
  if (ok) showSharing.value = false
}

// ---- 游戏配置：太空射击关卡参数 + 赛跑文稿指定 ----
const gameFields = [
  { key: 'baseSpeed', label: '初始速度', hint: '数值越大，敌机移动越快', min: 0.1, max: 2, step: 0.05, precision: 2 },
  { key: 'speedIncrement', label: '每关速度增量', hint: '每次升级时增加的速度', min: 0, max: 1, step: 0.01, precision: 2 },
  { key: 'spawnBase', label: '生成间隔（毫秒）', hint: '间隔越短，敌机越密集', min: 500, max: 5000, step: 100 },
  { key: 'levelScoreStep', label: '升关所需积分', hint: '达到指定积分后进入下一关', min: 20, max: 500, step: 10 },
  { key: 'maxLives', label: '初始生命值', hint: '每局开始时拥有的生命数', min: 1, max: 10, step: 1 },
]
const DEFAULT_GAME_CFG = {
  spaceType: { baseSpeed: 0.35, speedIncrement: 0.12, spawnBase: 2000, levelScoreStep: 100, maxLives: 3 },
  racePinnedTextId: null,
}
const gameCfg = ref({ ...DEFAULT_GAME_CFG, spaceType: { ...DEFAULT_GAME_CFG.spaceType } })
async function loadGameConfig() {
  const { data } = await supabase.from('app_config').select('value').eq('key', 'game_config').maybeSingle()
  if (data?.value) {
    gameCfg.value = { ...DEFAULT_GAME_CFG, ...data.value, spaceType: { ...DEFAULT_GAME_CFG.spaceType, ...(data.value.spaceType || {}) } }
  }
}
async function saveGameConfig() {
  if (gameFields.some(f => gameCfg.value.spaceType[f.key] == null)) return message.warning('请补全太空射击关卡参数')
  const { error } = await supabase.from('app_config').upsert({ key: 'game_config', value: gameCfg.value, updated_at: new Date().toISOString() })
  if (error) return message.error('保存失败：' + error.message)
  message.success('游戏配置已保存，下次开始游戏时生效')
}
const raceTextOptions = computed(() => [
  { label: '随机（按语言）', value: null },
  ...texts.value.filter(t => t.source === 'builtin').map(t => ({ label: `${t.title}（${t.lang}）`, value: t.id })),
])

// ---- 词库配置：中文词语（app_config）+ 英文单词带释义（words 表） ----
const gameWordsZh = ref('')
const wordPairs = ref('')   // 每行：单词,中文释义
const wordStats = computed(() => {
  const pairs = parseWordPairs()
  return {
    valid: pairs.length,
    missing: pairs.filter(p => !p.meaning).length,
    invalid: wordPairs.value.split('\n').filter(line => line.trim()).length - pairs.length,
    repeated: pairs.length - new Set(pairs.map(p => p.word.toLowerCase())).size,
  }
})
async function loadGameWordsConfig() {
  await loadGameConfig()
  const { data } = await supabase.from('app_config').select('value').eq('key', 'game_words').maybeSingle()
  gameWordsZh.value = (data?.value?.zh?.length ? data.value.zh : GAME_WORDS.zh).join('\n')
  try {
    const { data: rows } = await supabase.from('words').select('word, meaning').eq('owner_id', user.user.id).order('created_at')
    if (rows?.length) wordPairs.value = rows.map(r => `${r.word},${r.meaning}`).join('\n')
    else if (user.isSuper) wordPairs.value = Object.entries(EN_MEANINGS).map(([w, m]) => `${w},${m}`).join('\n')
  } catch { /* words 表未创建 */ }
}
async function saveZhWords() {
  const zh = gameWordsZh.value.split('\n').map(w => w.trim()).filter(Boolean)
  if (!zh.length) return message.warning('中文词库不能为空')
  const { error } = await supabase.from('app_config').upsert({ key: 'game_words', value: { zh }, updated_at: new Date().toISOString() })
  if (error) return message.error('保存失败：' + error.message)
  clearGameWordsCache()
  message.success(`中文词库已更新：${zh.length} 个词语`)
}
function parseWordPairs() {
  return wordPairs.value.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const [word, ...rest] = l.split(/[,，\t]/).map(x => x.trim())
    return { word, meaning: rest.join(' ') || '' }
  }).filter(p => p.word && /^[a-zA-Z' -]+$/.test(p.word))
}
async function saveWordPairs() {
  const pairs = parseWordPairs()
  if (!pairs.length) return message.warning('没有有效的单词行，格式：单词,中文释义')
  const noMeaning = pairs.filter(p => !p.meaning).length
  await supabase.from('words').delete().eq('owner_id', user.user.id)
  const { error } = await supabase.from('words').insert(pairs.map(p => ({ ...p, owner_id: user.user.id, is_global: user.isSuper })))
  if (error) return message.error('保存失败：' + error.message + '（若提示表不存在，请在 Supabase 运行最新 schema.sql）')
  clearGameWordsCache()
  message.success(`单词词库已保存：${pairs.length} 个单词${noMeaning ? `（${noMeaning} 个缺少释义）` : ''}${user.isSuper ? '，全站可用' : '，对你的班级生效'}`)
}
function downloadWordTemplate() {
  const csv = '﻿单词,中文释义\ncat,猫\ndog,狗\nspeed,速度\n'
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = '单词词库导入模板.csv'
  a.click()
}
async function importWordsFile({ file }) {
  try {
    const f = file.file
    let lines = []
    if (f.name.endsWith('.xlsx')) {
      const rows = await parseXlsxRows(f)
      lines = rows.map(r => `${r[0]},${r[1] || ''}`)
    } else {
      let text = await f.text()
      lines = text.replace(/^﻿/, '').split('\n')
    }
    lines = lines.map(l => l.trim()).filter(l => l && !/单词|word/i.test(l.split(/[,，\t]/)[0]))
    wordPairs.value = lines.join('\n')
    message.info(`已读取 ${lines.length} 行，请核对后点击保存`)
  } catch (e) { message.error('文件解析失败：' + e.message) }
  return false
}
function resetWordPairs() {
  wordPairs.value = Object.entries(EN_MEANINGS).map(([w, m]) => `${w},${m}`).join('\n')
  gameWordsZh.value = GAME_WORDS.zh.join('\n')
}
async function deleteText(t) {
  await mutateTexts([t], null, '文稿已删除')
}

// ---- 任务管理 ----
const showTask = ref(false)
const taskForm = ref(null)
const savingTask = ref(false)
function newTask(classId = null, textId = null) {
  openClass(classId, 'tasks')
  taskTextCat.value = null
  taskForm.value = {
    id: null,
    title: '', note: '', text_id: textId,
    range: [Date.now(), Date.now() + 7 * 86400000],
    duration_min: 5, allow_retry: true, score_rule: 'best', status: 'open',
    target_cpm: 60, allow_pause: false, show_pinyin: true, class_ids: classId ? [classId] : [], excluded: [],
  }
  showTask.value = true
}
async function editTask(t) {
  taskTextCat.value = null
  let stuIds
  try { stuIds = await readAssignments(supabase, t.id) }
  catch (error) { return message.error('无法读取原指派名单，请重试。' + error.message) }
  const stuInTask = students.value.filter(s => stuIds.has(s.id))
  const class_ids = [...new Set(stuInTask.map(s => s.class_id))]
  const allStuInClasses = students.value.filter(s => class_ids.includes(s.class_id))
  const excluded = allStuInClasses.filter(s => !stuIds.has(s.id)).map(s => s.id)
  taskForm.value = {
    id: t.id, teacher_id: t.teacher_id,
    title: t.title, note: t.note || '', text_id: t.text_id,
    range: [new Date(t.start_at).getTime(), new Date(t.deadline).getTime()],
    duration_min: Math.round(t.duration_sec / 60),
    allow_retry: t.allow_retry, score_rule: t.score_rule, status: t.status,
    target_cpm: t.target_cpm ?? 60, allow_pause: t.allow_pause === true, show_pinyin: t.show_pinyin !== false, class_ids, excluded,
  }
  showTask.value = true
}
const taskFormStudents = computed(() => taskForm.value
  ? students.value.filter(s => taskForm.value.class_ids.includes(s.class_id)) : [])

async function saveTask() {
  if (savingTask.value) return
  if (loading.value || loadFailures.value.includes('学生')) return message.warning('请先加载完整的学生名单')
  const f = taskForm.value
  if (!f.title.trim() || !f.text_id || !f.class_ids.length) return message.warning('请填写标题、选择文稿和班级')
  if (!Number.isInteger(f.target_cpm) || f.target_cpm < 1 || f.target_cpm > 600) return message.warning('满分速度须为 1 至 600 的整数')
  if (!f.duration_min || f.duration_min < 1 || f.duration_min > 60) return message.warning('练习时长须在 1 至 60 分钟之间')
  if (!f.range || !(f.range[0] < f.range[1])) return message.warning('结束时间必须晚于开始时间')
  const targets = new Set(taskFormStudents.value.filter(s => !f.excluded.includes(s.id)).map(s => s.id))
  if (!targets.size) return message.warning('请至少选择一名学生')
  const fields = {
    title: f.title.trim(), note: f.note, text_id: f.text_id, teacher_id: f.id ? f.teacher_id : user.user.id,
    start_at: new Date(f.range[0]).toISOString(), deadline: new Date(f.range[1]).toISOString(),
    duration_sec: f.duration_min * 60, allow_retry: f.allow_retry, score_rule: f.score_rule, status: f.status, show_pinyin: f.show_pinyin, allow_pause: f.allow_pause, target_cpm: f.target_cpm,
  }
  savingTask.value = true
  try {
    // 新任务先保存为草稿，完成指派后才开放。保留草稿 ID，重试时复用。
    if (!f.id && !f.draftId) {
      const { data, error } = await supabase.from('tasks').insert({ ...fields, status: 'draft' }).select('id').single()
      if (error) throw error
      f.draftId = data.id
    }
    const id = f.id || f.draftId
    await syncAssignments(supabase, id, targets)
    const { error } = await supabase.from('tasks').update(fields).eq('id', id).select('id').single()
    if (error) throw error
    const label = f.id ? '任务已更新' : fields.status === 'draft' ? '草稿已保存' : '任务已发布'
    message.success(label + '，指派 ' + targets.size + ' 名学生')
    showTask.value = false
    if (!f.id && !f.class_ids.includes(taskClassFilter.value)) taskClassFilter.value = null
    loadAll()
  } catch (error) {
    if (f.id || f.draftId) loadAll()
    message.error((f.id || f.draftId ? '任务或指派名单可能只保存了部分更改，请在当前窗口重试。' : '任务保存失败。') + error.message)
  } finally {
    savingTask.value = false
  }
}
async function setTaskStatus(t, status) {
  if (status === 'open' && (!progress.value[t.id]?.total || loadFailures.value.includes('学生指派'))) {
    return message.warning('请先编辑任务并确认指派名单')
  }
  const { error } = await supabase.from('tasks').update({ status }).eq('id', t.id)
  if (error) return message.error(error.message)
  loadAll()
}

// ---- 重新开启已截止任务 ----
const showReopen = ref(false)
const reopenTarget = ref(null)
const reopenDeadline = ref(null)
function openReopen(t) {
  reopenTarget.value = t
  // 默认新截止时间 = 当前时间 + 原任务时长（至少1天）
  const dur = Math.max(t.duration_sec * 1000, 24 * 3600 * 1000)
  reopenDeadline.value = Date.now() + dur
  showReopen.value = true
}
async function doReopen() {
  if (!reopenDeadline.value) return message.warning('请设置新的截止时间')
  if (reopenDeadline.value <= Date.now()) return message.warning('截止时间必须在当前时间之后')
  const t = reopenTarget.value
  const { error } = await supabase.from('tasks').update({
    status: 'open',
    start_at: new Date().toISOString(),
    deadline: new Date(reopenDeadline.value).toISOString(),
  }).eq('id', t.id)
  if (error) return message.error(error.message)
  message.success('任务已重新开启')
  showReopen.value = false
  loadAll()
}
async function deleteTask(t) {
  await supabase.from('tasks').delete().eq('id', t.id)
  loadAll()
}

// ---- 任务多选批量操作 ----
const taskSelected = ref(new Set())
keepVisibleSelection(filteredTasks, taskSelected)
const allTasksSelected = computed(() =>
  filteredTasks.value.length > 0 && filteredTasks.value.every(t => taskSelected.value.has(t.id)))
const someTasksSelected = computed(() =>
  !allTasksSelected.value && filteredTasks.value.some(t => taskSelected.value.has(t.id)))
function toggleTask(id) {
  const next = new Set(taskSelected.value)
  next.has(id) ? next.delete(id) : next.add(id)
  taskSelected.value = next
}
function toggleAllTasks() {
  const next = new Set(taskSelected.value)
  if (allTasksSelected.value) filteredTasks.value.forEach(t => next.delete(t.id))
  else filteredTasks.value.forEach(t => next.add(t.id))
  taskSelected.value = next
}
async function bulkSetTaskStatus(status) {
  const ids = [...taskSelected.value]
  for (const id of ids) await supabase.from('tasks').update({ status }).eq('id', id)
  taskSelected.value = new Set()
  message.success('批量操作完成')
  loadAll()
}
async function bulkDeleteTasks() {
  const ids = [...taskSelected.value]
  for (const id of ids) await supabase.from('tasks').delete().eq('id', id)
  taskSelected.value = new Set()
  message.success(`已删除 ${ids.length} 个任务`)
  loadAll()
}
async function bulkExportCsv() {
  const ids = [...taskSelected.value]
  try { await Promise.all(ids.map(refreshTaskRecords)) }
  catch (e) { return message.error('读取成绩失败：' + e.message) }
  const taskMap = Object.fromEntries(tasks.value.map(t => [t.id, t]))
  const allRecs = records.value
    .filter(r => ids.includes(r.task_id))
    .map(r => ({ ...r, stu: stuMap.value[r.student_id], task: taskMap[r.task_id] }))
    .sort((a, b) => new Date(a.submitted_at) - new Date(b.submitted_at))
  if (!allRecs.length) return message.warning('所选任务暂无提交记录')
  const rows = [['任务名称', '学号', '姓名', '班级', '完成状态', '得分', '满分CPM', '练习计时s', 'CPM', 'WPM', '准确率%', '活跃用时s', '错误数', '第几次', '提交时间']]
  const counter = {}
  for (const r of allRecs) {
    const key = `${r.task_id}-${r.student_id}`
    counter[key] = (counter[key] || 0) + 1
    rows.push([r.task?.title || '', r.stu?.student_no || '', r.stu?.name || '', classMap.value[r.stu?.class_id] || '', r.completed === false ? '未完成' : '已完成', r.score ?? '', r.target_cpm ?? '', r.total_sec,
      Math.round(r.cpm), Math.round(r.wpm), r.accuracy, r.duration_sec, r.errors, counter[key],
      new Date(r.submitted_at).toLocaleString('zh-CN')])
  }
  const csv = '﻿' + rows.map(r => r.join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = `批量导出-${ids.length}个任务.csv`
  a.click()
}

// ---- 成绩查询与导出 ----
const viewTask = ref(null)
const detailLoading = ref(false)
const detailError = ref('')
let detailRequest = 0
async function refreshTaskRecords(taskId) {
  const rows = await fetchAllRows(() => supabase.from('task_records').select('*')
    .eq('task_id', taskId).order('submitted_at').order('id'))
  records.value = [...records.value.filter(r => r.task_id !== taskId), ...rows]
}
async function refreshDetail() {
  const request = ++detailRequest
  const taskId = viewTask.value?.id
  detailError.value = ''
  detailLoading.value = !!taskId
  if (!taskId) return
  try { await refreshTaskRecords(taskId) }
  catch (e) { if (request === detailRequest) detailError.value = '读取成绩失败：' + e.message }
  finally { if (request === detailRequest) detailLoading.value = false }
}
watch(viewTask, refreshDetail)
const taskDetailRecs = computed(() => {
  if (!viewTask.value) return []
  const rule = viewTask.value.score_rule
  const byStu = {}
  for (const r of records.value.filter(r => r.task_id === viewTask.value.id)) {
    const cur = byStu[r.student_id]
    if (preferRecord(r, cur, rule)) byStu[r.student_id] = r
  }
  return Object.values(byStu).map(r => ({ ...r, stu: stuMap.value[r.student_id] }))
    .sort(compareGrade)
})
function exportCsv() {
  const rows = [['学号', '姓名', '班级', '完成状态', '得分', '满分CPM', '练习计时s', 'CPM', 'WPM', '准确率%', '活跃用时s', '错误数', '提交时间']]
  for (const r of taskDetailRecs.value) {
    rows.push([r.stu?.student_no, r.stu?.name, classMap.value[r.stu?.class_id] || '', r.completed === false ? '未完成' : '已完成', r.score ?? '', r.target_cpm ?? '', r.total_sec, Math.round(r.cpm), Math.round(r.wpm), r.accuracy, r.duration_sec, r.errors, new Date(r.submitted_at).toLocaleString('zh-CN')])
  }
  const csv = '﻿' + rows.map(r => r.join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = `${viewTask.value.title}-成绩.csv`
  a.click()
}
function exportAllCsv() {
  const allRecs = records.value
    .filter(r => r.task_id === viewTask.value.id)
    .map(r => ({ ...r, stu: stuMap.value[r.student_id] }))
    .sort((a, b) => new Date(a.submitted_at) - new Date(b.submitted_at))
  const rows = [['学号', '姓名', '班级', '完成状态', '得分', '满分CPM', '练习计时s', 'CPM', 'WPM', '准确率%', '活跃用时s', '错误数', '第几次', '提交时间']]
  const counter = {}
  for (const r of allRecs) {
    const sid = r.student_id
    counter[sid] = (counter[sid] || 0) + 1
    rows.push([r.stu?.student_no, r.stu?.name, classMap.value[r.stu?.class_id] || '', r.completed === false ? '未完成' : '已完成', r.score ?? '', r.target_cpm ?? '', r.total_sec, Math.round(r.cpm), Math.round(r.wpm), r.accuracy, r.duration_sec, r.errors, counter[sid], new Date(r.submitted_at).toLocaleString('zh-CN')])
  }
  const csv = '﻿' + rows.map(r => r.join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = `${viewTask.value.title}-全部提交.csv`
  a.click()
}
async function exportTaskAllCsv(task) {
  try { await refreshTaskRecords(task.id) }
  catch (e) { return message.error('读取成绩失败：' + e.message) }
  const allRecs = records.value
    .filter(r => r.task_id === task.id)
    .map(r => ({ ...r, stu: stuMap.value[r.student_id] }))
    .sort((a, b) => new Date(a.submitted_at) - new Date(b.submitted_at))
  if (!allRecs.length) return message.warning('该任务暂无提交记录')
  const rows = [['学号', '姓名', '班级', '完成状态', '得分', '满分CPM', '练习计时s', 'CPM', 'WPM', '准确率%', '活跃用时s', '错误数', '第几次', '提交时间']]
  const counter = {}
  for (const r of allRecs) {
    const sid = r.student_id
    counter[sid] = (counter[sid] || 0) + 1
    rows.push([r.stu?.student_no, r.stu?.name, classMap.value[r.stu?.class_id] || '', r.completed === false ? '未完成' : '已完成', r.score ?? '', r.target_cpm ?? '', r.total_sec, Math.round(r.cpm), Math.round(r.wpm), r.accuracy, r.duration_sec, r.errors, counter[sid], new Date(r.submitted_at).toLocaleString('zh-CN')])
  }
  const csv = '﻿' + rows.map(r => r.join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  a.download = `${task.title}-全部提交.csv`
  a.click()
}

// ---- 成就配置 ----
const achievementSearch = ref('')
const visibleAchievements = computed(() => achievements.value.filter(a => matches(achievementSearch.value, a.title, a.description)))
async function saveAch(a) {
  if (!a.title.trim() || a.threshold == null) return message.warning('请填写成就名称和阈值')
  const { error } = await supabase.from('achievements').update({ title: a.title, description: a.description, threshold: a.threshold, icon: a.icon }).eq('id', a.id)
  if (error) return message.error(error.message)
  message.success('已保存')
}

const LANGS = [{ label: '中文', value: 'zh' }, { label: '英文', value: 'en' }, { label: '数字符号', value: 'num' }, { label: '混合', value: 'mix' }]
const taskNow = ref(null)
let clockTimer
let clockDisposed = false
onMounted(async () => {
  try {
    const clock = await serverClock()
    if (clockDisposed) return
    taskNow.value = clock()
    clockTimer = setInterval(() => { taskNow.value = clock() }, 1000)
  } catch { /* 时间服务不可用时保留发布状态 */ }
})
onBeforeUnmount(() => { clockDisposed = true; clearInterval(clockTimer) })
function taskStatus(t) {
  if (t.status !== 'open') return t.status
  if (!taskNow.value) return 'published'
  const state = taskState(t, taskNow.value)
  return state === 'active' ? 'open' : state
}
const STATUS_TAG = {
  open: ['进行中', 'success'], upcoming: ['未开始', 'info'], closed: ['已截止', 'warning'],
  draft: ['草稿', 'default'], archived: ['已归档', 'default'], published: ['已发布', 'info'],
}
const statusOptions = computed(() => Object.entries(STATUS_TAG)
  .filter(([key]) => taskNow.value ? key !== 'published' : !['open','upcoming'].includes(key))
  .map(([value, [label]]) => ({ label, value })))
function taskTag(t) { return STATUS_TAG[taskStatus(t)] }
</script>

<template>
  <div>
    <PageHeading title="教学管理" art="admin">
      <span v-if="!loading && !loadFailures.length">{{ classes.length }} 个班级　·　{{ students.length }} 名学生　·　{{ tasks.length }} 项任务</span>
      <template #action>
        <n-button :loading="loading" @click="loadAll"><template #icon><SiteIcon name="refresh" :size="16"/></template>刷新数据</n-button>
      </template>
    </PageHeading>
    <n-space v-if="loadFailures.length" align="center" style="margin-bottom:12px" role="alert">
      <span>{{ loadFailures.join('、') }}加载失败，相关数据可能不完整。</span>
      <n-button size="small" :loading="loading" @click="loadAll">重新加载</n-button>
    </n-space>
    <n-spin :show="loading" class="kp-panel teaching">
      <n-tabs v-model:value="activeTab" type="line" size="large">
        <!-- 班级总览 -->
        <n-tab-pane name="overview">
          <template #tab><SiteIcon name="admin" :size="17"/>班级总览</template>
          <AdminToolbar v-model="classSearch" placeholder="搜索班级或教师" :count="'共 ' + visibleClasses.length + ' 个班级'">
            <n-select v-model:value="classSort" :options="sortOptions" />
            <template #actions>
              <n-button @click="openClass(null, 'students'); showImport = true">导入学生</n-button>
              <n-button type="primary" @click="newTask()"><template #icon><SiteIcon name="plus" :size="17"/></template>发布任务</n-button>
            </template>
          </AdminToolbar>
          <n-empty v-if="!loading && !loadFailures.includes('班级') && !visibleClasses.length"
            :description="classes.length ? '没有匹配的班级或教师' : '还没有班级，导入学生即可创建班级'" />
          <div class="classes">
            <article v-for="c in visibleClasses" :key="c.id">
              <header>
                <span class="class-icon"><SiteIcon name="users" :size="22"/></span>
                <div><h3>{{ c.name }}</h3>
                  <small>{{ c.count }} 名学生 <template v-if="teacherMap[c.teacher_id]"> · {{ teacherMap[c.teacher_id].name }}</template></small>
                </div>
              </header>
              <div class="metrics">
                <div>平均速度<strong>{{ c.avgCpm ?? '—' }} <small>CPM</small></strong></div>
                <div>平均准确率<strong>{{ c.avgAcc === null ? '—' : c.avgAcc + '%' }}</strong></div>
              </div>
              <div class="attendance">
                <span>今日打卡</span>
                <b>{{ loadFailures.includes('今日打卡') ? '暂无数据' : c.checkedToday + ' / ' + c.count + ' 人' }}</b>
              </div>
              <div class="track"><i :style="{width:c.checkRate * 100 + '%'}"></i></div>
              <footer>
                <n-button text @click="openClass(c.id,'students')">学生名单</n-button>
                <n-button text @click="openClass(c.id,'tasks')">班级任务</n-button>
                <n-button size="small" type="primary" secondary @click="newTask(c.id)">发布任务</n-button>
              </footer>
            </article>
          </div>
        </n-tab-pane>

        <!-- 学生管理 -->
        <n-tab-pane name="students">
          <template #tab><SiteIcon name="users" :size="17"/>学生管理</template>
          <AdminToolbar v-model="studentSearch" placeholder="搜索学号或姓名" :count="'共 ' + filteredStudents.length + ' 名学生'">
            <n-select v-model:value="stuClassFilter" filterable clearable placeholder="全部班级" :options="classOptions" />
            <n-select v-model:value="attendance" clearable placeholder="今日打卡情况" :options="attendanceOptions" :disabled="loadFailures.includes('今日打卡')" />
            <template #actions>
              <n-button type="primary" @click="showImport = !showImport">{{ showImport ? '收起导入' : '批量导入学生' }}</n-button>
            </template>
          </AdminToolbar>
          <div style="margin-bottom: 14px">
            <n-card v-if="showImport" size="small">
              <p style="opacity:.65;font-size:13px;margin-top:0">每行一名学生：<code>学号,姓名,班级</code>（支持逗号/Tab 分隔，班级不存在会自动创建；默认密码 123）</p>
              <n-space style="margin-bottom: 10px">
                <n-button size="small" @click="downloadTemplate">📥 下载导入模板</n-button>
                <n-upload :show-file-list="false" accept=".csv,.txt" :custom-request="importFromFile">
                  <n-button size="small">📂 从 CSV / TXT 文件导入</n-button>
                </n-upload>
              </n-space>
              <n-input v-model:value="importText" type="textarea" :rows="5" placeholder="20240101,张三,电商2401&#10;20240102,李四,电商2401" />
              <n-button type="primary" style="margin-top: 10px" :loading="importing" @click="doImport">导入</n-button>
            </n-card>
          </div>

          <div>
            <n-space align="center" style="margin-bottom: 10px">
              <n-popconfirm v-if="stuClassFilter && !studentSearch.trim() && !attendance && !stuSelected.size" @positive-click="deleteClass(stuClassFilter)">
                <template #trigger><n-button size="small" type="error" quaternary>删除整班</n-button></template>
                确定删除「{{ classMap[stuClassFilter] }}」及该班所有学生？此操作不可撤销。
              </n-popconfirm>
              <template v-if="stuSelected.size > 0">
                <n-tag type="warning">已选 {{ stuSelected.size }} 人</n-tag>
                <n-popconfirm @positive-click="bulkDeleteStudents">
                  <template #trigger><n-button size="small" type="error">批量删除</n-button></template>
                  确定删除选中的 {{ stuSelected.size }} 名学生？所有成绩也会删除。
                </n-popconfirm>
                <n-button size="small" @click="stuSelected = new Set()">取消选择</n-button>
              </template>
            </n-space>
            <div class="table-scroll"><n-table size="small">
              <thead>
                <tr>
                  <th style="width:36px">
                    <n-checkbox :checked="allSelected" :indeterminate="someSelected" @update:checked="toggleAll" />
                  </th>
                  <th>学号</th><th>姓名</th><th>班级</th><th>今日打卡</th><th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="s in filteredStudents" :key="s.id" :style="stuSelected.has(s.id) ? 'background:rgba(79,70,229,.06)' : ''">
                  <td><n-checkbox :checked="stuSelected.has(s.id)" @update:checked="() => toggleStu(s.id)" /></td>
                  <td>{{ s.student_no }}</td>
                  <td>
                    <span @click="viewStu = s" style="cursor:pointer;color:var(--kp-primary,#4F46E5);font-weight:500">{{ s.name }}</span>
                  </td>
                  <td>{{ classMap[s.class_id] || '—' }}</td>
                  <td><span v-if="loadFailures.includes('今日打卡')">—</span>
                    <n-tag v-else size="small" round :bordered="false" :type="checked.has(s.id) ? 'success' : 'default'">{{ checked.has(s.id) ? '已打卡' : '未打卡' }}</n-tag>
                  </td>
                  <td>
                    <n-space size="small">
                      <n-popconfirm @positive-click="resetPwd(s)"><template #trigger><n-button size="tiny">重置密码</n-button></template>确认重置 {{ s.name }}（{{ s.student_no }}）的密码？</n-popconfirm>
                      <n-popconfirm @positive-click="removeStudent(s)"><template #trigger><n-button size="tiny" type="error" quaternary>删除</n-button></template>确定删除 {{ s.name }}？所有成绩也会删除。</n-popconfirm>
                    </n-space>
                  </td>
                </tr>
              </tbody>
            </n-table></div>
            <n-empty v-if="!filteredStudents.length" description="暂无符合条件的学生" />
          </div>

          <!-- 学生打字曲线弹窗 -->
          <n-modal :show="!!viewStu" preset="card" style="max-width:700px"
            :title="`${viewStu?.name || ''} · 打字曲线`"
            @update:show="v => !v && (viewStu = null)">
            <div v-if="!stuDetailData.length" style="text-align:center;padding:40px 0;opacity:.5">暂无练习记录</div>
            <div v-else>
              <div style="font-size:13px;opacity:.55;margin-bottom:10px">
                共 {{ stuDetailData.length }} 次记录 ·
                最高 {{ Math.max(...stuDetailData.map(r => r.cpm)).toFixed(0) }} CPM ·
                最近准确率 {{ stuDetailData[stuDetailData.length - 1]?.accuracy }}%
              </div>
              <div ref="stuChartEl" style="width:100%;height:300px" />
            </div>
          </n-modal>
        </n-tab-pane>

        <!-- 文稿管理 -->
        <n-tab-pane name="texts">
          <template #tab><SiteIcon name="book" :size="17"/>文稿管理</template>
          <AdminToolbar v-model="textSearch" placeholder="搜索标题或正文" :count="'共 ' + tableTexts.length + ' 篇'">
            <n-select v-model:value="tFilter.cats" multiple clearable filterable max-tag-count="responsive" placeholder="全部分类" :options="catFilterOptions" />
            <n-select v-model:value="tFilter.scope" clearable placeholder="可见范围" :options="scopes" />
            <template #actions>
              <n-button type="primary" @click="newText"><template #icon><SiteIcon name="plus" :size="17"/></template>添加文稿</n-button>
            </template>
          </AdminToolbar>
          <div class="subfilters">
            <n-select v-model:value="tFilter.lang" clearable placeholder="语言" :options="LANGS" size="small" />
            <n-select v-model:value="tFilter.diff" clearable placeholder="难度" :options="DIFF_OPTS" size="small" />
            <n-select v-model:value="tFilter.source" clearable placeholder="来源" :options="SOURCE_OPTS" size="small" />
            <n-button size="small" quaternary @click="tFilter = emptyFilters(); textSearch = ''">清空筛选</n-button>
          </div>
          <n-card v-if="selectedTexts.length" size="small" style="margin-bottom:12px" aria-label="文稿批量操作">
            <n-space align="center" :size="12">
              <n-tag type="info">已选 {{ selectedTexts.length }} 篇</n-tag>
              <n-button size="tiny" :disabled="textBusy" @click="textSelected = new Set()">取消选择</n-button>
              <template v-if="user.isSuper">
                <span>可见范围</span>
                <TextScopeButtons :scope="selectedScope" :disabled="textBusy || !canShareSelected"
                  @select="scope => chooseTextScope(selectedTexts, scope)" />
                <span v-if="!canShareSelected" style="font-size:12px;opacity:.6">个人文稿不支持共享</span>
              </template>
              <n-select v-model:value="bulkCategory" filterable tag clearable :disabled="textBusy"
                :options="categoryOptions" placeholder="选择或输入分类" size="small" style="width:180px" />
              <n-button size="small" :disabled="textBusy" @click="setSelectedCategory()">修改分类</n-button>
              <n-button size="small" :disabled="textBusy" @click="setSelectedCategory(true)">清空分类</n-button>
              <n-popconfirm :disabled="textBusy" @positive-click="deleteSelectedTexts">
                <template #trigger><n-button size="small" type="error" :disabled="textBusy">批量删除</n-button></template>
                确定删除选中的 {{ selectedTexts.length }} 篇文稿？删除不可恢复，关联任务将失去文稿。
              </n-popconfirm>
              <span v-if="textBusy" role="status">正在保存…</span>
            </n-space>
          </n-card>
          <div class="table-scroll texts"><n-table size="small">
            <thead><tr><th style="width:36px"><n-checkbox :checked="allTextsSelected" :indeterminate="someTextsSelected"
              :disabled="textBusy || !selectableTexts.length" aria-label="全选当前筛选结果中的可编辑文稿" @update:checked="toggleAllTexts" /></th><th>标题</th><th>分类</th><th>语言</th><th>难度</th><th>来源</th><th>字数</th><th>可见范围</th><th>操作</th></tr></thead>
            <tbody>
              <tr v-for="t in tableTexts" :key="t.id">
                <td><n-checkbox :checked="textSelected.has(t.id)" :disabled="textBusy || !canEditText(t)"
                  :aria-label="`选择文稿：${t.title}`" @update:checked="checked => toggleText(t, checked)" /></td>
                <td>{{ t.title }}</td>
                <td><n-tag v-if="t.category" size="tiny" round>{{ t.category }}</n-tag><span v-else style="opacity:.4">—</span></td>
                <td>{{ LANGS.find(l => l.value === t.lang)?.label }}</td>
                <td>{{ ['', '初级', '中级', '高级'][t.difficulty] }}</td>
                <td>{{ t.source !== 'builtin' ? '学生' : (teacherMap[t.owner_id]?.role === 'teacher' ? `教师·${teacherMap[t.owner_id].name}` : '内置') }}</td>
                <td>{{ t.content.length }}</td>
                <td><TextScopeButtons v-if="user.isSuper && t.source === 'builtin'" :scope="textScope(t)" :disabled="textBusy"
                  @select="scope => chooseTextScope([t], scope)" /><span v-else>{{ t.source === 'user' ? '个人文稿' : sharingLabel(t) }}</span></td>
                <td>
                  <n-space size="small">
                    <n-button size="tiny" @click="viewText(t)">查看</n-button>
                    <n-button size="tiny" type="primary" secondary @click="newTask(null, t.id)">布置任务</n-button>
                    <n-button v-if="canEditText(t)" size="tiny" :disabled="textBusy" @click="editText(t)">编辑</n-button>
                    <span v-if="!canEditText(t)" style="opacity:.55">共享只读</span>
                    <n-popconfirm v-if="canEditText(t)" :disabled="textBusy" @positive-click="deleteText(t)"><template #trigger><n-button size="tiny" type="error" quaternary :disabled="textBusy">删除</n-button></template>确定删除？</n-popconfirm>
                  </n-space>
                </td>
              </tr>
            </tbody>
          </n-table></div>
          <n-empty v-if="!tableTexts.length" description="暂无符合条件的文稿" />
        </n-tab-pane>

        <!-- 任务管理 -->
        <n-tab-pane name="tasks">
          <template #tab><SiteIcon name="tasks" :size="17"/>任务管理</template>
          <AdminToolbar v-model="taskSearch" placeholder="搜索任务标题或备注" :count="'共 ' + filteredTasks.length + ' 项任务'">
            <n-select v-model:value="taskClassFilter" clearable filterable placeholder="全部班级" :options="classOptions" />
            <n-select v-model:value="statusFilter" clearable placeholder="全部状态" :options="statusOptions" />
            <template #actions>
              <n-button type="primary" @click="newTask(taskClassFilter)"><template #icon><SiteIcon name="plus" :size="17"/></template>发布任务</n-button>
            </template>
          </AdminToolbar>

          <!-- 批量操作栏 -->
          <n-card v-if="taskSelected.size > 0" size="small" style="margin-bottom: 10px; border: 2px solid var(--kp-primary,#4F46E5)">
            <n-space align="center">
              <n-checkbox :checked="allTasksSelected" :indeterminate="someTasksSelected" @update:checked="toggleAllTasks" />
              <n-tag type="info">已选 {{ taskSelected.size }} 个任务</n-tag>
              <n-button size="small" @click="bulkExportCsv">📥 批量导出成绩</n-button>
              <n-popconfirm @positive-click="bulkSetTaskStatus('closed')">
                <template #trigger><n-button size="small">批量截止</n-button></template>
                将所选任务全部设为已截止？
              </n-popconfirm>
              <n-popconfirm @positive-click="bulkSetTaskStatus('archived')">
                <template #trigger><n-button size="small">批量归档</n-button></template>
                将所选任务全部归档？
              </n-popconfirm>
              <n-popconfirm @positive-click="bulkDeleteTasks">
                <template #trigger><n-button size="small" type="error">批量删除</n-button></template>
                确定删除所选 {{ taskSelected.size }} 个任务及其全部成绩？此操作不可撤销。
              </n-popconfirm>
              <n-button size="small" quaternary @click="taskSelected = new Set()">取消选择</n-button>
            </n-space>
          </n-card>
          <!-- 全选行（未选时显示） -->
          <div v-else-if="filteredTasks.length" style="padding: 4px 8px; margin-bottom: 6px">
            <n-checkbox :checked="false" @update:checked="toggleAllTasks">全选筛选结果</n-checkbox>
          </div>

          <n-empty v-if="!filteredTasks.length" description="暂无符合条件的任务" />
          <article v-for="t in filteredTasks" :key="t.id" class="task-row" :class="{ selected:taskSelected.has(t.id) }">
            <div class="task-main">
              <n-checkbox :checked="taskSelected.has(t.id)" @update:checked="() => toggleTask(t.id)" :aria-label="'选择任务 ' + t.title"/>
              <div>
                <div class="task-title"><strong>{{ t.title }}</strong>
                  <n-tag size="small" round :bordered="false" :type="taskTag(t)[1]">{{ taskTag(t)[0] }}</n-tag>
                </div>
                <div class="schedule"><SiteIcon name="calendar" :size="15"/>
                  {{ new Date(t.start_at).toLocaleString('zh-CN') }} 至 {{ new Date(t.deadline).toLocaleString('zh-CN') }}
                </div>
                <div class="task-settings">
                  <span v-for="id in taskClassMap[t.id]" :key="id">{{ classMap[id] }}</span>
                  <span>{{ Math.round(t.duration_sec / 60) }} 分钟</span><span>满分 {{ t.target_cpm ?? 60 }} CPM</span>
                  <span>{{ t.allow_pause ? '允许暂停' : '不可暂停' }}</span>
                  <span>{{ !t.allow_retry ? '仅一次' : t.score_rule === 'best' ? '取最高分' : '取最后一次' }}</span>
                </div>
              </div>
            </div>
            <div class="completion" v-if="!loadFailures.includes('学生指派') && !loadFailures.includes('任务成绩')">
              <b>完成 {{ progress[t.id]?.done || 0 }} / {{ progress[t.id]?.total || 0 }} 人</b>
              <div class="track"><i :style="{ width: (progress[t.id]?.total ? 100 * progress[t.id].done / progress[t.id].total : 0) + '%' }"></i></div>
              提交 {{ progress[t.id]?.submissions || 0 }} 次
            </div>
            <span v-else>完成情况暂不可用</span>
            <div class="task-actions">
                <n-button v-if="t.status === 'open' || t.status === 'closed'" size="small" type="info" @click="$router.push(`/admin/live/${t.id}`)">实时大屏</n-button>
                <n-button size="small" secondary type="primary" @click="viewTask = t">查看成绩</n-button>
                <n-button size="small" @click="exportTaskAllCsv(t)">导出成绩</n-button>
                <n-button size="small" @click="editTask(t)">编辑</n-button>
                <n-button v-if="t.status === 'open' && taskStatus(t) !== 'closed'" size="small" @click="setTaskStatus(t, 'closed')">截止</n-button>
                <n-button v-if="taskStatus(t) === 'closed'" size="small" type="warning" @click="openReopen(t)">重新开启</n-button>
                <n-button v-if="taskStatus(t) === 'closed'" size="small" @click="setTaskStatus(t, 'archived')">归档</n-button>
                <n-button v-if="t.status === 'draft'" size="small" type="primary" @click="setTaskStatus(t, 'open')">发布</n-button>
                <n-popconfirm @positive-click="deleteTask(t)"><template #trigger><n-button size="small" type="error" quaternary>删除</n-button></template>确定删除任务及其全部成绩？</n-popconfirm>
            </div>
          </article>

          <!-- 成绩详情 -->
          <n-modal :show="!!viewTask" preset="card" :title="`成绩 — ${viewTask?.title || ''}`" style="max-width: 1000px" @update:show="v => !v && (viewTask = null)">
            <n-space justify="end" style="margin-bottom: 10px">
              <n-button size="small" @click="refreshDetail" :loading="detailLoading">刷新成绩</n-button>
              <n-button size="small" @click="exportCsv" :disabled="detailLoading || !!detailError || !taskDetailRecs.length">📥 导出计分成绩</n-button>
              <n-button size="small" @click="exportAllCsv" :disabled="detailLoading || !!detailError || !records.filter(r => r.task_id === viewTask?.id).length">📥 导出全部提交</n-button>
            </n-space>
            <p v-if="detailLoading">正在读取成绩…</p>
            <p v-else-if="detailError" role="alert">{{ detailError }}，请点击刷新成绩重试。</p>
            <n-empty v-else-if="!taskDetailRecs.length" description="还没有学生提交" />
            <div v-else class="table-scroll"><n-table size="small">
              <thead><tr><th>#</th><th>学号</th><th>姓名</th><th>班级</th><th>成绩</th><th>CPM</th><th>准确率</th><th>用时</th><th>错误</th><th>提交时间</th></tr></thead>
              <tbody>
                <tr v-for="(r, i) in taskDetailRecs" :key="r.id">
                  <td>{{ r.completed === false ? '—' : i + 1 }}</td><td>{{ r.stu?.student_no }}</td><td>{{ r.stu?.name }}</td>
                  <td>{{ classMap[r.stu?.class_id] }}</td>
                  <td><b>{{ gradeLabel(r) }}</b></td><td><b>{{ Math.round(r.cpm) }}</b></td><td>{{ r.accuracy }}%</td>
                  <td>{{ r.total_sec }}s</td><td>{{ r.errors }}</td>
                  <td style="font-size:12px">{{ new Date(r.submitted_at).toLocaleString('zh-CN') }}</td>
                </tr>
              </tbody>
            </n-table></div>
          </n-modal>

          <!-- 新建/编辑任务 -->
          <n-modal v-model:show="showTask" :closable="!savingTask" :mask-closable="false" :close-on-esc="!savingTask" preset="card" :title="taskForm?.id ? '编辑任务' : '发布新任务'" style="max-width: 620px">
            <n-space vertical v-if="taskForm">
              <n-input v-model:value="taskForm.title" placeholder="任务标题，如：第3周打字测验" />
              <n-input v-model:value="taskForm.note" placeholder="任务说明/备注（可选）" />
              <div class="task-picker">
                <n-select v-model:value="taskTextCat" clearable placeholder="按分类筛选" :options="catFilterOptions" />
                <n-select v-model:value="taskForm.text_id" filterable clearable placeholder="选择练习文稿（可输入标题搜索）"
                  :options="taskTextOptions" />
              </div>
              <n-space align="center">
                <span>起止时间</span>
                <n-date-picker v-model:value="taskForm.range" type="datetimerange" />
              </n-space>
              <n-space align="center">
                <span>满分速度</span>
                <n-input-number v-model:value="taskForm.target_cpm" :min="1" :max="600" :precision="0" style="width:140px"><template #suffix>CPM</template></n-input-number>
                <span style="font-size:12px;opacity:.7">速度达标比例（最高 100%）× 准确率 × 100，未练满时长不计分</span>
              </n-space>
              <n-space align="center">
                <span>练习时长</span>
                <n-input-number v-model:value="taskForm.duration_min" :min="1" :max="60" style="width: 110px"><template #suffix>分钟</template></n-input-number>
                <span style="margin-left:12px">拼音提示</span>
                <n-switch v-model:value="taskForm.show_pinyin" />
                <span style="margin-left:12px">允许暂停</span>
                <n-switch v-model:value="taskForm.allow_pause" aria-label="允许暂停" />
              </n-space>
              <div v-if="taskForm.allow_pause" style="font-size:13px;opacity:.7">暂停不计时，截止时仍在暂停或未练满时长将记为未完成。</div>
              <n-space align="center">
                <span>允许重复提交</span>
                <n-switch v-model:value="taskForm.allow_retry" />
                <n-radio-group v-model:value="taskForm.score_rule" size="small" :disabled="!taskForm.allow_retry">
                  <n-radio-button value="best">取最高分</n-radio-button>
                  <n-radio-button value="last">取最后一次</n-radio-button>
                </n-radio-group>
              </n-space>
              <div>
                <b>指定班级（可多选）：</b>
                <n-checkbox-group v-model:value="taskForm.class_ids" style="margin-top: 6px">
                  <n-checkbox v-for="c in classes" :key="c.id" :value="c.id" :label="c.name" />
                </n-checkbox-group>
              </div>
              <div v-if="taskFormStudents.length">
                <b>学生名单（{{ taskFormStudents.filter(s => !taskForm.excluded.includes(s.id)).length }} 人，点击可排除个别学生）：</b>
                <n-space style="margin-top: 6px" :size="4">
                  <n-tag v-for="s in taskFormStudents" :key="s.id" round size="small" style="cursor:pointer"
                    :type="taskForm.excluded.includes(s.id) ? 'default' : 'success'"
                    @click="taskForm.excluded.includes(s.id) ? taskForm.excluded = taskForm.excluded.filter(x => x !== s.id) : taskForm.excluded.push(s.id)">
                    {{ taskForm.excluded.includes(s.id) ? '✕ ' : '' }}{{ s.name }}
                  </n-tag>
                </n-space>
              </div>
              <n-radio-group v-model:value="taskForm.status" size="small">
                <n-radio-button value="open">按起止时间开放</n-radio-button>
                <n-radio-button value="draft">存为草稿</n-radio-button>
              </n-radio-group>
              <n-button type="primary" block :loading="savingTask" :disabled="loading" @click="saveTask">{{ taskForm?.id ? '保存修改' : taskForm.status === 'draft' ? '保存草稿' : '确认发布' }}</n-button>
            </n-space>
          </n-modal>

          <!-- 重新开启任务弹窗 -->
          <n-modal v-model:show="showReopen" preset="card" title="重新开启任务" style="max-width: 420px">
            <n-space vertical>
              <div style="font-size:14px;opacity:.7">任务将立即对学生开放，请设置新的截止时间：</div>
              <n-date-picker v-model:value="reopenDeadline" type="datetime" :is-date-disabled="ts => ts < Date.now() - 86400000" style="width:100%" />
              <div style="font-size:12px;opacity:.5">已提交的学生成绩保留，实时大屏将显示所有同学的历史成绩</div>
              <n-space justify="end">
                <n-button @click="showReopen = false">取消</n-button>
                <n-button type="primary" @click="doReopen">确认开启</n-button>
              </n-space>
            </n-space>
          </n-modal>
        </n-tab-pane>

        <!-- 词库管理 -->
        <n-tab-pane name="gamewords">
          <template #tab><SiteIcon name="grid" :size="17"/>词库管理</template>
          <n-card size="small">
            <n-tabs type="segment" animated>
              <n-tab-pane name="en" tab="🔤 英文单词词库">
                <p style="opacity:.65;font-size:13px;margin-top:4px">
                  供「单词练习」和所有游戏的英文模式使用，打对单词即显示中文释义。每行一个：<code>单词,中文释义</code>。
                  {{ user.isSuper ? '你保存的单词全站可用。' : '你保存的单词仅对你的班级生效（与全站词库合并）。' }}
                </p>
                <n-space style="margin-bottom: 10px" :size="8">
                  <n-button size="small" @click="downloadWordTemplate">📥 下载 Excel 模板</n-button>
                  <n-upload :show-file-list="false" accept=".xlsx,.csv,.txt" :custom-request="importWordsFile">
                    <n-button size="small">📂 从 Excel / CSV 导入</n-button>
                  </n-upload>
                  <n-button size="small" @click="resetWordPairs">恢复默认</n-button>
                </n-space>
                <n-input v-model:value="wordPairs" type="textarea" :rows="14" placeholder="每行一个：单词,中文释义&#10;cat,猫&#10;speed,速度" />
                <div class="word-info">
                  <strong>识别到 {{ wordStats.valid }} 个单词</strong>
                  <n-tag v-if="wordStats.missing" type="warning" size="small">{{ wordStats.missing }} 个缺少释义</n-tag>
                  <n-tag v-if="wordStats.invalid" type="error" size="small">{{ wordStats.invalid }} 行格式无效</n-tag>
                  <n-tag v-if="wordStats.repeated" type="warning" size="small">{{ wordStats.repeated }} 个重复单词</n-tag>
                  <n-button type="primary" @click="saveWordPairs">保存单词词库</n-button>
                </div>
              </n-tab-pane>
              <n-tab-pane v-if="user.isSuper" name="zh" tab="🀄 中文词语词库">
                <p style="opacity:.65;font-size:13px;margin-top:4px">供游戏的中文模式使用（太空射击 / 消消乐 / 打地鼠等），每行一个词语。保存后对全体学生生效。</p>
                <n-input v-model:value="gameWordsZh" type="textarea" :rows="14" placeholder="每行一个词语" />
                <n-button type="primary" style="margin-top: 10px" @click="saveZhWords">保存中文词库</n-button>
              </n-tab-pane>
            </n-tabs>
          </n-card>
        </n-tab-pane>

        <!-- 游戏配置 -->
        <n-tab-pane v-if="user.isSuper" name="gameconfig">
          <template #tab><SiteIcon name="games" :size="17"/>游戏配置</template>
          <n-card size="small">
            <n-tabs type="segment" animated>
              <n-tab-pane name="space" tab="太空射击">
                <div class="game-caption">
                  <img src="/art/icons/space.webp" alt="" />
                  <div><strong>太空射击关卡</strong><div>保存后，学生下一次开始游戏时生效。</div></div>
                </div>
                <div class="game-fields">
                  <label v-for="f in gameFields" :key="f.key">
                    <strong>{{ f.label }}</strong>
                    <n-input-number v-model:value="gameCfg.spaceType[f.key]" :min="f.min" :max="f.max" :step="f.step" :precision="f.precision ?? 0" />
                    <small>{{ f.hint }}</small>
                  </label>
                </div>
                <n-space justify="end">
                  <n-button @click="gameCfg.spaceType = { ...DEFAULT_GAME_CFG.spaceType }">填入默认参数</n-button>
                  <n-button type="primary" @click="saveGameConfig">保存游戏配置</n-button>
                </n-space>
              </n-tab-pane>
              <n-tab-pane name="race" tab="赛跑竞速">
                <div class="game-caption">
                  <img src="/art/icons/race.webp" alt="" />
                  <div><strong>赛跑竞速文稿</strong><div>默认按语言随机抽取。指定文稿后，所有玩家和多人房间都会使用该文稿。</div></div>
                </div>
                <n-space vertical :size="12" style="max-width:420px">
                  <n-select v-model:value="gameCfg.racePinnedTextId" filterable :options="raceTextOptions" placeholder="选择指定文稿（默认随机）" clearable />
                  <n-button type="primary" @click="saveGameConfig">保存游戏配置</n-button>
                </n-space>
              </n-tab-pane>
            </n-tabs>
          </n-card>
        </n-tab-pane>

        <!-- 成就配置 -->
        <n-tab-pane v-if="user.isSuper" name="ach">
          <template #tab><SiteIcon name="star" :size="17"/>成就配置</template>
          <AdminToolbar v-model="achievementSearch" placeholder="搜索成就名称或说明" :count="'共 ' + visibleAchievements.length + ' 项成就'" />
          <n-empty v-if="!visibleAchievements.length" description="没有匹配的成就" />
          <div class="table-scroll"><n-table size="small">
            <thead><tr><th style="width:60px">图标</th><th style="width:140px">名称</th><th>说明</th><th style="width:100px">阈值</th><th style="width:80px"></th></tr></thead>
            <tbody>
              <tr v-for="a in visibleAchievements" :key="a.id">
                <td><n-input v-model:value="a.icon" size="small" /></td>
                <td><n-input v-model:value="a.title" size="small" /></td>
                <td><n-input v-model:value="a.description" size="small" /></td>
                <td><n-input-number v-model:value="a.threshold" size="small" :show-button="false" /></td>
                <td><n-button size="tiny" type="primary" @click="saveAch(a)">保存</n-button></td>
              </tr>
            </tbody>
          </n-table></div>
        </n-tab-pane>

        <!-- 教师账号（超管专属） -->
        <n-tab-pane v-if="user.isSuper" name="teachers">
          <template #tab><SiteIcon name="profile" :size="17"/>教师账号</template>
          <TeacherAccounts :classes="classes" :teachers="teachers" @reload="loadAll" @open-class="id => openClass(id, 'students')" />
        </n-tab-pane>
      </n-tabs>
    </n-spin>

    <n-modal v-model:show="showSharing" preset="card" title="指定共享教师" style="max-width: 540px" :mask-closable="!textBusy" :closable="!textBusy">
      <p>{{ sharingTargets.length === 1 ? sharingTargets[0]?.title : `为 ${sharingTargets.length} 篇文稿设置相同的共享教师` }}</p>
      <n-input v-model:value="teacherSearch" clearable placeholder="搜索教师姓名或账号" :disabled="textBusy" />
      <n-checkbox-group v-model:value="sharingTeachers" :disabled="textBusy" style="margin-top:16px;max-height:240px;overflow:auto">
        <n-space vertical><n-checkbox v-for="option in filteredTeacherOptions" :key="option.value" :value="option.value" :label="option.label" /></n-space>
      </n-checkbox-group>
      <n-empty v-if="!filteredTeacherOptions.length" description="没有匹配的教师" style="margin-top:16px" />
      <p v-if="sharingTargets.length > 1" style="font-size:12px;opacity:.65">保存后将替换这些文稿原有的共享名单。</p>
      <p style="opacity:.65">共享教师可以练习和布置任务，编辑、删除权限仍属于文稿所有者和管理员。已布置任务的教师和学生仍可读取任务文稿。</p>
      <n-button type="primary" :loading="textBusy" @click="saveSharing">保存可见范围</n-button>
    </n-modal>

    <n-modal v-model:show="showTextPreview" preset="card" :title="previewText?.title || '查看文稿'" style="max-width:800px">
      <template v-if="previewText">
        <n-space style="margin-bottom:12px">
          <n-tag size="small">{{ previewText.category || '未分类' }}</n-tag>
          <n-tag size="small">{{ LANGS.find(l => l.value === previewText.lang)?.label }}</n-tag>
          <n-tag v-if="!canEditText(previewText)" size="small" type="info">共享只读</n-tag>
        </n-space>
        <div class="text-preview-content" style="white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.9;max-height:60vh;overflow:auto">{{ previewText.content }}</div>
      </template>
    </n-modal>

    <!-- 添加文稿弹窗 -->
    <n-modal v-model:show="showText" preset="card" :title="textForm.id ? '编辑文稿' : '添加内置文稿'" style="max-width: 560px">
      <n-space vertical>
        <div class="tf-field"><span class="tf-label">标题</span><n-input v-model:value="textForm.title" placeholder="文稿标题" /></div>
        <n-space>
          <div class="tf-field"><span class="tf-label">语言</span>
            <n-select v-model:value="textForm.lang" :options="LANGS" style="width: 120px" /></div>
          <div class="tf-field"><span class="tf-label">难度</span>
            <n-select v-model:value="textForm.difficulty" style="width: 100px"
              :options="[{ label: '初级', value: 1 }, { label: '中级', value: 2 }, { label: '高级', value: 3 }]" /></div>
          <div class="tf-field"><span class="tf-label">分类</span>
            <n-select v-model:value="textForm.category" filterable tag clearable placeholder="选择或输入新分类"
              :options="categoryOptions" style="width: 200px" /></div>
        </n-space>
        <p style="margin:0;font-size:12px;opacity:.55">分类用于学生练习页快速筛选，如「课文」「专业术语」；下拉中直接输入文字并回车即可创建新分类</p>
        <n-input v-model:value="textForm.content" type="textarea" :rows="8" placeholder="文稿内容" />
        <n-button type="primary" @click="saveText">保存</n-button>
      </n-space>
    </n-modal>
  </div>
</template>

<style scoped>
.classes { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr)); gap:16px; }
.classes article,.task-row { --accent:var(--kp-primary); color:var(--kp-text); border:1px solid var(--kp-line); border-radius:15px; padding:18px; }
.classes article { display:flex; flex-direction:column; background:linear-gradient(150deg,color-mix(in srgb,var(--accent) 7%,transparent),transparent 55%); }
.classes article:nth-child(3n+2) { --accent:#0aa78f; }
.classes article:nth-child(3n) { --accent:#9462e9; }
.classes header,.classes footer,.attendance,.task-title,.schedule,.task-settings,.task-actions,.word-info,.subfilters { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.classes header { flex-wrap:nowrap; margin-bottom:auto; }
.class-icon { width:42px; height:42px; flex:none; background:color-mix(in srgb,var(--accent) 12%,transparent); color:var(--accent); border-radius:13px; display:grid; place-items:center; }
.classes h3 { font-size:17px; margin:0; overflow-wrap:anywhere; }
.classes small,.metrics,.attendance,.completion,.schedule,.task-settings { color:var(--kp-muted); font-size:13px; font-weight:400; }
.metrics { display:grid; grid-template-columns:1fr 1fr; padding:18px 0 14px; }
.metrics strong { display:block; font-size:23px; line-height:1.45; color:var(--kp-text); font-variant-numeric:tabular-nums; }
.metrics div + div { border-left:1px solid var(--kp-line); padding-left:18px; }
.attendance,.classes footer { justify-content:space-between; }
.track { height:6px; border-radius:8px; background:var(--kp-subtle); margin:7px 0 0; }
.track i { display:block; height:100%; background:var(--accent); border-radius:inherit; }
.classes footer { margin-top:18px; padding-top:14px; border-top:1px solid var(--kp-line); }
.task-row { display:grid; grid-template-columns:minmax(0,1fr) minmax(115px,14%) minmax(240px,33%); gap:24px; margin-bottom:12px; align-items:center; }
.task-row.selected { border-color:var(--kp-primary); background:color-mix(in srgb,var(--kp-primary) 4%,transparent); }
.task-main { display:flex; gap:12px; align-items:center; overflow-wrap:anywhere; }
.task-main .n-checkbox { flex:none; }
.task-title { font-size:16px; }
.schedule { gap:5px; margin:5px 0; }
.schedule svg { flex:none; }
.task-settings { font-size:12px; }
.completion .track { --accent:#13b899; margin:6px 0; }
.completion b { color:var(--kp-text); }
.task-actions { justify-content:flex-end; gap:8px; }
.task-picker { display:grid; grid-template-columns:150px minmax(0,1fr); gap:10px; }
.game-caption { display:flex; align-items:center; gap:12px; margin:10px 0 18px; color:var(--kp-muted); }
.game-caption img { width:64px; height:64px; object-fit:contain; }
.game-caption strong { font-size:18px; color:var(--kp-text); }
.game-fields { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,205px),1fr)); gap:12px; margin-bottom:20px; }
.game-fields label { padding:16px; background:var(--kp-subtle); display:grid; gap:12px; border-radius:12px; }
.game-fields small { color:var(--kp-muted); }
.subfilters { margin:-5px 0 16px; }
.subfilters .n-select { width:110px; }
.word-info { margin-top:14px; }
.word-info .n-button { margin-left:auto; }
.table-scroll { overflow-x:auto; max-width:100%; border-radius:12px; }
.table-scroll .n-table { min-width:660px; }
.table-scroll.texts .n-table { min-width:960px; }
.table-scroll .n-table th,.table-scroll .n-table td { padding:12px 10px; }
.table-scroll .n-table th { white-space:nowrap; color:var(--kp-muted); font-weight:600; }
.table-scroll td { overflow-wrap:anywhere; }
.table-scroll tr:hover td { background:var(--kp-subtle); }
.texts td:nth-child(2) { min-width:160px; font-weight:600; }
.texts td:last-child { width:235px; }
.teaching :deep(.n-tabs-tab-pad) { max-width:22px; }
.teaching :deep(.n-tabs-tab__label) { font-size:15px; }
@media(max-width:1050px) {
  .task-row { grid-template-columns:minmax(0,1fr) 120px; gap:14px; }
  .task-actions { grid-column:1/-1; justify-content:flex-start; }
}
@media(max-width:650px) {
  .task-row,.task-picker { grid-template-columns:minmax(0,1fr); }
  .task-row,.classes article { padding:13px; }
  .completion { display:flex; align-items:center; gap:10px; }
  .completion .track { flex:1; }
  .subfilters .n-select { width:92px; }
  .teaching :deep(.n-tabs-tab__label) { font-size:14px; }
}

.tf-field { display: flex; align-items: center; gap: 8px; }
.tf-field > .n-input { flex: 1; }
.tf-label { font-size: 13px; white-space: nowrap; opacity: .75; }
</style>
