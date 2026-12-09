# 环境监测记录

登记流域监测点位与水质分析数据，管理样品流转与超标报警，生成监测月报。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

### 迁移部署：`/`、`/monitoring/`、`/training/` 三前缀同站点

同一份构建产物（`frontend/dist`）由前缀感知的静态服务器挂载到三个前缀，
前端运行时按 `location.pathname` 推导部署形态，不需要按前缀分别构建：

| 前缀 | 形态 | 数据边界 | 导航/base |
| --- | --- | --- | --- |
| `/` | 根旧地址（迁移前入口，旧书签/旧登记号兼容） | 与生产共用正式台账 `enviro-monitor-desk:entries`，只保留历史查询；样品流转新受理在迁移边界处被拦截并给出交接提示 | router base `/` |
| `/monitoring/` | 样品流转工作台生产新前缀（唯一受理入口） | 读写正式台账 `enviro-monitor-desk:entries`，与根旧地址共享旧台账历史数据 | router base `/monitoring/`，菜单与资源请求均留在该前缀内 |
| `/training/` | 培训环境 | 独立台账 `enviro-monitor-desk:training:entries`，不读取、不写回生产样品与标样核查 | router base `/training/` |

关键实现：

- `src/runtime/deploy.ts`：前缀识别、router base、存储命名空间与迁移政策文案；
- `vite.config.ts`：生产构建使用相对 `base: './'`，HTML 中的 `./assets/*` 始终相对当前前缀解析，
  直接打开 `/monitoring/transfer` 也能加载脚本并命中流转模块路由；
- `src/router/index.ts`：`createWebHistory(deployContext().routerBase)`，
  在 `/monitoring/` 点「标样核查」只会到 `/monitoring/calibration`，不再跳回根 `/calibration`；
- `src/data/local-store.ts`：按前缀选择 localStorage 键，并监听跨标签页 `storage` 事件刷新缓存；
- `src/domain/transfer.ts` 的 `ensureCalibrationTodoForTransfer`：流转受理/提交时按原样品编号
  （如 `BX-162`）幂等生成一条 `标样编号=原编号`、带「核查来源（含接收单位、流转登记号）」的
  标样核查待办；旧台账已有同编号核查时只补来源、不重复登记；
- `src/views/WorkbenchView.vue`：根旧地址对样品流转的登记/动作触发迁移边界提示
  （`data-testid="migration-boundary-notice"`），提供
  `/monitoring/transfer?sample=<原编号>` 交接链接，落地后自动按原编号检索。

迁移边界口径（旧页与新地址冲突时对使用者明确）：**根旧地址停止受理样品流转新交接，
迁移前未办完的交接携带原编号到 `/monitoring/` 生产地址继续；同一样品在生产台账只保留
一次实际受理及一条对应标样核查，重复办理按原编号归并。** 培训环境全程使用独立命名空间。

本地以三前缀方式验收生产产物：

```bash
cd frontend
npm run build
npm run serve:dist        # 默认 http://127.0.0.1:4173 ，PORT=5180 可改端口
#   /                     根旧地址
#   /monitoring/transfer  生产新地址
#   /training/transfer    培训环境
```

`server.mjs` 是零依赖 Node 静态服务器：前缀映射、SPA 深链回退、裸前缀补斜杠、
正确 MIME 与路径穿越防护。评估方也可以使用任意支持 SPA 回退的静态服务器托管 `dist`。

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 监测站点 | `station` | 监测站点 | 站点编号、所属流域、监测类型 |
| 水质记录 | `water` | 水质记录 | 采样点位、溶解氧值、浊度读数 |
| 噪声监测 | `noise` | 噪声监测 | 监测点位、分贝读数、监测时段 |
| 气体分析 | `air` | 气体分析 | 监测点位、二氧化硫、氮氧化物 |
| 土壤检测 | `soil` | 土壤检测 | 采样编号、有机质、重金属 |
| 巡查路径 | `patrol` | 巡查路径 | 起点编号、终点编号、路径长度 |
| 监测设备 | `device` | 监测设备 | 设备编号、校准日期、下次维护 |
| 分析报告 | `lab` | 分析报告 | 样本编号、检测指标、分析方法 |
| 现场照片 | `photo` | 现场照片 | 拍摄对象、拍摄时段、照片序号 |
| 流量测定 | `flow` | 流量测定 | 断面编号、流速读数、过流面积 |
| 浮游生物 | `plankton` | 浮游生物 | 采样编号、优势种群、密度计数 |
| 底泥记录 | `sediment` | 底泥记录 | 断面编号、泥层厚度、有机质值 |
| 超标报警 | `alert` | 超标报警 | 监测项目、超标倍数、通知对象 |
| 样品流转 | `transfer` | 样品流转 | 样品编号、接收单位、送样日期 |
| 标样核查 | `calibration` | 标样核查 | 标样编号、标样浓度、核查结果 |
| 监测月报 | `monthly` | 监测月报 | 统计月份、流域名称、达标率 |
| 班次交班 | `handover` | 班次交班 | 交班人员、接班人员、待办事项 |
| 数据审核 | `audit` | 数据审核 | 审核编号、审核结论、审核日期 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `enviro-monitor-desk:entries` 这一项，或调用 `resetModule(模块)`。
