import type {
  CellCode,
  CrossCoverCode,
  FixedCode,
  Position,
  Settings,
  ShiftCode,
  SpecialStatus,
} from "./types";

/** 岗位顺序（展示/工资表排序） */
export const POSITIONS: Position[] = [
  "店长",
  "前台",
  "服务员",
  "保洁",
  "厨师",
];

export const POSITION_LABEL: Record<Position, string> = {
  店长: "店长",
  前台: "前台",
  服务员: "服务员",
  保洁: "保洁",
  厨师: "厨师",
};

/**
 * 轮班分组（排班引擎用）：前台/服务员参与早中晚轮班；
 * 其余固定岗返回 null。
 */
export function rotatingGroupOf(
  position: Position
): "前台" | "服务员" | null {
  if (position === "前台") return "前台";
  if (position === "服务员") return "服务员";
  return null;
}

export const SHIFT_CODES: ShiftCode[] = ["早", "中", "晚"];
export const FIXED_CODES: FixedCode[] = ["上班"];
export const SPECIAL_STATUSES: SpecialStatus[] = [
  "调休",
  "请假",
  "试岗",
  "特调",
  "未入",
  "离职",
];
/** 跨岗顶班代码（在定义 CROSS_COVER_CODES 前先准备，供 ALL_CELL_CODES 使用） */
export const ALL_CELL_CODES: CellCode[] = [
  ...SHIFT_CODES,
  ...FIXED_CODES,
  ...SPECIAL_STATUSES,
  "前台早",
];

/** 中文班次代码 -> 英文标识（用于 class） */
export const SHIFT_CODE_KEY: Record<ShiftCode, string> = {
  早: "A",
  中: "B",
  晚: "C",
};

export const SPECIAL_CODE_KEY: Record<SpecialStatus, string> = {
  调休: "OFF",
  请假: "LEAVE",
  试岗: "TRIAL",
  特调: "SPECIAL_OFF",
  未入: "NOT_JOINED",
  离职: "LEFT",
};

/** 跨岗顶班代码 */
export const CROSS_COVER_CODES: CrossCoverCode[] = ["前台早"];

/** 跨岗顶班代码 -> 英文标识（用于 class） */
export const CROSS_COVER_KEY: Record<CrossCoverCode, string> = {
  前台早: "FRONT_A",
};

/** 代码对应文字颜色（暗场彩色编码） */
export const CODE_COLOR: Record<CellCode, string> = {
  早: "#F59E0B", // 琥珀
  中: "#38BDF8", // 青蓝
  晚: "#A78BFA", // 紫罗兰
  上班: "#34D399", // 翠绿（固定岗正常上班）
  调休: "#F43F5E", // 醒目正红（与晚班明显区分，快速发现排班问题）
  请假: "#FB7185", // 橙红警示
  试岗: "#E91E63", // 玫粉
  特调: "#2DD4BF", // 青绿（特批调休，区别于普通调休）
  未入: "#6B7280", // 中性灰（入职前）
  离职: "#5C5C66", // 更深灰（离职后）
  前台早: "#FF4081", // 亮玫粉（跨岗顶前台早）
};

/** 考勤符号颜色（休假/请假/试岗统一红色系，醒目易识别） */
export const ATTENDANCE_COLOR: Record<string, string> = {
  "√": "#34D399", // 翠绿（出勤）
  "×": "#F43F5E", // 正红（休假）
  "△": "#FB7185", // 橙红（请假）
  "★": "#E91E63", // 玫粉（试岗）
  特: "#2DD4BF", // 青绿（特调）
  "—": "#6B7280", // 中性灰（未入/离职）
};

/** 环形图配色（岗位） */
export const PIE_COLORS = [
  "#E91E63",
  "#F59E0B",
  "#38BDF8",
  "#2DD4BF",
  "#A78BFA",
];

