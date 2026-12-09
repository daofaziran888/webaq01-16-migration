#!/usr/bin/env node
/**
 * 样品流转工作台迁移后的生产静态服务器（零依赖）。
 *
 * 同一份 dist 同时挂载在三个前缀下：
 *   /             根旧地址（历史台账查询、旧书签兼容）
 *   /monitoring/  生产新前缀（唯一受理入口）
 *   /training/    培训前缀（前端按前缀使用独立 localStorage 命名空间）
 *
 * 前缀下的深链（如 /monitoring/transfer、/training/calibration）回退到 index.html，
 * 由前端路由按前缀解析；/monitoring/desk.html 等多页入口直接返回对应文件。
 *
 * 用法：
 *   npm run build
 *   node server.mjs            # 默认 127.0.0.1:4173
 *   PORT=5180 HOST=0.0.0.0 node server.mjs
 */
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DIST_DIR = resolve(__dirname, 'dist')
const HOST = process.env.HOST || '127.0.0.1'
const PORT = Number(process.env.PORT || 4173)

const PREFIXES = ['/monitoring', '/training']

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
}

function sendFile(res, filePath, status = 200) {
  const ext = extname(filePath).toLowerCase()
  readFile(filePath)
    .then((data) => {
      res.writeHead(status, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        // HTML 始终重新校验，带哈希的资源可长期缓存。
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
      })
      res.end(data)
    })
    .catch(() => {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('404 Not Found')
    })
}

/**
 * 把请求路径映射到 dist 内的文件相对路径。
 * 返回 { file, prefix } ；prefix 为命中的部署前缀（'' 表示根）。
 */
function resolveRequestPath(pathname) {
  const decoded = decodeURIComponent(pathname.split('?')[0])

  for (const prefix of PREFIXES) {
    if (decoded === prefix || decoded.startsWith(`${prefix}/`)) {
      const rel = decoded === prefix ? 'index.html' : decoded.slice(prefix.length + 1)
      return { rel: rel || 'index.html', prefix }
    }
  }
  return { rel: decoded === '/' ? 'index.html' : decoded.slice(1), prefix: '' }
}

function safeDistPath(rel) {
  const target = normalize(join(DIST_DIR, rel))
  if (target !== DIST_DIR && !target.startsWith(DIST_DIR + sep)) {
    return null
  }
  return target
}

const server = createServer((req, res) => {
  const url = req.url || '/'
  const pathname = url.split('?')[0]

  // 裸前缀补斜杠：/monitoring -> /monitoring/，保证 HTML 里的相对资源 ./assets 解析到前缀内。
  if (pathname === '/monitoring' || pathname === '/training') {
    res.writeHead(301, { Location: `${pathname}/` })
    res.end()
    return
  }

  const { rel, prefix } = resolveRequestPath(pathname)
  const direct = safeDistPath(rel)

  if (direct && existsSync(direct) && statSync(direct).isFile()) {
    sendFile(res, direct)
    return
  }

  // 目录请求（如 /monitoring/）→ 目录下 index.html。
  if (direct && existsSync(direct) && statSync(direct).isDirectory()) {
    sendFile(res, join(direct, 'index.html'))
    return
  }

  // 无扩展名的导航/深链（/monitoring/transfer、/training/calibration 等）→ SPA 回退。
  const looksLikeAsset = extname(rel) !== ''
  if (!looksLikeAsset) {
    sendFile(res, join(DIST_DIR, 'index.html'))
    return
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end(`404 Not Found: ${pathname}`)
})

server.listen(PORT, HOST, () => {
  if (!existsSync(DIST_DIR)) {
    console.error(`[serve] 未找到构建产物 ${DIST_DIR}，请先运行 npm run build`)
    process.exit(1)
  }
  console.log('[serve] 样品流转工作台迁移部署已启动：')
  console.log(`  根旧地址:      http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${PORT}/`)
  console.log(`  生产新前缀:    http://127.0.0.1:${PORT}/monitoring/transfer`)
  console.log(`  培训前缀:      http://127.0.0.1:${PORT}/training/`)
})

process.on('SIGTERM', () => server.close(() => process.exit(0)))
process.on('SIGINT', () => server.close(() => process.exit(0)))
