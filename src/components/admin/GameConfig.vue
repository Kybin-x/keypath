<script setup>
import { ref, computed, onMounted } from 'vue'
import { NButton, NInputNumber, NSelect, NSpin, useMessage } from 'naive-ui'
import { games } from '../../data/games'
import { supabase } from '../../lib/supabase'
import { gameSettings, gameFields, mergeGame, gamePreset } from '../../lib/gameConfig'

const props = defineProps({ texts: Array })
const message = useMessage()
const id = ref('space')
const game = computed(() => games.find(g => g.id === id.value))
const saved = ref({})
const forms = ref({})
const busy = ref(true)
const failed = ref(false)
const textOptions = computed(() => props.texts.filter(t => t.source === 'builtin')
  .map(t => ({ label: t.title, value: t.id })))
const tips = {
  arcade: '三关共用倒计时，五关按比例延长。双人按单局计时，到时比体力。文章模式时长为三倍，电脑按句长放慢。',
  tug: '按单局计时，领先达到目标赢一局。文章按句计数，时长为三倍，电脑按句长放慢。',
  blitz: '每局第四题起每四题出现双倍星。文章模式时长为三倍，电脑按句长放慢。',
  flags: '三局两胜或五局三胜，时长按每小局计算。三旗连线赢一局，满格或到时比旗数。电脑间隔只影响单人陪练。',
  space: '速度越高、生成间隔越短，击落敌机的难度越大。',
  race: '陪练速度只影响单人赛。指定文稿同时用于单人和多人赛，学生需有文稿阅读权限。',
  reef: '目标为每层珍珠数，多层模式按单词长度递增。降低提示扣分，鼓励初学者尝试拼写。',
  garden: '连续拼对时每次多得 2 分，达到上限后不再增加。',
  orbit: '每关闪烁时间缩短 16 毫秒，建议入门时延长基础闪烁时间。',
  mole: '出现间隔越短，同一时间需要处理的字母或词语越多。',
  crush: '漏掉一个词扣一颗生命。每升一级，下落速度增加 0.1。',
  bomb: '倍率越高，引线燃烧越快。过关补充量按整条引线计算。',
  quest: '以下设置用于键盘神殿，文章模式按每段 90% 准确率过关。第一段速度决定是否拿到金钥匙。到达宝藏室后，末段速度和准确率均达标才有完美结局。',
}
const dirty = key => JSON.stringify(saved.value[key]) !== JSON.stringify(forms.value[key])
async function read() {
  const { data, error } = await supabase.from('app_config').select('value').eq('key', 'game_config').maybeSingle()
  if (error) throw error
  return data?.value || {}
}
async function load() {
  busy.value = true
  try {
    const config = await read()
    for (const g of games) {
      saved.value[g.id] = gameSettings(g.id, config)
      forms.value[g.id] = { ...saved.value[g.id] }
    }
    failed.value = false
  } catch { failed.value = true }
  finally { busy.value = false }
}
onMounted(load)
async function save() {
  if (busy.value || failed.value) return
  const key = id.value
  const form = { ...forms.value[key] }
  if (gameFields[key].some(f => form[f.key] == null)) return message.warning('请填写完整参数')
  busy.value = true
  try {
    const value = mergeGame(await read(), key, form)
    const { error } = await supabase.from('app_config').upsert({ key: 'game_config', value, updated_at: new Date().toISOString() })
    if (error) throw error
    saved.value[key] = form
    message.success('配置已保存，重新进入游戏时生效')
  } catch (e) { message.error('保存失败，' + e.message) }
  finally { busy.value = false }
}
</script>
<template>
  <n-spin :show="busy">
    <div v-if="failed" role="alert">游戏配置读取失败 <n-button @click="load">重试</n-button></div>
    <div class="game-config" v-else-if="forms[id]">
      <div class="choices">
        <button v-for="g in games" :key="g.id" @click="id = g.id" :aria-pressed="id === g.id" :style="{'--accent':g.color}">
          <img :src="'/art/icons/' + g.id + '.webp'" alt="" />{{ g.name }}<i v-if="dirty(g.id)" title="未保存"/>
        </button>
      </div>
      <section :style="{'--accent':game.color}">
        <header>
          <img :src="'/art/icons/' + id + '.webp'" alt="">
          <div><strong>{{ game.name }}</strong><p>{{ tips[id] }}</p></div>
        </header>
        <div class="presets">
          <b>快速设置</b>
          <n-button v-for="[level,label] in [['easy','入门'],['default','标准'],['hard','挑战']]" :key="level" size="small"
            @click="forms[id] = gamePreset(id, level, forms[id])">{{ label }}</n-button>
          <small>填入后可微调，保存后下次进入游戏时生效。</small>
        </div>
        <div class="fields" :key="id">
          <label v-for="f in gameFields[id]" :key="f.key">
            <b>{{ f.label }}</b>
            <n-input-number v-model:value="forms[id][f.key]" :min="f.min" :max="f.max" :step="f.step" :precision="f.precision">
              <template v-if="f.unit" #suffix>{{ f.unit }}</template>
            </n-input-number>
            <small>范围 {{ f.min }} – {{ f.max }} · 默认 {{ f.initial }}</small>
          </label>
          <label v-if="id === 'race'" class="race"><b>指定文稿</b>
            <n-select v-model:value="forms.race.textId" filterable clearable :options="textOptions" placeholder="随机抽取文稿" />
          </label>
        </div>
        <footer>
          <span>{{ dirty(id) ? '尚未保存' : '全站生效' }}</span>
          <n-button v-if="dirty(id)" @click="forms[id] = { ...saved[id] }">撤销修改</n-button>
          <n-button type="primary" :disabled="!dirty(id)" @click="save">保存本款游戏</n-button>
        </footer>
      </section>
    </div>
  </n-spin>
