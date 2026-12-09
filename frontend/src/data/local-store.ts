import { SEED_ROWS } from './seed'
import type { EntryRow } from './types'
import { entriesStorageKey } from '@/runtime/deploy'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
//
// 存储键按部署前缀隔离：
//   - 根旧地址 `/` 与生产新前缀 `/monitoring/` 共用 `enviro-monitor-desk:entries`，
//     迁移后旧台账中的 BX-162 等历史交接、旧登记号可以直接查回；
//   - `/training/` 使用 `enviro-monitor-desk:training:entries`，培训数据与生产物理隔离。
export function storageKey(): string {
  return entriesStorageKey()
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function seedFallback(): Record<string, EntryRow[]> {
  return clone(SEED_ROWS)
}

/** 从当前命名空间的 localStorage 读取全部模块台账；首次访问用示例数据播种。 */
export function readStorage(): Record<string, EntryRow[]> {
  const fallback = seedFallback()
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback
  }
  const key = storageKey()
  const raw = window.localStorage.getItem(key)
  if (!raw) {
    window.localStorage.setItem(key, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, EntryRow[]>
    // 已持久化的模块覆盖种子，缺失的新模块仍回落到示例数据。
    return { ...fallback, ...parsed }
  } catch {
    window.localStorage.setItem(key, JSON.stringify(fallback))
    return fallback
  }
}

let cache: Record<string, EntryRow[]> | null = null

// 另一个标签页（旧打开页 / 生产新地址 / 培训页）写入同一台账时，
// 本页缓存立即失效，下一次读取重新从 localStorage 装载，避免旧页覆盖新数据。
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.key === storageKey()) {
      cache = null
    }
  })
}

export function allRows(): Record<string, EntryRow[]> {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function listRows(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

export function saveRows(key: string, rows: EntryRow[]): void {
  const next = { ...allRows(), [key]: rows }
  cache = next
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(storageKey(), JSON.stringify(next))
  }
}

export function resetRows(key: string): EntryRow[] {
  const rows = clone(SEED_ROWS[key] ?? [])
  saveRows(key, rows)
  return rows
}
