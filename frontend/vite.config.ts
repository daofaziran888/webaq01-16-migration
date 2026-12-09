/// <reference types="vitest" />
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 各页面从本地数据服务读取记录，入口位于 src/api/local-service.ts。
//
// 部署拓扑：同一份 dist 同时发布在 /、/monitoring/、/training/ 三个前缀下
// （由静态服务器做前缀映射与 SPA 回退）。构建使用相对 base './'，
// 使 index.html / desk.html 引用的 assets 始终相对当前文档所在前缀解析，
// 不会把 /monitoring/ 页面的脚本请求打到根前缀。
// dev server 仍使用根 base，/src 下的模块由 Vite 直接提供。
export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/',
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    // 关掉自动打开页面：起服务时只打印地址，不拉起浏览器
    open: false,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    rollupOptions: { input: { app: 'index.html', desk: 'desk.html' } },
    sourcemap: false,
  },
  test: {
    environment: 'jsdom',
    include: ['src/__tests__/**/*.test.ts'],
  },
}))
