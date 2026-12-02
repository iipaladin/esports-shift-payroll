// ===== 电竞馆 / 门店 · 排班考勤工资管理系统（领域模型）=====

/** 岗位 */
export type Position = "店长" | "前台" | "服务员" | "保洁" | "厨师";

/** 轮班岗班次代码：早 / 中 / 晚 */
export type ShiftCode = "早" | "中" | "晚";

/** 固定岗上班代码（店长/保洁/厨师，区别于轮班岗早中晚） */
export type FixedCode = "上班";

/**
 * 特殊状态。
 * - 特调 = 特批调休：不计休假额度、不扣考勤工资
 * - 未入 = 当月入职日期之前，不计入考勤与工资
 * - 离职 = 当月离职日期之后，不计入考勤与工资
 */
export type SpecialStatus = "调休" | "请假" | "试岗" | "特调" | "未入" | "离职";

/** 跨岗顶班代码：服务员顶前台早班 */
export type CrossCoverCode = "前台早";

/** 单元格代码 */
export type CellCode =
  | ShiftCode
  | FixedCode
  | SpecialStatus
  | CrossCoverCode;

/** 排班表：员工 id -> 日期(1-based) -> 单元格代码 */
export type Schedule = Record<string, Record<number, CellCode>>;

/** 岗位类别 */
export type PositionKind = "fixed" | "rotating";

/** 管理岗等级（员工档案层面，仅用于工资表补贴默认值） */
export type ManagerLevel = "无" | "可担任" | "培养中";

/** 单个班次定义 */
export interface ShiftDef {
  /** 起 "HH:MM" */
  start: string;
  /** 止 "HH:MM" */
  end: string;
  /** 是否跨次日 */
  crossDay?: boolean;
}

/** 岗位配置 */
export interface PositionConfig {
  kind: PositionKind;
  /** 固定岗标记的班次代码（固定岗统一记“上班”） */
  fixedShift?: FixedCode;
  /** 是否休息（保洁不休息） */
  takeRest?: boolean;
  /** 轮班岗可用班次（顺序） */
  shifts?: ShiftCode[];
  /** 固定岗班次时间 */
  fixedTime?: ShiftDef;
  /** 轮班岗各班次时间，按班次代码索引 */
  shiftTimes?: Partial<Record<ShiftCode, ShiftDef>>;
}

export interface Employee {
  /** 唯一 id */
  id: string;
  /** 姓名 */
  name: string;
  /** 岗位 */
  position: Position;
  /** 入职日期 YYYY-MM-DD，空字符串表示当月 1 号 */
  hireDate: string;
  /** 离职日期 YYYY-MM-DD，空字符串或未设置表示在职 */
  leaveDate?: string;
  /** 手机号 */
  phone: string;
  /** 身份证号 */
  idCard: string;
  /** 银行账号 */
  bankAccount: string;
  /** 开户行 */
  bankName: string;
  /** 是否在职/启用（由离职日期派生，仅兼容字段） */
  active: boolean;
  /** 管理岗等级 */
  managerLevel: ManagerLevel;
  /** 岗位类别（固定岗 / 轮班岗），来自数据库 role_type */
  roleType?: PositionKind;
  /** 个人工资标准（元/月，数据库按人存储） */
  baseSalary: number;
  /** 考勤工资（满勤奖，元/月） */
  attendanceBonus: number;
  /** 绩效奖金（元/月） */
  perfBonus: number;
  /** 通宵补贴（元/月，固定金额，如厨师 200） */
  nightSubsidy: number;
  /** 管理岗补贴（元/月，可担任500/培养中300/无0） */
  manageSubsidy: number;
}

/** 员工考勤的手动补充（按员工 id） */
export interface AttendanceExtra {
  /** 加班时长（小时） */
  overtimeHours: number;
  /** 手动扣费（元，整数金额） */
  deduction: number;
  /** 备注 */
  note: string;
  /** 出勤天数手动覆盖（null=按排班自动推导） */
  attendDaysOverride?: number | null;
  /** 试岗天数手动覆盖（null=按排班自动推导） */
  trialDaysOverride?: number | null;
}

