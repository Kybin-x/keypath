export function typingSpeed(correctChars, elapsedSec) {
  const chars = Number.isFinite(correctChars) ? Math.max(0, correctChars) : 0
  const seconds = Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0
  // 首秒采用一秒观察窗，避免刚输入两字就显示数百 CPM。
  const minutes = Math.max(seconds, chars / 10, 1) / 60
  return { cpm: Math.round(chars / minutes), wpm: Math.round(chars / 5 / minutes) }
}
