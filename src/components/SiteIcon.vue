<script setup>
defineProps({ name: String, size: { type: Number, default: 20 } })
const paths = {
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  plus: 'M12 4v16M4 12h16',
  refresh: 'M20 4v6h-6M4 20v-6h6M4 9a8.5 8.5 0 0 1 16 1M20 15a8.5 8.5 0 0 1-16-1',
  home: 'M3 10 12 3l9 7v9a2 2 0 0 1-2 2h-5v-7h-4v7H5a2 2 0 0 1-2-2Z',
  practice: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
  games: 'M7 6h10q3 0 4 6l1 5q0 5-6 0l-1-1H9l-1 1q-6 5-6 0l1-5q1-6 4-6ZM6 11h4M8 9v4m7-1h.1m2.9-2h.1',
  leaderboard:'M7 4h10v6a5 5 0 0 1-10 0ZM7 6H3q0 6 4 6m10-6h4q0 6-4 6M12 15v5m-4 1h8',
  admin:'M3 4h18v13H3zM7 13l4-4 3 2 3-3m-5 9v4m-4 0h8',
  tasks:'M9 5H6Q4 5 4 7v12q0 2 2 2h12q2 0 2-2V7q0-2-2-2h-3M9 3h6v4H9ZM8 13l3 3 5-5',
  profile:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21q0-7 8-7t8 7Z',
  arrow:'M4 12h16m-7-7 7 7-7 7',
  next:'m9 5 7 7-7 7',
  down:'m5 9 7 7 7-7',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  users:'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 21q0-6 7-6t7 6M17 5q5 3 0 6m1 4q4 1 4 6',
  star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z',
  calendar:'M3 6h18v15H3ZM3 10h18M8 3v5m8-5v5M7 15h2m4 0h2',
  settings:'M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7Zm6 10h4v6h-4Z',
}
</script>
<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]" />
  </svg>
</template>
