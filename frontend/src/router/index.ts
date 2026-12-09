import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import { deployContext } from '@/runtime/deploy'

// 路由 base 跟随当前部署前缀：
//   根地址 /        -> base '/'，旧书签 /transfer、/calibration 照常命中；
//   /monitoring/    -> base '/monitoring/'，菜单链接停留在生产前缀内，不再跳回根 /calibration；
//   /training/      -> base '/training/'，培训导航与生产前缀完全分离。
const router = createRouter({
  history: createWebHistory(deployContext().routerBase),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
    // 前缀内的未知深链回到概览，避免只渲染外壳。
    { path: '/:pathMatch(.*)*', name: 'not-found', redirect: '/' },
  ],
})

export default router
