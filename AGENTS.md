# AGENTS.md — 项目上下文与开发规范

> 本文件同时服务于人类协作者与 AI Agent。项目是面向线下门店（电竞馆 / 网咖 / 餐饮等排班制场景）的
> **排班 · 考勤 · 工资一体化管理系统**，数据层为 MySQL（经 Next.js API Routes 读写）。

## 一、技术栈

- **Framework**: Next.js 16 (App Router)
- **Core**: React 19
- **Language**: TypeScript 5（strict 心智）
- **UI 组件**: shadcn/ui（基于 Radix UI）
- **Styling**: Tailwind CSS 4
- **Database**: MySQL（mysql2/promise 连接池）
- **Excel**: SheetJS（xlsx）

## 二、目录结构

```
├── scripts/                 # 构建 / 启动脚本（dev / build / start / prepare）
├── src/
│   ├── app/                 # 页面路由与布局（App Router）
│   │   ├── api/             # REST API 路由（force-dynamic）
│   │   ├── employees/       # 员工管理
│   │   ├── schedule/        # 月排班表
│   │   ├── attendance/      # 考勤
│   │   ├── payroll/         # 工资表
│   │   └── settings/        # 系统设置
│   ├── components/          # 业务组件（ui/ 为 shadcn 基础组件）
│   ├── hooks/               # 自定义 Hook
│   ├── lib/
│   │   ├── types.ts         # 领域类型
│   │   ├── constants.ts     # 默认设置 / 常量
│   │   ├── date.ts          # 月份与在职区间工具
│   │   ├── store.tsx        # 全局状态（StoreProvider）
│   │   ├── schedule-engine.ts   # 排班引擎
│   │   ├── attendance-engine.ts # 考勤推导
│   │   ├── payroll-engine.ts    # 工资计算
│   │   ├── excel.ts         # Excel 导入导出
│   │   ├── holidays.ts      # 法定节假日内置数据
│   │   └── server/
│   │       ├── db.ts        # MySQL 连接池
│   │       ├── repo.ts      # 数据访问层（DB ↔ 领域模型映射）
│   │       └── audit.ts     # 写操作审计留痕
│   └── server.ts            # 自定义服务端入口
├── next.config.ts
├── package.json
└── tsconfig.json
```

## 三、包管理规范

**仅使用 pnpm**，严禁 npm / yarn。

```bash
pnpm add <pkg>        # 安装依赖
pnpm add -D <pkg>     # 安装开发依赖
pnpm install          # 安装全部
pnpm remove <pkg>     # 移除
```

## 四、开发规范

### 编码规范
- 按 TypeScript `strict` 写代码；优先复用已声明的变量 / 函数 / 类型 / 导入，禁止引用未声明标识符。
- 禁止隐式 `any` 与 `as any`；函数参数、返回值、解构项、事件对象、`catch` 错误需有明确类型或先收窄。
- 代码标点全部半角；字符串内的中文文本除外。

### next.config 规范
- 路径一律动态拼接（`path.resolve(__dirname, ...)` / `process.cwd()`），禁止硬编码绝对路径。

### Hydration 问题防范
1. 严禁在 JSX 渲染逻辑中直接使用 `typeof window`、`Date.now()`、`Math.random()` 等动态数据。需要时用 `'use client'` + `useEffect` + `useState`，确保动态内容仅在客户端挂载后渲染；同时禁止非法 HTML 嵌套（如 `<p>` 内嵌 `<div>`）。
2. **禁止 `<head>` 标签**，统一使用 `metadata`。三方 CSS / 字体在 `globals.css` 顶部 `@import` 或 `next/font`；`preload` / `preconnect` 通过 `ReactDOM` 方法；JSON-LD 用 Next.js 官方方案。

## 五、UI 与主题

- 统一使用 `src/components/ui/` 下的 shadcn/ui 组件。
- 深色控制台主题，设计语言见 `DESIGN.md`（石墨黑底 + 玫粉霓虹主色 + 数据表格为主角）。
- 金额 / 天数一律 `font-mono` 等宽右对齐，避免表格列错位。

## 六、服务端分层

