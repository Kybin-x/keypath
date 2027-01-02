<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  NConfigProvider, NMessageProvider, NDialogProvider,
  NLayoutContent, NDropdown, NAvatar, darkTheme, zhCN, dateZhCN,
} from 'naive-ui'
import { useUserStore } from './stores/user'
import { useSettingsStore } from './stores/settings'
import SiteIcon from './components/SiteIcon.vue'
import { avatarUrl } from './lib/avatar'

const user = useUserStore()
const settings = useSettingsStore()
const route = useRoute()
const router = useRouter()
const content = ref(null)
watch(() => route.path, () => content.value?.scrollTo({ top: 0, left: 0 }), { flush: 'post' })

const menuOptions = computed(() => {
  const links = [
    ['home','首页','首页'], ['practice','打字练习','练习'], ['games','打字游戏','游戏'],
  ]
  if (user.isStudent) links.push(['tasks','我的任务','任务'])
  links.push(['leaderboard','排行榜','排行'])
  if (user.isTeacher) links.push(['admin','教学管理','教学'])
  if (user.isLogin) links.push(['profile','个人中心','我的'])
  return links.map(([id, label, short]) => ({ id, label, short, path: id === 'home' ? '/' : '/' + id }))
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
  background: settings.isDark ? 'rgba(17, 17, 24, 0.72)' : 'rgba(255, 255, 255, 0.93)',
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
            <header class="header" :style="glassStyle">
              <div class="bar">
                <router-link class="logo" to="/" aria-label="键途首页">
                  <img src="/brand/keypath.svg" width="41" height="41" alt="">
                  <strong>键途</strong><span>KeyPath</span>
                </router-link>
                <nav aria-label="主导航">
                  <router-link v-for="item in menuOptions" :key="item.id" :to="item.path" :aria-label="item.label"
                    :class="{active: item.path === '/' + route.path.split('/')[1]}">
                    <SiteIcon :name="item.id" />
                    <span>{{ item.label }}</span><span class="brief">{{ item.short }}</span>
                  </router-link>
                </nav>
                <n-dropdown v-if="user.isLogin" :options="userOptions" @select="onUserSelect" trigger="click">
                  <button class="user-chip" :aria-label="user.user.name + '，账号菜单'">
                    <n-avatar fallback-src="/brand/keypath.svg" round :size="34" :src="avatarUrl(user.user.avatar, user.user.name)" />
                    <span class="details">{{ user.user.name }}
                      <small>{{ user.isTeacher ? (user.isSuper ? '超级管理员' : '教师') : user.user.class_name }}</small>
                    </span>
                    <SiteIcon name="down" :size="15"/>
                  </button>
                </n-dropdown>
                <router-link v-else to="/login" class="login"><SiteIcon name="profile" :size="17"/>登录</router-link>
              </div>
            </header>
            <n-layout-content ref="content" :native-scrollbar="false"
              :content-style="{ padding: 'var(--gutter)', minHeight:'100%', ...contentGlass }" class="content">
              <main class="kp-page" :class="{ unbounded: route.path.startsWith('/admin/live') || route.path.endsWith('/run') || route.path === '/practice' }">
                <router-view :key="route.meta.settings ? route.path : undefined" />
              </main>
            </n-layout-content>
          </div>
        </div>
      </n-dialog-provider>
    </n-message-provider>
  </n-config-provider>
</template>

<style scoped>
.app-bg { height:100vh; height:100dvh; background-attachment:fixed!important; --gutter:clamp(16px,2.2vw,32px); }
.app-blur { height:100%; display:flex; flex-direction:column; }
.content { min-height:0; flex:1; background:transparent; }
.header { color:var(--kp-text); border-bottom:1px solid var(--kp-line); position:relative; z-index:2; }
.bar { max-width:calc(1320px + 2 * var(--gutter)); margin:auto; padding:0 var(--gutter); display:flex; align-items:center; gap:20px; justify-content:space-between; min-height:72px; }
a { text-decoration:none; color:inherit; }
.logo,nav,nav a,.user-chip,.login { display:flex; align-items:center; }
.logo { font-size:19px; color:var(--kp-primary); font-weight:750; letter-spacing:-.6px; gap:6px; }
.logo strong { font-size:24px; font-weight:900; margin-left:3px; letter-spacing:0; }
nav { gap:clamp(2px,.65vw,12px); }
nav a { gap:7px; padding:11px clamp(10px,1.2vw,20px); font-size:15px; color:var(--kp-muted); border-radius:13px; line-height:22px; white-space:nowrap; font-weight:600; }
nav a.active,nav a:hover { color:var(--kp-primary); background:color-mix(in srgb,var(--kp-primary) 10%,transparent); }
nav a.active { font-weight:750; }
.user-chip { background:transparent; border:0; font:inherit; color:inherit; cursor:pointer; gap:9px; text-align:left; padding:0; }
.details,small { display:block; max-width:8em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:650; line-height:1.5; }
small { color:var(--kp-muted); font-weight:400; }
.login { padding:9px 22px; font-weight:650; gap:6px; border-radius:12px; color:var(--kp-on-primary); background:var(--kp-primary); box-shadow:0 4px 12px #205bea23; }
.login:hover { filter:brightness(.94); }
.brief { display:none; }
@media(max-width:1120px) {
  .logo span,.details { display:none; }
  .bar { gap:8px; }
  nav a { padding:10px; font-size:14px; }
}
@media(max-width:880px) {
  .bar { flex-wrap:wrap; padding-top:9px; padding-bottom:7px; }
  .logo span,.details { display:block; }
  .logo img { width:34px; height:34px; }
  .logo strong { font-size:21px; }
  .logo { font-size:16px; }
  .login { padding:7px 15px; }
  nav { order:3; width:100%; justify-content:space-between; }
  nav a { flex:1; justify-content:center; padding:6px 3px; border-radius:10px; }
  .app-bg { --gutter:14px; }
}
@media(max-width:610px) {
  .app-bg { --gutter:11px; }
  nav a { flex-direction:column; gap:2px; font-size:12px; line-height:15px; padding:5px 0; }
  nav a span { display:none; }
  .brief { display:inline; }
  .details { max-width:24vw; }
}
</style>
