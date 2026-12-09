/**
 * 部署前缀感知（迁移边界）。
 *
 * 同一份构建产物发布在同站点的三个前缀下：
 *   - `/`            根旧地址：迁移前入口，保留旧台账、旧登记号与书签，仅允许查询历史；
 *   - `/monitoring/` 样品流转工作台生产新前缀：唯一的生产受理入口，台账与根地址共用；
 *   - `/training/`   培训前缀：独立培训台账，绝不读写生产样品与核查。
 *
 * 路由 base、静态资源相对路径与 localStorage 命名空间都从当前路径推导，
 * 因此同一份 dist 不需要按前缀分别构建。
 */

export type DeployScope = 'legacy' | 'production' | 'training'

export interface DeployContext {
  /** 当前部署形态 */
  scope: DeployScope
  /** 中文环境名（页面横幅使用） */
  scopeName: string
  /** vue-router `createWebHistory` 的 base，统一以 `/` 结尾 */
  routerBase: string
  /** 部署前缀；根地址为 `/` */
  prefix: string
  /** localStorage 命名空间后缀：生产与旧根地址共用正式台账（空串），培训独立 */
  storageNamespace: '' | 'training'
  /** 是否培训环境 */
  training: boolean
  /** 是否生产新前缀 */
  production: boolean
  /** 是否仍在根旧地址 */
  legacyRoot: boolean
}

export const LEGACY_PREFIX = '/'
export const MONITORING_PREFIX = '/monitoring/'
export const TRAINING_PREFIX = '/training/'

/** 生产样品流转入口（带原编号时可追加 ?sample=BX-162） */
export const PRODUCTION_TRANSFER_ROUTE = '/transfer'

export function detectDeployContext(pathname: string): DeployContext {
  const path = pathname || '/'

  if (path === TRAINING_PREFIX.replace(/\/$/, '') || path.startsWith(TRAINING_PREFIX)) {
    return {
      scope: 'training',
      scopeName: '培训环境',
      routerBase: TRAINING_PREFIX,
      prefix: TRAINING_PREFIX,
      storageNamespace: 'training',
      training: true,
      production: false,
      legacyRoot: false,
    }
  }

  if (path === MONITORING_PREFIX.replace(/\/$/, '') || path.startsWith(MONITORING_PREFIX)) {
    return {
      scope: 'production',
      scopeName: '生产环境',
      routerBase: MONITORING_PREFIX,
      prefix: MONITORING_PREFIX,
      storageNamespace: '',
      training: false,
      production: true,
      legacyRoot: false,
    }
  }

  return {
    scope: 'legacy',
    scopeName: '旧地址（根路径）',
    routerBase: LEGACY_PREFIX,
    prefix: LEGACY_PREFIX,
    storageNamespace: '',
    training: false,
    production: false,
    legacyRoot: true,
  }
}

let cachedContext: DeployContext | null = null

/** 取得当前页面的部署上下文（SPA 内不切换前缀，可缓存）。 */
export function deployContext(): DeployContext {
  if (cachedContext === null) {
    const pathname = typeof window === 'undefined' ? LEGACY_PREFIX : window.location.pathname
    cachedContext = detectDeployContext(pathname)
  }
  return cachedContext
}

/** 仅供测试/强制重置上下文使用。 */
export function resetDeployContext(): void {
  cachedContext = null
}

/** 正式台账存储键：根旧地址与 /monitoring/ 共用 `enviro-monitor-desk:entries`，历史数据连续。 */
export function entriesStorageKey(namespace: string = deployContext().storageNamespace): string {
  return namespace
    ? `enviro-monitor-desk:${namespace}:entries`
    : 'enviro-monitor-desk:entries'
}

/** 迁移边界登记键（受理去重 / 交接留痕），培训环境同样独立。 */
export function migrationStorageKey(namespace: string = deployContext().storageNamespace): string {
  return namespace
    ? `enviro-monitor-desk:${namespace}:migration`
    : 'enviro-monitor-desk:migration'
}

/**
 * 拼接某个部署前缀下的应用内完整路径，例如
 * appPath('/monitoring/', '/transfer', { sample: 'BX-162' })
 *   -> '/monitoring/transfer?sample=BX-162'
 */
export function appPath(
  prefix: string,
  routePath: string,
  query?: Record<string, string | undefined>,
): string {
  const base = prefix.endsWith('/') ? prefix : `${prefix}/`
  const path = routePath.startsWith('/') ? routePath.slice(1) : routePath
  let url = `${base}${path}`
  if (query) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') params.set(key, value)
    }
    const qs = params.toString()
    if (qs) url += `?${qs}`
  }
  return url
}

/** 旧页 -> 生产新地址的交接链接，可携带原样品编号。 */
export function productionTransferUrl(sampleCode?: string): string {
  return appPath(MONITORING_PREFIX, PRODUCTION_TRANSFER_ROUTE, sampleCode ? { sample: sampleCode } : undefined)
}

/** 培训环境入口（保留给部署/导航核对使用）。 */
export function trainingUrl(routePath = '/'): string {
  return appPath(TRAINING_PREFIX, routePath)
}

/** 迁移边界统一口径：旧地址停止受理，未完办理携带原编号转入生产继续。 */
export const MIGRATION_POLICY = {
  title: '迁移边界：根旧地址已停止受理，未完办理请到 /monitoring/ 继续',
  detail:
    '样品流转工作台已从根地址迁移到 /monitoring/。根地址继续保留旧台账中的历史交接、旧登记号与书签查询，' +
    '但不再受理迁移边界之后的新交接；迁移前已打开、尚未办完的交接，请携带原样品编号到生产地址继续办理。' +
    '同一样品在生产台账中只保留一次实际受理及其对应的标样核查，重复提交按原编号归并，不会重复登记。',
  short: '旧地址仅保留历史查询；新受理与核查请在 /monitoring/ 生产地址按原编号继续。',
  blockMessage:
    '迁移边界已生效：根旧地址停止受理样品流转，请携带原编号前往 /monitoring/transfer 生产地址继续办理；' +
    '旧台账历史数据与旧书签仍可在本页查询。',
} as const
