/**
 * 迁移专项测试：部署前缀识别、培训隔离键、BX-162 流转→核查幂等联动、
 * 根旧地址受理边界与通用关键词检索。
 */
import { beforeEach, describe, expect, it } from 'vitest'

import { saveRows, allRows, listRows } from '@/data/local-store'
import { SEED_ROWS } from '@/data/seed'
import type { EntryRow } from '@/data/types'
import { filterRows, createEntry, runAction } from '@/api/local-service'
import {
  ensureCalibrationTodoForTransfer,
  findLinkedCalibration,
  normalizeSampleCode,
} from '@/domain/transfer'
import { detectDeployContext, entriesStorageKey, resetDeployContext } from '@/runtime/deploy'

function resetAllData() {
  for (const [key, rows] of Object.entries(SEED_ROWS)) {
    saveRows(key, [...rows.map((row) => ({ ...row }))])
  }
  resetDeployContext()
  if (typeof window !== 'undefined' && window.location.pathname !== '/') {
    window.history.pushState({}, '', '/')
    resetDeployContext()
  }
}

const BX_162: EntryRow = {
  id: 100,
  status: '草稿',
  pending: true,
  abnormal: false,
  样品编号: 'BX-162',
  接收单位: '市北生态环境监测站接收组',
  送样日期: '2026-12-08',
  登记编号: 'TRAN-BX162',
  负责人: '林晓（送样员）',
  生效版本: 'v1.0',
  附注: '迁移前旧地址登记的本轮样品',
}

describe('部署前缀与存储命名空间', () => {
  it('根路径识别为旧地址形态并共用正式台账键', () => {
    const ctx = detectDeployContext('/transfer')
    expect(ctx.scope).toBe('legacy')
    expect(ctx.routerBase).toBe('/')
    expect(ctx.storageNamespace).toBe('')
    expect(entriesStorageKey('')).toBe('enviro-monitor-desk:entries')
  })

  it('/monitoring/ 识别为生产前缀且仍用正式台账键（历史数据连续）', () => {
    const ctx = detectDeployContext('/monitoring/transfer?sample=BX-162')
    expect(ctx.scope).toBe('production')
    expect(ctx.routerBase).toBe('/monitoring/')
    expect(ctx.prefix).toBe('/monitoring/')
    expect(ctx.storageNamespace).toBe('')
    expect(entriesStorageKey(ctx.storageNamespace)).toBe('enviro-monitor-desk:entries')
  })

  it('/training/ 识别为培训前缀并使用独立台账键', () => {
    const ctx = detectDeployContext('/training/calibration')
    expect(ctx.scope).toBe('training')
    expect(ctx.routerBase).toBe('/training/')
    expect(ctx.training).toBe(true)
    expect(ctx.storageNamespace).toBe('training')
    expect(entriesStorageKey(ctx.storageNamespace)).toBe(
      'enviro-monitor-desk:training:entries',
    )
  })

  it('原编号归一化忽略大小写、空格与连字符', () => {
    expect(normalizeSampleCode('bx 162')).toBe(normalizeSampleCode('BX-162'))
    expect(normalizeSampleCode('BX162')).toBe('BX162')
  })
})

