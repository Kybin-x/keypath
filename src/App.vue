<script setup>
import { computed, h, ref, watch, onBeforeUnmount } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  NConfigProvider, NMessageProvider, NDialogProvider, NLayout, NLayoutSider, NLayoutHeader,
  NLayoutContent, NMenu, NButton, NDropdown, NAvatar, darkTheme, zhCN, dateZhCN,
} from 'naive-ui'
import { useUserStore } from './stores/user'
import { useSettingsStore } from './stores/settings'
import { avatarUrl } from './lib/avatar'

const user = useUserStore()
const settings = useSettingsStore()
const route = useRoute()
const router = useRouter()
const narrow = window.matchMedia('(max-width: 899px)')
const collapsed = ref(narrow.matches)
function adjustMenu(event) { collapsed.value = event.matches }
narrow.addEventListener('change', adjustMenu)
onBeforeUnmount(() => narrow.removeEventListener('change', adjustMenu))
const content = ref(null)
watch(() => route.path, () => content.value?.scrollTo({ top: 0, left: 0 }), { flush: 'post' })

// label 渲染为 RouterLink：无论菜单选中态如何，点击始终可靠跳转
const mi = (path, icon, text) => ({
  key: path,
  icon: () => h('span', { 'aria-hidden': 'true', style: 'font-size: 16px' }, icon),
  label: () => h(RouterLink, { to: path }, { default: () => text }),
})
const menuOptions = computed(() => {
  const m = [
    mi('/', '🏠', '首页'),
    mi('/practice', '⌨️', '打字练习'),
    mi('/games', '🎮', '打字游戏'),
  ]
  if (user.isLogin && !user.isTeacher) m.push(mi('/tasks', '📋', '我的任务'))
  m.push(mi('/leaderboard', '🏆', '排行榜'))
  if (user.isLogin) m.push(mi('/profile', '👤', '个人中心'))
  if (user.isTeacher) m.push(mi('/admin', '🛠️', '教学管理'))
  return m
})

const userOptions = computed(() => user.isLogin
  ? [{ label: '个人中心', key: 'profile' }, { label: '退出登录', key: 'logout' }]
  : [{ label: '登录', key: 'login' }])

async function onUserSelect(key) {
  if (key === 'logout') { await user.logout(); router.push('/') }
  else if (key === 'login') router.push('/login')
  else router.push('/profile')
}

const theme = computed(() => settings.isDark ? darkTheme : null)
const bgStyle = computed(() => {
  const s = { background: settings.background }
  return s
})
// 磨砂玻璃：保证图片/深色背景下导航文字可读
const glassStyle = computed(() => ({
  background: settings.isDark ? 'rgba(17, 17, 24, 0.72)' : 'rgba(255, 255, 255, 0.78)',
  backdropFilter: 'blur(14px)',
  WebkitBackdropFilter: 'blur(14px)',
}))
// 内容区在图片背景下加一层更轻的衬底，保证正文可读且背景仍可见
const contentGlass = computed(() => settings.bgMode === 'image' && settings.bgImage
  ? {
      background: settings.isDark ? 'rgba(10, 10, 16, 0.5)' : 'rgba(255, 255, 255, 0.55)',
      backdropFilter: 'blur(6px)',
      WebkitBackdropFilter: 'blur(6px)',
    }
  : {})
const blurStyle = computed(() => settings.bgMode === 'image' && settings.bgBlur > 0
  ? { backdropFilter: `blur(${settings.bgBlur}px)` } : {})

watch(() => settings.themeDef, t => {
  document.documentElement.dataset.theme = t.dark ? 'dark' : 'light'
  document.documentElement.style.setProperty('--kp-primary', t.primary)
  document.documentElement.style.setProperty('--kp-secondary', t.secondary)
}, { immediate: true })

// 登录后同步个人设置
watch(() => user.user?.id, id => { if (id) settings.loadRemote(id) }, { immediate: true })
</script>

<template>
  <n-config-provider :theme="theme" :theme-overrides="settings.naiveOverrides" :locale="zhCN" :date-locale="dateZhCN" style="height: 100%">
    <n-message-provider>
      <n-dialog-provider>
        <div class="app-bg" :style="bgStyle">
          <div class="app-blur" :style="blurStyle">
            <n-layout style="height: 100vh; background: transparent">
              <n-layout-header class="header" bordered :style="glassStyle">
                <div class="logo" @click="router.push('/')">
                  <span class="logo-icon">⌨️</span>
                  <span class="logo-text">键途 <small>KeyPath</small></span>
                </div>
                <div class="header-right">
                  <template v-if="user.isLogin">
                    <n-dropdown :options="userOptions" @select="onUserSelect">
                      <div class="user-chip">
                        <n-avatar round size="small" :src="avatarUrl(user.user.avatar, user.user.name)" />
                        <span class="uname">{{ user.user.name }}</span>
                        <span v-if="user.user.class_name" class="uclass">{{ user.user.class_name }}</span>
                        <span v-if="user.isTeacher" class="uclass">{{ user.isSuper ? '超级管理员' : '教师' }}</span>
                      </div>
                    </n-dropdown>
                  </template>
                  <n-button v-else type="primary" size="small" round @click="router.push('/login')">登录</n-button>
                </div>
              </n-layout-header>
              <n-layout has-sider style="height: calc(100vh - 56px); background: transparent">
                <n-layout-sider bordered collapse-mode="width" :collapsed-width="56" :width="190"
                  :collapsed="collapsed" show-trigger @collapse="collapsed = true" @expand="collapsed = false"
                  :native-scrollbar="false" :style="glassStyle">
                  <n-menu :value="'/' + route.path.split('/')[1]" :options="menuOptions" :collapsed="collapsed"
                    :collapsed-width="56" @update:value="k => route.path !== k && router.push(k)" />
                </n-layout-sider>
                <n-layout-content ref="content" :native-scrollbar="false"
                  :content-style="{ padding: 'clamp(10px, 2vw, 24px)', minHeight: '100%', ...contentGlass }" style="background: transparent">
                  <div class="kp-page" :class="{ unbounded: route.path.startsWith('/admin/live') || route.path.endsWith('/run') || route.path === '/practice' }">
                    <router-view />
                  </div>
                </n-layout-content>
              </n-layout>
            </n-layout>
          </div>
        </div>
      </n-dialog-provider>
    </n-message-provider>
  </n-config-provider>
</template>

<style scoped>
.app-bg { height: 100vh; background-attachment: fixed !important; }
.app-blur { height: 100%; }
.header { height: 56px; display: flex; align-items: center; justify-content: space-between;
  padding: 0 20px; background: transparent; }
.logo { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.logo-icon { font-size: 24px; }
.logo-text { font-size: 20px; font-weight: 700;
  background: linear-gradient(90deg, var(--kp-primary), var(--kp-secondary));
  -webkit-background-clip: text; background-clip: text; color: transparent; }
.logo-text small { font-size: 12px; font-weight: 500; }
.header-right { display: flex; align-items: center; gap: 12px; }
.user-chip { display: flex; align-items: center; gap: 8px; cursor: pointer; padding: 4px 10px;
  border-radius: 20px; background: rgba(127,127,127,.1); }
.uname { font-weight: 600; font-size: 14px; }
.uclass { font-size: 12px; opacity: .6; }
.user-chip { max-width: 42vw; }
.uname, .uclass { text-overflow: ellipsis; white-space: nowrap; overflow: hidden; }
:deep(.n-menu-item-content) { border-radius: 10px; }
@media (max-width: 680px) {
  .uclass, .logo-text small { display: none; }
  .header { padding: 0 12px; }
}
</style>
