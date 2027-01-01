<script setup>
import { KEY_DRILLS } from '../data/texts'

defineEmits(['start'])

const groups = {}
for (const drill of KEY_DRILLS) (groups[drill.cat] ||= []).push(drill)
const { 指法专项: fingers, ...sections } = groups
const intro = fingers.find(d => d.key === 'f-seq')
const hands = ['f-l', 'f-r'].map(prefix => fingers.filter(d => d.key.startsWith(prefix)))

// 每个键的第二个字符表示按住 Shift 时的符号。
const rows = [
  ['1!', '2@', '3#', '4$', '5%', '6^', '7&', '8*', '9(', '0)', '-_', '=+'],
  [...'qwertyuiop', '[{', ']}'],
  [...'asdfghjkl', ';:', "'\""],
  ['⇧', ...'zxcvbnm', ',<', '.>', '/?', '⇧'],
]
const caps = rows.flatMap((row, y) => row.map((chars, x) => ({
  chars, x: x * 7 + [0, 2, 5, 1][y], y: y * 7,
})))
</script>

<template>
  <div class="sections">
    <section v-for="(drills, name) in sections" :key="name">
      <h3>{{ name }}</h3>
      <div class="choices">
        <button v-for="d in drills" :key="d.key" type="button" :aria-label="d.title" @click="$emit('start', d)">
          <span v-if="d.key === 'home'">基准键位 <small>ASDF JKL;</small></span>
          <span v-else-if="d.key === 'weak'">弱指专项 <small>小指 / 无名指</small></span>
          <span v-else>{{ d.title }}</span>
          <svg viewBox="0 0 85 27" aria-hidden="true">
            <rect v-for="cap in caps" :key="cap.x + '-' + cap.y" :x="cap.x" :y="cap.y" width="5.5" height="5.5"
              rx="1.2" :class="{ lit: [...cap.chars].some(c => d.keys.includes(c)) }" />
          </svg>
        </button>
      </div>
    </section>
  </div>
  <section class="fingers">
    <header>
      <h3>指法专项</h3>
      <button type="button" class="intro" @click="$emit('start', intro)">{{ intro.title }} →</button>
    </header>
    <div class="hands">
      <div v-for="hand in hands" :key="hand[0].key" class="hand">
        <button v-for="d in hand" :key="d.key" type="button" :aria-label="d.title" @click="$emit('start', d)">
          {{ d.label }}
          <span class="keys"><kbd v-for="letter in d.keys" :key="letter">{{ letter }}</kbd></span>
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.sections { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; }
section { --accent: var(--kp-primary); }
.sections section { display: flex; flex-direction: column; }
.sections section:nth-child(2) { --accent: #3587e9; }
.sections section:nth-child(3) { --accent: #0eaa91; }
h3 { margin: 0; display: flex; align-items: center; gap: 9px; font-size: 16px; }
h3::before { content: ''; width: 4px; height: 16px; border-radius: 3px; background: var(--accent); }
.choices { display: grid; flex: 1; grid-auto-rows: 1fr; gap: 9px; margin-top: 12px; }
button {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  min-width: 0; padding: 10px 16px; font: inherit; color: inherit; font-weight: 600;
  border: 1px solid rgba(125,133,160,.21); border-radius: 10px; background: transparent;
  cursor: pointer; transition: border-color .15s, background-color .15s;
}
button:hover, button:focus-visible {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 6%, transparent);
}
small { display: inline-block; font-size: 12px; opacity: .68; font-weight: 500; margin-left: 4px; }
.choices svg { flex: none; width: 85px; fill: rgba(135,146,170,.25); }
.lit { fill: var(--accent); }
.fingers { margin-top: 22px; padding-top: 18px; border-top: 1px solid rgba(125,133,160,.18); }
header { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.intro { padding: 5px 12px; font-size: 13px; background: color-mix(in srgb, var(--accent) 7%, transparent); }
.hands, .hand { display: grid; gap: 10px; }
.hand { grid-template-columns: repeat(5, minmax(0, 1fr)); }
.hand:last-child { --accent: #0eaa91; }
.hand button { flex-direction: column; justify-content: center; padding: 10px 4px; }
.keys { display: flex; gap: 5px; }
kbd {
  font: 600 13px/22px monospace; width: 24px; border-radius: 5px;
  color: color-mix(in srgb, var(--accent) 65%, currentColor);
  background: color-mix(in srgb, var(--accent) 9%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent) 20%, transparent); border-bottom-width: 2px;
}
@container (max-width: 930px) {
  .sections { gap: 12px; }
  .choices button { padding-inline: 10px; }
  small { display: block; margin-left: 0; }
  .choices svg { width: 70px; }
}
@media (max-height: 830px) {
  .choices { margin-top: 8px; gap: 7px; }
  .choices button, .hand button { padding-block: 7px; }
  .fingers { margin-top: 14px; padding-top: 12px; }
  header { margin-bottom: 8px; }
}
@container (max-width: 620px) {
  .sections { grid-template-columns: 1fr; gap: 18px; }
  .choices { grid-auto-rows: auto; gap: 6px; margin-top: 8px; }
  .choices button { min-height: 46px; }
  small { display: inline-block; margin-left: 4px; }
  .hands { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .hand { grid-template-columns: 1fr; }
}
@container (max-width: 360px) {
  .keys { gap: 2px; }
  kbd { width: 19px; }
  small { display: block; margin-left: 0; }
  .choices svg { width: 64px; }
  .hand button { font-size: 13px; }
}
</style>