describe('BX-162 流转受理 → 标样核查待办（幂等）', () => {
  beforeEach(resetAllData)

  it('首次受理生成一条按原编号登记、带来源与接收单位的待办', () => {
    const result = ensureCalibrationTodoForTransfer(BX_162)
    expect(result.created).toBe(true)
    expect(result.reused).toBe(false)
    expect(result.cal['标样编号']).toBe('BX-162')
    expect(result.cal.status).toBe('待确认')
    expect(result.cal.pending).toBe(true)
    const source = String(result.cal['核查来源'])
    expect(source).toContain('样品流转交接')
    expect(source).toContain('TRAN-BX162')
    expect(source).toContain('市北生态环境监测站接收组')

    const cals = allRows()['calibration'].filter(
      (row) => normalizeSampleCode(row['标样编号']) === 'BX162',
    )
    expect(cals).toHaveLength(1)
  })

  it('同一原样品重复办理归并到同一条核查，不重复登记', () => {
    const first = ensureCalibrationTodoForTransfer(BX_162)
    const second = ensureCalibrationTodoForTransfer({ ...BX_162, status: '已确认' })
    expect(second.created).toBe(false)
    expect(second.reused).toBe(true)
    expect(second.cal.id).toBe(first.cal.id)

    const cals = listRows('calibration').filter(
      (row) => normalizeSampleCode(row['标样编号']) === 'BX162',
    )
    expect(cals).toHaveLength(1)
  })

  it('兼容旧台账中已存在的 BX-162 核查：只补来源，不改写既有浓度/结论', () => {
    const legacyCal: EntryRow = {
      id: 900,
      status: '待确认',
      pending: true,
      abnormal: false,
      标样编号: 'BX-162',
      标样浓度: '0.500mg/L',
      核查结果: '待核查',
      登记编号: 'CALI-LEGACY-BX162',
      负责人: '旧质控员',
      生效版本: 'v1',
      附注: '历史核查记录',
    }
    saveRows('calibration', [...allRows()['calibration'], legacyCal])

    expect(findLinkedCalibration('BX-162')?.id).toBe(900)
    const result = ensureCalibrationTodoForTransfer(BX_162)
    expect(result.created).toBe(false)
    expect(result.cal.id).toBe(900)
    expect(result.cal['标样浓度']).toBe('0.500mg/L')
    expect(String(result.cal['核查来源'])).toContain('市北生态环境监测站接收组')

    const cals = listRows('calibration').filter(
      (row) => normalizeSampleCode(row['标样编号']) === 'BX162',
    )
    expect(cals).toHaveLength(1)
  })
})

describe('迁移边界服务层与关键词检索', () => {
  beforeEach(resetAllData)

  it('根旧地址拒绝样品流转登记与动作，/monitoring 生产前缀放行并联动核查', () => {
    // jsdom 默认路径为根 /，部署上下文是 legacy。
    const blockedCreate = createEntry('transfer', {
      样品编号: 'BX-777',
      接收单位: '旧页单位',
      送样日期: '2026-12-09',
    })
    expect(blockedCreate.ok).toBe(false)
    expect(blockedCreate.message).toContain('/monitoring/')

    const blockedAction = runAction('transfer', 1, '登记流转')
    expect(blockedAction.ok).toBe(false)

    // 切换到生产前缀后重新检测上下文（localStorage 键仍与根地址共用）。
    window.history.pushState({}, '', '/monitoring/transfer')
    resetDeployContext()

    const created = createEntry('transfer', {
      样品编号: 'BX-777',
      接收单位: '生产接收站',
      送样日期: '2026-12-09',
    })
    expect(created.ok).toBe(true)
    const createdRow = listRows('transfer').find((row) => row['样品编号'] === 'BX-777')
    expect(createdRow).toBeDefined()

    const actionResult = runAction('transfer', Number(createdRow!.id), '登记流转')
    expect(actionResult.ok).toBe(true)
    expect(actionResult.linkNote).toContain('BX-777')
    expect(actionResult.linkedCalibrationId).toBeDefined()

    const linked = listRows('calibration').filter((row) => row['标样编号'] === 'BX-777')
    expect(linked).toHaveLength(1)
    expect(String(linked[0]['核查来源'])).toContain('生产接收站')

    // 还原根路径，避免影响同文件后续状态。
    window.history.pushState({}, '', '/')
    resetDeployContext()
  })

  it('keyword 跨全部字段检索旧登记号，字段筛选保持原有行为', () => {
    const rows = SEED_ROWS.transfer
    expect(filterRows(rows, { keyword: 'TRAN-0002' })).toHaveLength(1)
    expect(filterRows(rows, { keyword: '样品流转样例' })).toHaveLength(3)
    expect(filterRows(rows, { '样品编号': 'SAMPLE' })).toHaveLength(3)
    expect(filterRows(rows, { keyword: '不存在的编号XYZ' })).toHaveLength(0)
  })
})
