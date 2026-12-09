import { listRows, saveRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

export const MODULE = 'transfer'
export const ENTITY = '样品流转'
export const NAME = '样品流转'
export const OPERATION_TERM = "登记流转"
export const FIELDS = ["样品编号", "接收单位", "送样日期", "登记编号", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["样品编号", "接收单位", "送样日期"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"登记流转": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}

// === 跨模块业务逻辑 ===

/** 获取样品关联的水质记录（消费者：transfer→water） */
export function getWaterForTransferSample(sampleCode: string): EntryRow[] {
  return listRows('water').filter((r) =>
    String(r['登记编号']).includes(sampleCode.substring(0, 5))
  )
}

/** 获取样品关联的分析报告（消费者：transfer→lab） */
export function getLabForTransferSample(sampleCode: string): EntryRow[] {
  return listRows('lab').filter((r) =>
    String(r['样本编号']).includes(sampleCode.substring(0, 6))
  )
}

/** 获取样品关联的土壤检测（消费者：transfer→soil） */
export function getSoilForTransferSample(sampleCode: string): EntryRow[] {
  return listRows('soil').filter((r) =>
    String(r['采样编号']).includes(sampleCode.substring(0, 5))
  )
}

/** 样品流转确认时更新样品追溯（写入者：transfer→trace-internal） */
export function buildSampleTrace(sampleCode: string) {
  const transferRecs = listRows('transfer').filter((r) =>
    String(r['样品编号']).includes(sampleCode)
  )
  const waterRecs = getWaterForTransferSample(sampleCode)
  const labRecs = getLabForTransferSample(sampleCode)
  const soilRecs = getSoilForTransferSample(sampleCode)

  return {
    sampleCode,
    transfers: transferRecs.map((t) => ({
      id: t.id,
      receiver: t['接收单位'],
      date: t['送样日期'],
      status: t.status,
    })),
    totalTransferSteps: transferRecs.length,
    hasWaterData: waterRecs.length > 0,
    hasLabReport: labRecs.length > 0,
    hasSoilData: soilRecs.length > 0,
    currentLocation: transferRecs.length > 0
      ? transferRecs[transferRecs.length - 1]['接收单位']
      : '未流转',
  }
}

/** 样品流转确认后触发标样核查（写入者：transfer→calibration） */
export function suggestCalibrationForSample(sampleCode: string): EntryRow | null {
  const transfers = listRows('transfer').filter((r) =>
    String(r['样品编号']).includes(sampleCode) && r.status === '已确认'
  )
  if (transfers.length === 0) return null
  // 统一走幂等联动：同一原编号只保留一条标样核查待办。
  return ensureCalibrationTodoForTransfer(transfers[transfers.length - 1]).cal
}

// ============================================================
// 迁移链路：样品流转受理 → 标样核查待办（按原编号 BX-162 归并）
// ============================================================

/** 核查记录上记录「核查来源」的字段名（同时是页面表格列）。 */
export const CAL_SOURCE_FIELD = '核查来源'
export const CAL_LINK_CODE_FIELD = '联动键'
export const CAL_SOURCE_TRANSFER_FIELD = '来源流转登记号'

/** 原编号归一化：BX-162 / bx-162 / BX 162 视为同一个原样品编号。 */
export function normalizeSampleCode(code: unknown): string {
  return String(code ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-_/]+/g, '')
}

/** 生成人类可读、可被浏览器核对的核查来源说明（含接收单位）。 */
export function buildCalibrationSourceText(transfer: EntryRow): string {
  const code = String(transfer['样品编号'] ?? '').trim()
  const receiver = String(transfer['接收单位'] ?? '').trim() || '未登记接收单位'
  const regNo = String(transfer['登记编号'] ?? '').trim() || `TRAN-${code}`
  const date = String(transfer['送样日期'] ?? '').trim()
  return (
    `样品流转交接 ${regNo}：原样品编号 ${code}，接收单位 ${receiver}` +
    `${date ? `，送样日期 ${date}` : ''}；送样受理后转入标样核查待办`
  )
}

/**
 * 按原编号查找已关联的标样核查记录：
 * 优先精确匹配 标样编号/联动键/来源样品编号，再回退到来源文本包含。
 * 已撤回的核查不计入，允许为新一轮受理重建待办。
 */
export function findLinkedCalibration(sampleCode: string): EntryRow | undefined {
  const key = normalizeSampleCode(sampleCode)
  if (!key) return undefined
  const calRows = listRows('calibration')
  return calRows.find((cal) => {
    if (String(cal.status) === '已撤回') return false
    const direct =
      normalizeSampleCode(cal['标样编号']) === key ||
      normalizeSampleCode(cal[CAL_LINK_CODE_FIELD]) === key ||
      normalizeSampleCode(cal['来源样品编号']) === key
    if (direct) return true
    const sourceText = `${String(cal[CAL_SOURCE_FIELD] ?? '')} ${String(cal['附注'] ?? '')}`
    return normalizeSampleCode(sourceText).includes(key)
  })
}

export interface CalibrationLinkResult {
  /** 关联到的标样核查记录（新建或既有） */
  cal: EntryRow
  /** 本次是否新建了核查待办 */
  created: boolean
  /** 是否归并到既有核查记录（重复受理不重复登记） */
  reused: boolean
}

/**
 * 样品流转受理后，确保存在一条按原编号对应的标样核查待办。
 * 幂等：旧台账里已有同编号核查、或旧页/新地址对同一原样品重复办理时，
 * 都归并到同一条 calibration 记录，生产台账只保留一次受理与一条核查。
 */
export function ensureCalibrationTodoForTransfer(transfer: EntryRow): CalibrationLinkResult {
  const rawCode = String(transfer['样品编号'] ?? '').trim()
  const existing = findLinkedCalibration(rawCode)

  if (existing) {
    // 兼容历史核查记录：只补联动来源与原编号键，不改写已有的浓度/核查结论。
    const patched: EntryRow = { ...existing }
    let changed = false
    if (!String(patched[CAL_SOURCE_FIELD] ?? '').trim()) {
      patched[CAL_SOURCE_FIELD] = buildCalibrationSourceText(transfer)
      changed = true
    }
    if (!String(patched[CAL_LINK_CODE_FIELD] ?? '').trim()) {
      patched[CAL_LINK_CODE_FIELD] = rawCode
      changed = true
    }
    if (!String(patched[CAL_SOURCE_TRANSFER_FIELD] ?? '').trim()) {
      patched[CAL_SOURCE_TRANSFER_FIELD] = String(transfer['登记编号'] ?? '').trim()
      changed = true
    }
    if (changed) {
      const rows = listRows('calibration').map((row) =>
        Number(row.id) === Number(existing.id) ? patched : row,
      )
      saveRows('calibration', rows)
    }
    return { cal: changed ? patched : existing, created: false, reused: true }
  }

  const calRows = listRows('calibration')
  const id = Math.max(0, ...calRows.map((row) => Number(row.id) || 0)) + 1
  const transferRegNo = String(transfer['登记编号'] ?? '').trim() || `TRAN-${rawCode}`
  const receiver = String(transfer['接收单位'] ?? '').trim()
  const cal: EntryRow = {
    id,
    status: '待确认',
    pending: true,
    abnormal: false,
    标样编号: rawCode,
    标样浓度: '待测定',
    核查结果: '待核查',
    [CAL_SOURCE_FIELD]: buildCalibrationSourceText(transfer),
    登记编号: `CALI-${rawCode}`,
    负责人: String(transfer['负责人'] ?? '').trim() || '质控接收员',
    生效版本: String(transfer['生效版本'] ?? '').trim() || 'v1',
    附注: `迁移联动：样品流转 ${transferRegNo} 受理后生成；接收单位 ${receiver || '未登记'}；接收员按原编号 ${rawCode} 完成核查`,
    [CAL_LINK_CODE_FIELD]: rawCode,
    来源样品编号: rawCode,
    [CAL_SOURCE_TRANSFER_FIELD]: transferRegNo,
    联动类型: 'transfer-acceptance',
  }
  saveRows('calibration', [...calRows, cal])
  return { cal, created: true, reused: false }
}