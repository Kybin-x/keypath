import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { sessionToken, saveSession, clearSession } from '../src/lib/session'
import { useUserStore } from '../src/stores/user'
const rpc = vi.hoisted(() => vi.fn())
vi.mock('../src/lib/supabase', () => ({ supabase: { rpc } }))
vi.mock('../src/lib/gameWords', () => ({ clearGameWordsCache: vi.fn() }))
const profile = { id: 'teacher-a', name: '教师甲', role: 'teacher' }
const future = () => new Date(Date.now() + 3600000).toISOString()
beforeEach(() => { localStorage.clear(); setActivePinia(createPinia()); rpc.mockReset() })
it('旧版本仅存储用户资料不能恢复登录权限', () => {
  localStorage.setItem('keypath_session', JSON.stringify({ ...profile, role: 'super' }))
  expect(useUserStore().isLogin).toBe(false)
  expect(sessionToken()).toBe('')
})
it('令牌到期和退出后不能继续发送凭证', () => {
  saveSession('test', future()); expect(sessionToken()).toBe('test')
  saveSession('test', new Date(Date.now() - 1).toISOString()); expect(sessionToken()).toBe('')
  saveSession('test', future()); clearSession(); expect(sessionToken()).toBe('')
})
it('密码验证要求二步验证时不登录、不保存用户和令牌', async () => {
  rpc.mockResolvedValue({ data: { ok: true, totp_required: true } })
  const user = useUserStore()
  expect(await user.login('teacher', '', 'password')).toEqual({ ok: true, totp_required: true })
  expect(user.isLogin).toBe(false); expect(sessionToken()).toBe('')
})
it('服务端确认验证码后才保存签发的会话', async () => {
  rpc.mockResolvedValue({ data: { ok: true, token: 'issued-token', expires_at: future(), user: profile } })
  const user = useUserStore()
  await user.login('teacher', '', 'password', { totpCode: '123456' })
  expect(rpc).toHaveBeenCalledWith('fn_login_session', { p_account: 'teacher', p_name: '', p_password: 'password', p_code: '123456' })
  expect(user.user).toEqual(profile); expect(sessionToken()).toBe('issued-token')
})
it('退出请求保留凭证直到服务端撤销会话，随后清除本机资料', async () => {
  saveSession('issued-token', future())
  const user = useUserStore(); user.setUser(profile)
  let finish
  rpc.mockImplementation(() => new Promise(resolve => { expect(sessionToken()).toBe('issued-token'); finish = resolve }))
  const pending = user.logout()
  expect(sessionToken()).toBe('issued-token')
  finish({ error: null }); await pending
  expect(user.isLogin).toBe(false); expect(sessionToken()).toBe('')
  expect(localStorage.getItem('keypath_session')).toBeNull()
})
it('离线退出仍清除本机凭证', async () => {
  saveSession('issued-token', future()); const user = useUserStore(); user.setUser(profile)
  rpc.mockRejectedValue(new Error('offline')); await user.logout()
  expect(sessionToken()).toBe(''); expect(user.isLogin).toBe(false)
})