/** 工资可编辑项（按员工 id） */
export interface PayrollEntry {
  /** 本月个人充值金额（元） */
  recharge: number;
  /**
   * 手动输入的提成金额（元）。
   * 前台/服务员可直接填写；填写后优先采用，不再按充值阶梯自动估算。
   */
  commissionManual?: number;
  /** 加班时长（小时，默认取考勤，可覆盖） */
  overtimeHours: number;
  /** 通宵补贴（元，仅服务员按排班晚班数自动计算，页面只读展示） */
  nightAllowance: number;
  /** 管理岗补贴（元，可担任500/培养中300/无0） */
  managerAllowance: number;
  /**
   * 绩效考核费用增减（元）。
   * 正数=额外增加（表现好奖励），负数=扣减（考核不达标），计入实发合计。
   */
  performanceAdjust: number;
  /** 餐食提成（元，手动输入；未设置时引擎回退岗位默认：厨师 200，其他岗位 0） */
  mealBonus?: number;
  /** 优秀员工奖励（元，手动输入，全员可填，固定发放不随在职比例折算） */
  excellenceBonus: number;
  /** 手动扣费（元，默认取考勤） */
  deduction: number;
  /** 备注 */
  note: string;
}

export interface MonthData {
  /** 员工 id -> 日期(1-based) -> 代码 */
  schedule: Record<string, Record<number, CellCode>>;
  /** 员工 id -> 日期 -> 考勤覆盖（√/×/△/★/特/—） */
  attendanceOverride: Record<string, Record<number, AttendanceStatus>>;
  /** 员工 id -> 考勤补充 */
  attendanceExtra: Record<string, AttendanceExtra>;
  /** 员工 id -> 工资编辑项 */
  payroll: Record<string, PayrollEntry>;
  /**
   * @deprecated 管理岗★标记已取消（排班表不再显示）。
   * 保留为可选字段，仅用于读取旧版本本地数据。
   */
  managerMap?: Record<number, Partial<Record<"早班" | "晚班", string>>>;
  /** 最近一次点击「保存」的时间戳（ms），用于显示已保存时间 */
  savedAt?: number;
}

export type AttendanceStatus = "√" | "×" | "△" | "★" | "特" | "—";

export interface Settings {
  positions: Record<Position, PositionConfig>;
  /** 轮班岗每月休息天数 */
  restDaysPerMonth: number;
  /** 倒班周期天数（半个月=15） */
  rotationDays: number;
  /** 每半月倒班一次 */
  invertHalfMonth: boolean;
  /** 新员工试岗天数 */
  trialDays: number;
  /** 试岗日工资（元） */
  trialDailyWage: number;
  /** 试岗后带训天数（排中班） */
  mentorDays: number;
  /** 加班单价（元/小时） */
  overtimeRate: number;
  /** 服务员通宵班补贴（元/晚班，按排班统计晚班数量）；仅服务员有 */
  nightAllowancePerNight: number;
  /** 可跨岗顶前台早班的服务员姓名名单（已废弃，保留为空数组兼容旧数据） */
  frontCoverNames: string[];
  /** 管理岗补贴标准：可担任 / 培养中（元/月） */
  managerAllowance: Record<Exclude<ManagerLevel, "无">, number>;
  /** 连续晚班建议上限（天） */
  maxConsecutiveNight: number;
  /** 工资标准（元，整数金额；按岗位展示默认值，实际以员工个人标准为准） */
  salary: {
    base: Record<Position, number>;
    fullAttendance: Record<Position, number>;
    performance: Record<Position, number>;
  };
  /** 充值提成规则（来自 commission_rules 表） */
  commission: {
    /** 前台阶梯：达到档位按全额比例计提（按 threshold 升序） */
    frontTiers: { threshold: number; rate: number; note?: string }[];
    /** 服务员统一比例（如 0.035） */
    waiterRate: number;
  };
}
