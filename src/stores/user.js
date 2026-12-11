import { defineStore } from 'pinia'
import { supabase } from '../lib/supabase'
import { sessionToken, saveSession, clearSession } from '../lib/session'
import { clearGameWordsCache } from '../lib/gameWords'

const KEY = 'keypath_session'

export const useUserStore = defineStore('user', {
  state: () => ({
    user: sessionToken() ? JSON.parse(localStorage.getItem(KEY) || 'null') : null,
  }),
  getters: {
    isLogin: s => !!s.user,
    isStudent: s => s.user?.role === 'student',
    isTeacher: s => ['teacher', 'super'].includes(s.user?.role),
    isSuper: s => s.user?.role === 'super',
  },
  actions: {
    async login(account, name, password, { totpCode = '' } = {}) {
      const { data, error } = await supabase.rpc('fn_login_session', { p_account: account, p_name: name, p_password: password, p_code: totpCode })
      if (error) throw new Error('登录失败：' + error.message)
      if (!data.ok) throw new Error(data.msg)
      // 二步验证完成前不保存登录凭证。
      if (data.totp_required) return data
      if (!data.token) throw new Error('未获得登录凭证，请重试')
      saveSession(data.token, data.expires_at)
      clearGameWordsCache()
      this.user = data.user
      localStorage.setItem(KEY, JSON.stringify(data.user))
      return data
    },
    setUser(u) {
      this.user = u
      localStorage.setItem(KEY, JSON.stringify(u))
    },
    async logout() {
      try { await supabase.rpc('fn_logout_session') } catch { /* 离线时仍清除本机凭证 */ }
      clearGameWordsCache()
      clearSession()
      this.user = null
      localStorage.removeItem(KEY)
    },
    patch(p) {
      this.user = { ...this.user, ...p }
      localStorage.setItem(KEY, JSON.stringify(this.user))
    },
    async changePassword(oldPwd, newPwd) {
      const { data, error } = await supabase.rpc('fn_change_password', { p_user_id: this.user.id, p_old: oldPwd, p_new: newPwd })
      if (error) throw new Error(error.message)
      if (!data.ok) throw new Error(data.msg)
    },
    async saveProfile({ name, avatar }) {
      const upd = { avatar, must_complete_profile: false }
      if (name) upd.name = name
      const { error } = await supabase.from('users').update(upd).eq('id', this.user.id)
      if (error) throw new Error(error.message)
      this.patch({ ...upd, name: name || this.user.name })
    },
  },
})
