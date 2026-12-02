# ShiftPay · 排班考勤工资一体化管理系统

> 面向线下门店（电竞馆 / 网咖 / 餐饮 / 零售等排班制场景）的运营后台。
> 排班 → 考勤 → 工资全链路自动推导，支持手动覆盖与 Excel 导入导出。

从一家连锁电竞馆的真实运营需求出发，经过十余轮业务迭代打磨：老板不懂技术，
但要求"看得清、改得快、算得准、能导表"——这套系统就是围绕这三个字长出来的。

技术复盘：[《我用 Next.js 16 给电竞馆做了套排班工资系统：从 localStorage 到 MySQL，踩了 7 个坑》](https://juejin.cn/post/7714351960786812979)

![tech](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![tech](https://img.shields.io/badge/React-19-087ea4?logo=react)
![tech](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript)
![tech](https://img.shields.io/badge/TailwindCSS-4-06b6d4?logo=tailwindcss)
![tech](https://img.shields.io/badge/MySQL-8-4479a1?logo=mysql)
![license](https://img.shields.io/badge/license-MIT-green)

> 截图位于 `docs/images/`（使用演示数据，不含任何真实员工信息）。

## 功能特性

| 模块 | 能力 |
|---|---|
| 数据看板 | 当月出勤概览、工资构成柱状图、岗位分布、待办预警 |
| 员工管理 | 入职 / 离职日期、试岗与带教、岗位与个人工资标准、管理岗等级 |
| 排班管理 | 半月固定档倒班引擎、自动排班 / 自动补空、空班预警、手动锁定、跨月切换 |
| 考勤管理 | 按排班自动推导考勤符号、加班 / 扣款 / 出勤天数手动修正 |
| 工资管理 | 8 类工资项自动计算、草稿 / 确认两种快照、Excel 导出、逐人手填项 |
| 系统设置 | 班次时间、提成规则、法定节假日、云端数据状态 |

## 核心设计

**1. 半月固定档排班引擎** —— 轮班岗每月分两段（1–15 / 16–月末），员工整段固定一个班次，
避免"早一天晚一天"的跳变；满编槽位 + 机动备班 + 晚转白过渡休，缺员宁留空班也不串岗。

**2. 多口径工资引擎** —— 基本 / 绩效 / 考勤工资 / 节假日三倍 / 试岗 / 通宵补贴 / 提成 / 加班，
8 条规则并行且互不污染；月中入职离职统一按计薪出勤折算。

**3. 就业期三段式归一化** —— 入职前强制"未入"、离职后强制"离职"，在职区间内不动任何手动排班。
展示层（纯内存）与落库层（只填空白）分离，保证历史数据永不被自动逻辑覆盖。

**4. 全链路推导 + 手动覆盖** —— 排班推导考勤、考勤推导工资；每一层都允许人工修正，
修正项单独落库并标记来源，便于回溯。

**5. 审计留痕** —— 所有写操作进入 `audit_log`，工资快照支持 `draft` / `confirmed`。

## 技术栈

| 层 | 选型 |
|---|---|
| 框架 | Next.js 16（App Router，`force-dynamic` API Routes） |
| UI | React 19 + Tailwind CSS 4 + shadcn/ui（Radix UI） |
| 语言 | TypeScript 5（strict） |
| 数据库 | MySQL 8（mysql2/promise 连接池，`dateStrings: true`） |
| 表格 | SheetJS（Excel 导入导出） |
| 图表 | Recharts |

## 架构

```mermaid
flowchart LR
  A[App Router 页面] --> B[API Routes]
  B --> C[repo 数据访问层]
  C --> D[(MySQL)]
  A --> E[领域引擎<br/>排班 / 考勤 / 工资]
  E --> A
```

- 页面只通过 `fetch` 调用 API，不直连数据库；
- 引擎是纯函数，输入月份数据 + 员工 + 设置，输出推导结果；
- `src/lib/server/db.ts` 凭据仅从 `process.env.RDS_*` 读取。

## 快速开始

### 1. 准备数据库

```bash
mysql -u root -p < docs/schema.sql
```

脚本会创建库 `shiftpay`、9 张表，并预置 2026 年法定节假日（可删）。

### 2. 配置环境变量

```bash
cp .env.example .env.local
```

```ini
RDS_HOST=127.0.0.1
RDS_PORT=3306
RDS_DB=shiftpay
RDS_USER=root
RDS_PWD=your-password
DEPLOY_RUN_PORT=5000
```

### 3. 启动

```bash
pnpm install
pnpm dev
```

打开 http://localhost:5000，进入「系统设置」配置班次与工资标准，再到「员工管理」录入花名册即可开始排班。

> 也可以先手动插入几条员工数据：`INSERT INTO employees (name, position, hire_date) VALUES ('测试员工','服务员','2026-01-01');`

## 数据模型

| 表 | 说明 |
|---|---|
| `employees` | 员工档案（在职区间、岗位、个人工资标准） |
| `schedules` | 月度排班（`emp_id + ym + day` 唯一） |
| `attendance` | 考勤手动覆盖 / 补充（仅存人工修改，推导实时进行） |
| `payroll` | 工资手填项 + 整月快照（`draft` / `confirmed`） |
| `shift_defs` | 班次时间定义 |
| `commission_rules` | 充值提成规则 |
| `holiday_defs` | 法定节假日（全局、跨年份） |
| `settings_kv` | 全局参数 KV |
| `audit_log` | 操作审计 |

完整 DDL 见 [`docs/schema.sql`](docs/schema.sql)。

## 工资规则

计薪出勤 `attendDays = 出勤班次天数 + 特调天数`（**不含试岗**）；当月可用工作日基数 `D = 当月天数 − 每月调休天数`（默认 4）。

| 工资项 | 公式 |
|---|---|
| 基本工资 | 整月在职发全额；月中入职 / 离职按 `attendDays / D` 折算 |
| 绩效工资 | 同上口径 |
| 考勤工资 | `考勤标准 × min(attendDays, D) / D` |
| 节假日工资 | `基本标准 / D × 节假日上班天数 × 2`（×2 用于凑足法定三倍） |
| 试岗费 | `试岗天数 × 50 元/天`（试几天算几天） |
| 通宵补贴 | 服务员：当月晚班数 × 10 元；其他岗位按档案固定值 |
| 充值提成 | 服务员统一 5%；前台阶梯（1.5 万 2% / 2.6 万 3.5% / 3 万 5%，达档按全额计提） |
| 加班费 | `加班小时 × 10 元` |
| 手填项 | 餐食提成、优秀员工奖励、绩效考核增减、管理岗补贴、扣款 |

## API 概览

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/bootstrap` | 初始化：员工 + 设置 + 节假日 + 最近排班月份 |
| GET / POST | `/api/employees` | 花名册 |
| PUT | `/api/employees/[id]` | 更新员工档案 |
| GET | `/api/month?ym=` | 指定月份全量数据 |
| POST / PUT | `/api/schedule` | 整月替换 / 单格更新 |
| PUT / DELETE | `/api/attendance` | 考勤覆盖 / 清除 |
| GET / PUT / POST | `/api/payroll` | 发放状态 / 单人条目 / 整月快照 |
| GET / PUT | `/api/settings` | 全局参数、班次、提成规则 |
| GET / POST | `/api/holidays` | 节假日读取 / 按年覆写 |
| GET | `/api/status` | 数据规模诊断 |

## 目录结构

```
src/
├── app/                  # 页面 + API Routes
├── components/           # 业务组件（ui/ 为 shadcn 基础组件）
├── hooks/
└── lib/
    ├── types.ts          # 领域类型
    ├── constants.ts      # 默认设置与常量
    ├── date.ts           # 月份 / 在职区间工具
    ├── store.tsx         # 全局状态
    ├── schedule-engine.ts
    ├── attendance-engine.ts
    ├── payroll-engine.ts
    ├── excel.ts
    └── server/           # db / repo / audit
```

更详细的开发约定见 [`AGENTS.md`](AGENTS.md)，设计语言见 [`DESIGN.md`](DESIGN.md)。

## 部署

```bash
pnpm build
DEPLOY_RUN_PORT=5000 pnpm start
```

生产环境需提供 `RDS_HOST / RDS_PORT / RDS_DB / RDS_USER / RDS_PWD`。
建议前置 Nginx 或平台网关做 HTTPS 与鉴权。

## 二次开发提示

- 岗位、班次、提成、工资标准均已配置化，替换 `src/lib/constants.ts` 中的默认值即可适配其他业态；
- 若你的门店排班规则不同，只需替换 `schedule-engine.ts`，考勤与工资链路无需改动；
- 工资口径调整时，请同步检查：引擎、快照落库字段、工资表列、Excel 导出列、工资弹窗展示五处。

## 免责声明

本系统源于特定门店的真实业务需求，业务规则（岗位设置、排班模式、工资口径）带有明显行业特征，
**仅供学习与二次开发参考**。直接用于其他场景前，请先核对当地劳动法规与门店制度。

## License

[MIT](LICENSE)
