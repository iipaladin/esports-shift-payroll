-- ============================================================
-- ShiftPay · 排班考勤工资管理系统 — 建表脚本
-- MySQL 8.0+ / utf8mb4
-- 用法：mysql -u<user> -p < docs/schema.sql
-- ============================================================

CREATE DATABASE IF NOT EXISTS shiftpay
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_general_ci;

USE shiftpay;

-- ------------------------------------------------------------
-- 员工档案
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS employees (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name             VARCHAR(32)  NOT NULL COMMENT '姓名',
  position         VARCHAR(16)  NOT NULL COMMENT '岗位：店长/前台/服务员/保洁/厨师',
  role_type        VARCHAR(16)  NULL     COMMENT '角色类型（扩展用）',
  manage_level     VARCHAR(16)  NOT NULL DEFAULT 'none' COMMENT '管理岗等级：none/qualified/training',
  manage_shift     VARCHAR(16)  NULL     COMMENT '管理岗班次（扩展用）',
  manage_subsidy   DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '管理岗补贴',
  base_salary      DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '基本工资标准',
  attendance_bonus DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '考勤工资标准',
  perf_bonus       DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '绩效工资标准',
  night_subsidy    DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '通宵补贴固定值',
  status           VARCHAR(16)  NOT NULL DEFAULT 'active' COMMENT 'active/left',
  hire_date        DATE         NULL     COMMENT '入职日期',
  leave_date       DATE         NULL     COMMENT '离职日期（NULL=在职）',
  created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='员工档案';

-- ------------------------------------------------------------
-- 排班（一人一天一条）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS schedules (
  emp_id     INT UNSIGNED NOT NULL,
  ym         CHAR(7)      NOT NULL COMMENT '月份 YYYY-MM',
  day        TINYINT UNSIGNED NOT NULL COMMENT '日 1-31',
  shift_code VARCHAR(8)   NOT NULL COMMENT '班次代码：早/中/晚/固/调休/请假/试中/特调/未入/离职',
  is_manage  TINYINT      NOT NULL DEFAULT 0,
  source     VARCHAR(16)  NOT NULL DEFAULT 'manual' COMMENT 'auto/manual/import',
  updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (emp_id, ym, day),
  KEY idx_ym (ym)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='月度排班';

-- ------------------------------------------------------------
-- 考勤（仅存手动覆盖 / 补充，推导结果实时计算）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS attendance (
  emp_id         INT UNSIGNED NOT NULL,
  ym             CHAR(7)      NOT NULL COMMENT '月份 YYYY-MM',
  attend_days    SMALLINT     NULL     COMMENT '出勤天数手动覆盖',
  late_deduction DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '扣费',
  overtime_hours DECIMAL(6,2)  NOT NULL DEFAULT 0 COMMENT '加班小时',
  trial_days     SMALLINT     NULL     COMMENT '试岗天数手动覆盖',
  remark         TEXT         NULL     COMMENT 'JSON：来源标记与补充信息',
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (emp_id, ym)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='考勤覆盖与补充';

-- ------------------------------------------------------------
-- 工资（手填项 + 整月快照）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payroll (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  emp_id         INT UNSIGNED NOT NULL,
  ym             CHAR(7)      NOT NULL COMMENT '月份 YYYY-MM',
  base_pay       DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '基本工资（快照）',
  full_att_bonus DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '考勤工资（快照）',
  perf_pay       DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '绩效工资（快照）',
  trial_pay      DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '试岗费（快照）',
  recharge_amount DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '充值金额（手填）',
  commission     DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '提成（快照）',
  overtime_pay   DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '加班费（快照）',
  night_subsidy  DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '通宵补贴（快照存档）',
  holiday_pay    DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '节假日工资（快照）',
  manage_subsidy DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '管理岗补贴（手填）',
  deduction      DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '扣款（手填）',
  gross_pay      DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '实发合计（快照）',
  remark         TEXT         NULL     COMMENT 'JSON：手填项与推导结果明细',
  pay_status     VARCHAR(16)  NOT NULL DEFAULT 'draft' COMMENT 'draft/confirmed',
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_emp_ym (emp_id, ym),
  KEY idx_ym (ym)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='工资条目与快照';

-- ------------------------------------------------------------
-- 班次时间定义
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS shift_defs (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  position   VARCHAR(16) NOT NULL,
  shift_code VARCHAR(8)  NOT NULL,
  time_range VARCHAR(32) NOT NULL COMMENT '如 10:00-20:00',
  PRIMARY KEY (id),
  UNIQUE KEY uk_pos_code (position, shift_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='班次时间';

-- ------------------------------------------------------------
-- 提成规则
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS commission_rules (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  role      VARCHAR(16)  NOT NULL COMMENT '岗位（前台/服务员）',
  threshold DECIMAL(10,2) NOT NULL DEFAULT 0 COMMENT '档位阈值',
  rate      DECIMAL(6,4) NOT NULL DEFAULT 0 COMMENT '比例（0.02 = 2%）',
  note      VARCHAR(64)  NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_role_threshold (role, threshold)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='充值提成规则';

-- ------------------------------------------------------------
-- 法定节假日（全局、跨年份）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS holiday_defs (
  year SMALLINT    NOT NULL,
  day  DATE        NOT NULL,
  name VARCHAR(32) NOT NULL,
  PRIMARY KEY (year, day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='法定节假日';

-- ------------------------------------------------------------
-- 全局参数 KV（首次使用也会自动创建）
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS settings_kv (
  k VARCHAR(64) NOT NULL,
  v JSON        NULL,
  PRIMARY KEY (k)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='全局参数';

-- ------------------------------------------------------------
-- 操作审计
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor        VARCHAR(32) NOT NULL COMMENT '操作人',
  action       VARCHAR(64) NOT NULL COMMENT '动作',
  target_table VARCHAR(64) NOT NULL,
  target_id    VARCHAR(64) NOT NULL,
  detail       JSON        NULL,
  created_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='操作审计日志';

-- ============================================================
-- 可选：2026 年法定节假日示例数据（国务院安排）
-- 如不需要可整段删除，后续在「系统设置 → 节假日配置」中维护
-- ============================================================
INSERT IGNORE INTO holiday_defs (year, day, name) VALUES
  (2026, '2026-01-01', '元旦'),
  (2026, '2026-02-16', '春节'),
  (2026, '2026-02-17', '春节'),
  (2026, '2026-02-18', '春节'),
  (2026, '2026-02-19', '春节'),
  (2026, '2026-04-05', '清明'),
  (2026, '2026-05-01', '劳动节'),
  (2026, '2026-05-02', '劳动节'),
  (2026, '2026-06-19', '端午'),
  (2026, '2026-09-25', '中秋'),
  (2026, '2026-10-01', '国庆'),
  (2026, '2026-10-02', '国庆'),
  (2026, '2026-10-03', '国庆');