| 文件 | 职责 |
|---|---|
| `src/lib/server/db.ts` | mysql2 连接池（`dateStrings: true`）。**凭据只从 `process.env.RDS_*` 读取，严禁出现在前端或仓库中** |
| `src/lib/server/repo.ts` | 数据访问层。负责 DB 字段与领域模型的映射 |
| `src/lib/server/audit.ts` | 所有写操作落 `audit_log`，便于回溯 |

### 字段映射约定（DB ↔ 领域模型）

| DB 值 | 领域模型 |
|---|---|
| `固` | `上班` |
| `试中` | `试岗` |
| `emp_id`（数字） | `Employee.id`（字符串） |
| `manage_level`: `none` / `qualified` / `training` | `无` / `可担任` / `培养中` |

## 七、API 路由

所有路由均为 `force-dynamic`。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/bootstrap` | 员工 + 设置 + 节假日 + 最近排班月份（store 初始化） |
| GET / POST | `/api/employees` | 花名册列表 / 新增 |
| PUT | `/api/employees/[id]` | 更新员工档案（入职 / 离职日期等） |
| GET | `/api/month?ym=` | 指定月份：排班 + 考勤覆盖 + 工资手填 + 保存时间 |
| POST | `/api/schedule` | 整月替换排班 |
| PUT | `/api/schedule` | 单格 upsert |
| PUT | `/api/attendance` | 加班 / 扣款 / 考勤覆盖 |
| DELETE | `/api/attendance?ym=` | 清除某月覆盖 |
| GET | `/api/payroll?ym=` | 发放状态 |
| PUT | `/api/payroll` | 单人工资条目 upsert |
| POST | `/api/payroll` | 整月工资快照保存（`draft` / `confirmed`） |
| GET / PUT | `/api/settings` | 全局参数（settings_kv）、班次时间（shift_defs）、提成规则（commission_rules） |
| GET / POST | `/api/holidays` | 法定节假日全表读取 / 按年覆写 |
| GET | `/api/status` | 各表规模（设置页云端状态卡片） |

## 八、领域模型

### 岗位与班次
- 岗位：`店长` / `前台` / `服务员` / `保洁` / `厨师`
- 班次代码：`早` / `中` / `晚`（轮班岗）、`上班`（固定岗）
- 特殊状态：`调休` / `请假` / `试岗` / `特调` / `未入` / `离职`
- `Schedule = Record<员工id, Record<日, CellCode>>`

### 员工档案关键字段
`hireDate` / `leaveDate`（在职区间唯一口径）、`active`（由有无离职日期派生）、
`baseSalary` / `attendanceBonus` / `perfBonus` / `nightSubsidy` / `manageSubsidy`（个人工资标准，**以个人档案为准，设置页的岗位标准只做兜底、不覆盖个人档案**）。

## 九、排班引擎（`schedule-engine.ts`）

- **固定岗**（店长 / 保洁 / 厨师）：整月排 `上班`；店长按 `restDaysPerMonth` 生成调休，保洁 / 厨师 `takeRest=false`。
- **轮班岗**（前台 / 服务员）：采用 **半月固定档** —— 每月分两段（1–15、16–月末），员工整段固定一个班次，避免逐日跳变。
  - 满编槽位：前台 `早/中/晚` 各 1；服务员 `早/中/机动/晚/晚`（晚班固定 2 人）。
  - **备班（机动槽）**：固定岗满编时，第 5 人默认中班；仅当固定角色当天缺人（调休 / 新人带教）时顶替缺口，优先顺序 晚 > 早 > 中。新员工优先进入机动槽，老员工固定岗整段不动。
  - **晚转白过渡休**：第一段晚班、第二段转早 / 中的人，在半月切换窗口（14–18 号）安排一天调休，错峰并避开周末 / 节假日。
- **自动补空**：只填空白格，**绝不覆盖已有手动排班**。
- 生成后调用 `normalizeEmploymentPeriods`，把非在职时段（入职前 / 离职后）标为 `未入` / `离职`，同样只填空白格。

## 十、考勤引擎（`attendance-engine.ts`）

排班码 → 考勤符号推导：

| 排班码 | 考勤符号 | 是否计出勤 |
|---|---|---|
| 早 / 中 / 晚 / 上班 | √ | 是 |
| 试岗 | ★ | 单独统计（不计薪出勤，见工资引擎） |
| 特调 | 特 | 是 |
| 调休 | × | 否 |
| 请假 | △ | 否 |
| 未入 / 离职 | — | 否（跳过统计） |

统计返回 `present / rest / leave / trial / specialOff / workDays`。

## 十一、工资引擎（`payroll-engine.ts`）

**计薪出勤** `attendDays = present + specialOff`（**不含试岗**）。当月可用工作日基数 `D = 当月天数 − restDaysPerMonth`。

| 工资项 | 公式 |
|---|---|
| 基本工资 | 整月在职发全额；月中入职 / 离职按 `attendDays / D` 折算 |
| 绩效工资 | 同上口径 |
| 考勤工资 | `attendanceBonus × min(attendDays, D) / D`（`attendanceBonus=0` 恒 0） |
| 节假日工资 | `baseFull / D × holidayDays × 2`（×2 用于凑足法定三倍，因基本工资已随出勤发过 1 倍） |
| 试岗费 | `试岗天数 × trialDailyWage`（默认 50 元 / 天，试几天算几天） |
| 通宵补贴 | 服务员：当月 `晚` 班数 × `nightAllowancePerNight`（默认 10 元）；其他岗位按档案固定值 |
| 充值提成 | 服务员统一 5% 无门槛；前台阶梯（<1.5 万 0% / ≥1.5 万 2% / ≥2.6 万 3.5% / ≥3 万 5%，达档后按全额计提） |
| 加班费 | `overtimeHours × overtimeRate`（默认 10 元 / 小时） |
| 手动项 | 餐食提成、优秀员工奖励、绩效考核增减（可正可负）、管理岗补贴 |

- **满勤判定**：整月在职且 `attendDays ≥ D`。
- 节假日天数 `holidayDays`：排班日期命中节假日表且考勤为 `√` 的天数（不含试岗 / 调休 / 请假 / 特调 / 未入 / 离职）。
- 工资取整到元：折算 / 提成用 `roundYuan`，展示用 `fmtMoney`。

## 十二、就业期三段式归一化

| 层 | 函数 | 行为 |
|---|---|---|
| 展示层（纯内存，不落库） | `normalizeForView(data, employees, ym)` | 入职日前强制 `未入`、离职日后强制 `离职`（覆盖库中任何数据）；在职区间内**不动任何已有格**，保护手动排班 |
| 落库层（自动排班 / 补空） | `normalizeEmploymentPeriods` | 只填空白格，不覆盖已有数据 |

员工档案修改 `hireDate / leaveDate` 后，前端丢弃月份缓存并从服务端重拉全部已加载月份。

## 十三、数据流

```
排班（自动 / 手动） → 考勤（按排班推导 + 手动覆盖） → 工资（引擎自动计算 + 手动项）
```

月份通过 `month-switcher` 切换；`store.monthsMap` 缓存已访问月份，供跨月连贯读取。
工资快照 `POST /api/payroll` 支持 `draft`（可重算）与 `confirmed`，全部写操作进 `audit_log`。

## 十四、已知技术约束

- 轮班岗人数与槽位不匹配时会出现空班：例如前台 3 人 + 月休 4 天，调休当天必然空 1 班（数学必然），由空班预警提示，非缺陷。
- 前台晚班与服务员晚班时段不同；**只有服务员的晚班计通宵补贴**。
- 员工当月在职自然日为 0 时，排班 / 考勤 / 工资页均不展示该员工（员工档案页仍保留全部记录）。
- localStorage 仅缓存当前月 UI 状态（`yg_ui_current_month`），不再是数据源。

## 十五、环境变量（仅服务端读取）

| 变量 | 说明 |
|---|---|
| `RDS_HOST` | MySQL 主机 |
| `RDS_PORT` | MySQL 端口 |
| `RDS_DB` | 数据库名 |
| `RDS_USER` | 用户名 |
| `RDS_PWD` | 密码 |
| `DEPLOY_RUN_PORT` | 服务监听端口（由平台注入，默认 5000） |

## 十六、开发注意

- 所有读取浏览器存储 / 依赖 `new Date()` 的内容必须在 `useEffect` 之后渲染（store 初始 `hydrated=false`）。
- 修改工资口径时，同步检查：引擎、快照落库字段、工资表列、Excel 导出列、工资弹窗展示五处。
- `payroll.remark` 是 JSON 文本，快照整行覆盖时务必把手工字段（加班时长 / 餐食提成等）透传回去，否则会被抹掉。