/**
 * 前台充值提成（个人充值金额）——兜底默认值。
 * 实际规则以数据库 commission_rules 表为准，经 GET /api/bootstrap 下发到 settings.commission。
 * 分段口径：达到档位后按「全额充值 × 该档比例」计提。
 *   <1.5 万           0%
 *   1.5 万 ~ 2.6 万   全额 2%
 *   2.6 万 ~ 3 万     全额 3.5%
 *   ≥3 万             全额 5%
 */
export const DEFAULT_COMMISSION: Settings["commission"] = {
  frontTiers: [
    { threshold: 0, rate: 0, note: "充值<1.5万无提成" },
    { threshold: 15000, rate: 0.02, note: "达到按该档比例计全额充值" },
    { threshold: 26000, rate: 0.035 },
    { threshold: 30000, rate: 0.05 },
  ],
  waiterRate: 0.05,
};

/** @deprecated 服务员提成率以 settings.commission.waiterRate（库表）为准 */
export const WAITER_COMMISSION_RATE = 0.05;

export const STORAGE_KEYS = {
  employees: "yg_employees",
  settings: "yg_settings",
  monthPrefix: "yg_month:",
  seeded: "yg_seeded_v3",
} as const;

/**
 * 默认设置（示例兜底值）。
 * 真实配置通过「系统设置」页维护并落库（settings_kv / shift_defs / commission_rules）；
 * 员工个人工资以 employees 表字段为准，此处不会覆盖个人档案。
 */
export const DEFAULT_SETTINGS: Settings = {
  positions: {
    店长: {
      kind: "fixed",
      fixedShift: "上班",
      takeRest: true, // 店长每月休 4 天（调休避周末/节假日）
      fixedTime: { start: "10:00", end: "18:00" },
    },
    前台: {
      kind: "rotating",
      shifts: ["早", "中", "晚"], // 前台恢复晚班，3 人覆盖早/中/晚
      shiftTimes: {
        早: { start: "10:00", end: "20:00" },
        中: { start: "12:00", end: "22:00" },
        晚: { start: "16:00", end: "02:00", crossDay: true },
      },
    },
    服务员: {
      kind: "rotating",
      shifts: ["早", "中", "晚"],
      shiftTimes: {
        早: { start: "10:00", end: "20:00" },
        中: { start: "12:00", end: "22:00" },
        晚: { start: "22:00", end: "08:00", crossDay: true },
      },
    },
    保洁: {
      kind: "fixed",
      fixedShift: "上班",
      takeRest: false, // 两人同时，不休息
      fixedTime: { start: "08:00", end: "18:00" },
    },
    厨师: {
      kind: "fixed",
      fixedShift: "上班",
      takeRest: false,
      fixedTime: { start: "10:30", end: "22:00" }, // 中餐+晚餐到22:00
    },
  },
  restDaysPerMonth: 4,
  rotationDays: 15,
  invertHalfMonth: true,
  trialDays: 4,
  trialDailyWage: 50,
  mentorDays: 7,
  overtimeRate: 10,
  nightAllowancePerNight: 10, // 服务员每个晚班（通宵班）补贴 10 元
  frontCoverNames: [], // 跨岗顶班名单（历史兼容字段，当前版本不使用）
  managerAllowance: {
    可担任: 500,
    培养中: 300,
  },
  maxConsecutiveNight: 20, // 连续晚班建议不超过 20 天
  // 示例默认工资标准（仅作演示兜底，非真实门店标准；请在「系统设置」中配置）
  salary: {
    base: {
      店长: 3000,
      前台: 2500,
      服务员: 2500,
      保洁: 2500,
      厨师: 4000,
    },
    fullAttendance: {
      店长: 500,
      前台: 300,
      服务员: 300,
      保洁: 300,
      厨师: 0,
    },
    performance: {
      店长: 1500,
      前台: 800,
      服务员: 800,
      保洁: 600,
      厨师: 0,
    },
  },
  commission: DEFAULT_COMMISSION,
};
