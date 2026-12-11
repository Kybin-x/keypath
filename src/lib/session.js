// 用户资料只用于显示；访问权限由数据库根据随机会话令牌验证。
const TOKEN_KEY = 'keypath_access_token'
const EXPIRY_KEY = 'keypath_access_expires'
export function sessionToken() {
  const expiry = Number(localStorage.getItem(EXPIRY_KEY) || 0)
  if (!Number.isFinite(expiry) || Date.now() >= expiry) return ''
  return localStorage.getItem(TOKEN_KEY) || ''
}
export function saveSession(token, expires) {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(EXPIRY_KEY, String(Date.parse(expires)))
}
export function clearSession() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(EXPIRY_KEY)
}
