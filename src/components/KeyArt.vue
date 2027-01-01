<script setup>
const rows = ['QWERTYUIOP', 'ASDFGHJKL;', 'ZXCVBNM']
</script>

<template>
  <svg viewBox="0 0 510 240" fill="none" aria-hidden="true">
    <circle cx="255" cy="120" r="113" fill="currentColor" opacity=".08"/>
    <g transform="translate(23 59) skewY(-6) skewX(12)">
      <rect width="419" height="183" rx="22" y="12" fill="#212153" opacity=".14"/>
      <rect width="419" height="178" rx="22" y="6" fill="#9ba4cf"/>
      <rect width="419" height="176" rx="22" fill="#dee4fa" stroke="white" stroke-width="3"/>
      <g v-for="(row, i) in rows" :key="row" :transform="'translate(' + (16+i*7) + ',' + (14+i*39) + ')'">
        <g v-for="(letter,j) in row" :key="letter" :transform="'translate(' + j*38 + ' 0)'">
          <rect y="5" width="34" height="31" rx="7" fill="#adb7dc"/>
          <rect width="34" height="31" rx="7" :fill="'ASDFJKL;'.includes(letter) ? 'currentColor' : '#fff'"/>
          <text x="17" y="21" text-anchor="middle" font-size="15" font-weight="700" :fill="'ASDFJKL;'.includes(letter) ? '#fff' : '#5a597f'">{{ letter }}</text>
        </g>
      </g>
      <rect x="296" y="97" width="101" height="31" rx="7" fill="#d78d39"/>
      <rect x="296" y="92" width="101" height="31" rx="7" fill="#ffc666"/>
      <path d="M356 101v9h-20m6-6-6 6 6 6" stroke="#67402e" stroke-width="3" stroke-linejoin="round"/>
      <g v-for="x in [20,87,334]" :key="x">
        <rect :x="x" y="136" :width="x===87?241:61" height="26" rx="6" fill="#adb7dc"/>
        <rect :x="x" y="132" :width="x===87?241:61" height="26" rx="6" fill="#fff"/>
      </g>
    </g>
    <path d="M18 8l5 15 15 5-15 5-5 15-5-15L0 28l13-5zM473 184l6 18 18 6-18 6-6 18-6-18-18-6 18-6z" fill="#ffbb4f"/>
    <path d="M456 14l13-9m-5 24 19-1m-17 14 15 8" stroke="currentColor" stroke-linecap="round" stroke-width="5"/>
  </svg>
</template>