</template>
<style scoped>
.game-config { display:grid; grid-template-columns: minmax(165px,18%) minmax(0,1fr); gap:22px; color:var(--kp-text); }
.choices { display:grid; gap:5px; }
button[aria-pressed] { font:inherit; font-weight:650; color:var(--kp-text); display:flex; gap:12px; align-items:center; border-radius:12px; padding:6px 12px; background:transparent; border:1px solid transparent; cursor:pointer; }
button[aria-pressed]:hover { background:var(--kp-subtle); }
button[aria-pressed=true] { background:color-mix(in srgb,var(--accent) 10%,transparent); border-color:color-mix(in srgb,var(--accent) 50%,transparent); }
button img { width:38px; height:38px; }
i { width:7px; height:7px; border-radius:50%; background:#f9a128; }
section { border:1px solid var(--kp-line); border-radius:16px; overflow:hidden; display:flex; flex-direction:column; }
header,footer { display:flex; align-items:center; padding:18px; gap:12px; }
header { background:linear-gradient(110deg,color-mix(in srgb,var(--accent) 13%,transparent),transparent); }
header img { width:80px; height:80px; }
strong { font-size:21px; }
p,small,footer span { color:var(--kp-muted); margin:4px 0 0; }
.presets { display:flex; flex-wrap:wrap; align-items:center; gap:10px; padding:20px 22px 0; }
.presets small { margin:0; }
.fields { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr)); gap:18px; padding:22px; }
label { display:grid; gap:8px; }
.race { grid-column:1/-1; }
footer { margin-top:auto; flex-wrap:wrap; border-top:1px solid var(--kp-line); }
footer span { margin-right:auto; font-size:13px; }
@media(max-width:800px) {
.game-config { grid-template-columns:minmax(0,1fr); gap:12px; }
.choices { grid-template-columns:repeat(3,1fr); }
button[aria-pressed] { padding:4px 0; font-size:12px; flex-direction:column; gap:3px; }
header img { width:48px; height:48px; }
}
</style>
