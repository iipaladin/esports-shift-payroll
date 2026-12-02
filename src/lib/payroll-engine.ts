/**
 * 工资引擎：由排班 + 考勤 + 员工档案 + 全局设置计算月度工资。
 *
 * 两个基础口径：
 *  - 计薪出勤 `attendDays = 出勤班次天数 + 特调天数`（**不含试岗**）；
 *  - 当月工作日基数 `D = 当月天数 − restDaysPerMonth`（默认每月调休 4 天）。
 *
 * 八大自动工资项（详见 computePayroll）：
 *  基本 / 绩效 / 考勤工资 / 节假日三倍 / 试岗费 / 通宵补贴 / 充值提成 / 加班费；
 * 手填项：餐食提成、优秀员工奖励、绩效考核增减、管理岗补贴、扣款。
 *
 * 取整策略：折算与提成按元取整（roundYuan），考勤工资按分保留两位（round2）。
 * 所有公式均为纯函数，不读写数据库，便于工资表快照与历史回归核对。
 */
import { daysInMonth, dayKey, getDates, serviceNaturalDays } from "./date";
import {
  buildAttendanceRow,
  deriveAttendance,
  summarizeAttendance,
} from "./attendance-engine";
import type {
  Employee,
  MonthData,
  Position,
  Settings,
} from "./types";

/** 四舍五入到元（工资表以元为单位） */
export function roundYuan(yuan: number): number {
  return Math.round(yuan);
}

/** 四舍五入到分（考勤工资按天比例折算，保留两位小数） */
export function round2(yuan: number): number {
  return Math.round(yuan * 100) / 100;
}

/** 金额格式化（千分位，无小数） */
export function fmtMoney(yuan: number): string {
  return Number.isFinite(yuan) ? Math.round(yuan).toLocaleString("zh-CN") : "0";
}

/**
 * 非满勤折算的固定除数（需求确认稿口径）：
 * 非满勤按 (基本工资/31×出勤天数) + (绩效/31×出勤天数) 折算。
 */
export const PAYROLL_PRORATE_DIVISOR = 31;

type CommissionRules = Settings["commission"];

/**
 * 前台充值提成（个人充值金额 -> 提成元）。
 * 档位全额比例：达到某档即按「全额充值 × 该档比例」计提。
 * 档位来自 commission_rules 表（settings.commission.frontTiers，按 threshold 升序）。
 */
export function frontCommission(recharge: number, rules: CommissionRules): number {
  const r = recharge || 0;
  let rate = 0;
  for (const t of rules.frontTiers) {
    if (r >= t.threshold) rate = t.rate;
  }
  return roundYuan(r * rate);
}

/** 服务员充值提成：无门槛统一比例（commission_rules 表 waiterRate） */
export function waiterCommission(recharge: number, rules: CommissionRules): number {
  return roundYuan((recharge || 0) * rules.waiterRate);
}

export function commissionFor(
  position: Position,
  recharge: number,
  rules: CommissionRules
): number {
  if (position === "前台") return frontCommission(recharge, rules);
  if (position === "服务员") return waiterCommission(recharge, rules);
  return 0;
}

export interface PayrollRowComputed {
  employee: Employee;
  baseSalary: number; // 基本工资（满勤全额；非满勤 基本/31×计薪出勤）
  attendanceWage: number; // 考勤工资 = attendanceBonus × min(计薪出勤, 月天数-4)/(月天数-4)
  performance: number; // 绩效（满勤全额；非满勤 绩效/31×计薪出勤）
  attendanceDays: number; // 计薪出勤天数 = 出勤班次天数 - 试岗班次天数（排班推导或手动覆盖）
  trialDays: number; // 试岗天数（排班「试岗」班次数，实际几天算几天）
  regularDays: number; // 正式出勤天数 √（不含试岗）
  holidayDays: number; // 节假日上班天数（日期落在节假日表且为出勤班次，非试岗/休/未入离职）
  holidayPay: number; // 节假日三倍工资 = baseFull / 计薪出勤 × 节假天数 × 2
  overtimeHours: number;
  overtimePay: number;
  nightCount: number; // 服务员晚班数量（展示用）
  nightAllowance: number; // 通宵补贴：服务员=晚班×10元；其他岗位=员工档案固定金额（如厨师200）
  managerAllowance: number; // 管理岗补贴（员工档案固定金额）
  mealBonus: number; // 餐食提成（手动；厨师默认200）
  excellenceBonus: number; // 优秀员工奖励（手动，固定不折算）
  recharge: number;
  commission: number;
  performanceAdjust: number; // 绩效考核费用增减（正=加，负=减）
  deduction: number;
  isFullAttendance: boolean; // 满勤（出勤≥当月天数-4 且整月在职）
  grossBeforeDeduction: number;
  netPay: number; // 实发合计
  note: string;
  serviceDays: number; // 当月在职自然日数
  paidDays: number; // 计薪出勤天数（= attendanceDays）
}

/**
 * 计算单个员工工资（需求确认稿口径）：
 * 1. 计薪出勤 = 出勤班次天数 − 试岗班次天数（试岗从出勤统计完全剥离）；
 *    计出勤 = 早/中/晚/上班(固)/特调；不计出勤 = 请假/调休/试岗/未入/离职
 *    （请假在考勤页单独显示为请假天数；试岗独立按 50/天计发）。
 *    考勤表可手动修正覆盖（attendanceExtra.attendDaysOverride）。
 * 2. 满勤（计薪出勤 ≥ 当月天数−4 且整月在职）：基本工资+绩效全额，无全勤奖。
 * 3. 非满勤：基本与绩效均按「标准 ÷ 31 × 计薪出勤」折算（折算计薪分母固定取 31，
 *    与"月薪除 31 得日薪"的行业口径一致，30 天 / 2 月也统一，避免跨月口径漂移）。
 * 4. 试岗费 50 元/天（按试岗班次实际天数，试几天算几天）；加班 10 元/小时。
 * 5. 节假日三倍工资 = 基本工资标准 ÷ (当月天数 − 4) × 节假日上班天数 × 2
 *    （分母固定为满勤基准 fullThreshold，与考勤工资的日薪基准统一，不随当月出勤浮动；
 *     ×2 是因为基本工资已随出勤折算发过 1 倍，此处补足至法定 3 倍）。
 * 6. 提成一律自动：前台按档位全额比例；服务员统一 5% 无门槛；其他岗位无提成。无手动提成入口。
 * 7. 通宵补贴：服务员=当月排班晚班数×nightAllowancePerNight(10)；管理岗补贴按员工档案固定金额。
 * 8. 未入/离职日期段不参与；当月在职 0 天全项为 0。
 */
export function computePayroll(
  employee: Employee,
  data: MonthData,
  key: string,
  settings: Settings,
  holidays: ReadonlySet<string>
): PayrollRowComputed {
  const [y, m] = key.split("-").map(Number);
  const monthDays = daysInMonth(y, m);
  const dates = getDates(key);

  const row = buildAttendanceRow(
    data.schedule[employee.id],
    data.attendanceOverride[employee.id],
    dates
  );
  const stats = summarizeAttendance(row);

  const extra = data.attendanceExtra[employee.id];
  const pay = data.payroll[employee.id];

  // 试岗天数：手动覆盖优先，否则按排班「试岗」计数（实际几个班次算几天）
  const trialDays =
    extra?.trialDaysOverride !== null && extra?.trialDaysOverride !== undefined
      ? extra.trialDaysOverride
      : stats.trial;

  // 计薪出勤 = 出勤班次天数 − 试岗班次天数（试岗不参与任何折算；手动覆盖优先）
  const derivedAttendDays = stats.present + stats.specialOff;
  const attendDays =
    extra?.attendDaysOverride !== null && extra?.attendDaysOverride !== undefined
      ? extra.attendDaysOverride
      : derivedAttendDays;

  // 加班时长：工资表默认取考勤
  const overtimeHours =
    pay && pay.overtimeHours > 0 ? pay.overtimeHours : (extra?.overtimeHours ?? 0);
  const overtimePay = roundYuan(overtimeHours * settings.overtimeRate);

  // 晚班数量（仅服务员统计，用于通宵补贴）
  const scheduleRow = data.schedule[employee.id] ?? {};
  const isWaiter = employee.position === "服务员";
  const nightCount = isWaiter
    ? dates.filter((d) => scheduleRow[d] === "晚").length
    : 0;

  // 节假日上班天数：日期落在节假日表内 且 为出勤班次（非试岗/休/未入离职）
  const holidayDays =
    holidays && holidays.size > 0
      ? dates.filter(
          (d) =>
            holidays.has(dayKey(key, d)) &&
            deriveAttendance(scheduleRow[d]) === "√"
        ).length
      : 0;

  // 通宵补贴：仅服务员按排班晚班数 × 每晚标准；其他岗位用档案固定金额（如厨师固定 200/月）；工资表手填优先
  const nightAllowance =
    pay && pay.nightAllowance > 0
      ? pay.nightAllowance
      : isWaiter
        ? roundYuan(nightCount * settings.nightAllowancePerNight)
        : (employee.nightSubsidy ?? 0);
  const managerAllowance =
    pay && pay.managerAllowance > 0 ? pay.managerAllowance : (employee.manageSubsidy ?? 0);

  // 扣款：工资表优先，否则取考勤补充
  const deduction = pay && pay.deduction > 0 ? pay.deduction : (extra?.deduction ?? 0);

  const recharge = pay?.recharge ?? 0;

  // 提成：一律按充值金额自动计算（服务员 5% 无门槛；前台阶梯；其他岗位无）
  const commission = commissionFor(employee.position, recharge, settings.commission);

  // 工资标准：员工个人标准优先，缺省退回岗位默认
  const baseFull = employee.baseSalary || settings.salary.base[employee.position] || 0;
  const perfFull = employee.perfBonus || settings.salary.performance[employee.position] || 0;

  // 在职自然日：以入职/离职日期为准
  const serviceDays = serviceNaturalDays(key, employee.hireDate, employee.leaveDate);
  const isFullMonth = serviceDays === monthDays;

  const zero: PayrollRowComputed = {
    employee,
    baseSalary: 0,
    attendanceWage: 0,
    performance: 0,
    attendanceDays: 0,
    trialDays: 0,
    regularDays: 0,
    overtimeHours: 0,
    overtimePay: 0,
    nightCount: 0,
    nightAllowance: 0,
    managerAllowance: 0,
    mealBonus: 0,
    excellenceBonus: 0,
    recharge: 0,
    commission: 0,
    performanceAdjust: 0,
    deduction: 0,
    holidayDays: 0,
    holidayPay: 0,
    isFullAttendance: false,
    grossBeforeDeduction: 0,
    netPay: 0,
    note: "",
    serviceDays: 0,
    paidDays: 0,
  };
  if (serviceDays <= 0) return zero;

  // 满勤：整月在职且出勤 ≥ 当月天数−4
  const fullThreshold = monthDays - settings.restDaysPerMonth;
  const isFull = isFullMonth && attendDays >= fullThreshold;

  // 考勤工资 = 标准 × min(出勤天数, 当月天数−休假额度) ÷ (当月天数−休假额度)
  // 休假合计(调休+请假+离职后不在岗) ≤ 额度发满；每多休 1 天扣 1 天日考勤工资；满勤封顶不超发
  // attendanceBonus=0 的员工（如厨师）恒为 0
  const attendanceBonus = employee.attendanceBonus ?? 0;
  const attendanceWage =
    attendanceBonus > 0 && fullThreshold > 0
      ? round2((attendanceBonus * Math.min(attendDays, fullThreshold)) / fullThreshold)
      : 0;

  let baseSalary = 0;
  let performance = 0;
  if (isFull) {
    baseSalary = baseFull;
    performance = perfFull;
  } else {
    baseSalary = roundYuan((baseFull / PAYROLL_PRORATE_DIVISOR) * attendDays);
    performance = roundYuan((perfFull / PAYROLL_PRORATE_DIVISOR) * attendDays);
  }

  // 试岗工资（50/天）单独计发（按试岗班次实际天数）
  const trialPay = trialDays * settings.trialDailyWage;

  // 节假日三倍工资 = 基本工资标准 ÷ (当月天数-4) × 节假上班天数 × 2
  // （分母固定为满勤基准 fullThreshold，与考勤工资日薪基准统一，不随当月出勤浮动）
  // （×2 因基本工资已随出勤折算发过 1 倍，此处补足至 3 倍）
  const holidayPay =
    baseFull > 0 && holidayDays > 0
      ? round2((baseFull / fullThreshold) * holidayDays * 2)
      : 0;

  // 手动项
  const performanceAdjust = pay?.performanceAdjust ?? 0;
  const mealBonus = pay?.mealBonus ?? (employee.position === "厨师" ? 200 : 0);
  const excellenceBonus = pay?.excellenceBonus ?? 0;

  const gross =
    baseSalary +
    performance +
    attendanceWage +
    trialPay +
    holidayPay +
    mealBonus +
    excellenceBonus +
    commission +
    overtimePay +
    nightAllowance +
    managerAllowance +
    performanceAdjust;

  const netPay = gross - deduction;

  const noteParts: string[] = [];
  if (!isFullMonth) noteParts.push(`月中在职${serviceDays}天`);
  if (!isFull) noteParts.push(`非满勤按出勤${attendDays}天折算`);
  if (extra?.attendDaysOverride !== null && extra?.attendDaysOverride !== undefined)
    noteParts.push("出勤天数手动修正");
  if (trialDays > 0) noteParts.push(`试岗${trialDays}天×${settings.trialDailyWage}元`);
  if (holidayDays > 0)
    noteParts.push(`节假日${holidayDays}天×2(计酬出勤${attendDays}天)`);
  if (mealBonus > 0) noteParts.push(`餐食提成${mealBonus}元`);
  if (excellenceBonus > 0) noteParts.push(`优秀员工奖励${excellenceBonus}元`);
  if (performanceAdjust > 0) noteParts.push(`绩效加${performanceAdjust}元`);
  if (performanceAdjust < 0) noteParts.push(`绩效减${Math.abs(performanceAdjust)}元`);
  if (pay?.note) noteParts.push(pay.note);
  if (extra?.note && !pay?.note) noteParts.push(extra.note);

  return {
    employee,
    baseSalary,
    attendanceWage,
    performance,
    attendanceDays: attendDays,
    trialDays,
    regularDays: stats.present,
    overtimeHours,
    overtimePay,
    nightCount,
    nightAllowance,
    managerAllowance,
    mealBonus,
    excellenceBonus,
    recharge,
    commission,
    performanceAdjust,
    deduction,
    holidayDays,
    holidayPay,
    isFullAttendance: isFull,
    grossBeforeDeduction: gross,
    netPay,
    note: noteParts.join("；"),
    serviceDays,
    paidDays: attendDays,
  };
}

/** 计算全体员工工资（当月完全未在职者不计入）；holidays 为节假日 dateKey 集合 */
export function computeAllPayroll(
  employees: Employee[],
  data: MonthData,
  key: string,
  settings: Settings,
  holidays?: ReadonlySet<string>
): PayrollRowComputed[] {
  return employees
    .map((e) => computePayroll(e, data, key, settings, holidays ?? new Set()))
    .filter((r) => r.serviceDays > 0);
}

export interface PayrollSummary {
  totalNet: number;
  totalBase: number; // 基本+绩效
  totalBaseSalary: number; // 仅基本工资
  totalFullAtt: number; // 考勤工资合计（attendanceWage 汇总，字段名兼容 UI）
  totalPerf: number; // 绩效
  totalMeal: number; // 餐食提成
  totalExcellence: number; // 优秀员工奖励
  totalPerformanceAdjust: number; // 绩效考核费用增减合计（可为负）
  totalTrial: number; // 试岗工资
  totalHoliday: number; // 节假日三倍工资
  totalCommission: number;
  totalOvertime: number;
  totalAllowance: number; // 补贴合计（通宵+管理岗+试岗）
  totalManager: number; // 管理岗补贴
  totalNight: number; // 通宵补贴
  totalDeduction: number;
  count: number;
  avgNet: number;
  fullAttendanceCount: number;
}

interface RunningTotal {
  totalNet: number;
  totalBaseSalary: number;
  totalFullAtt: number;
  totalPerf: number;
  totalMeal: number;
  totalExcellence: number;
  totalPerformanceAdjust: number;
  totalTrial: number;
  totalHoliday: number;
  totalCommission: number;
  totalOvertime: number;
  totalNight: number;
  totalManager: number;
  totalDeduction: number;
}

export function summarizePayroll(
  rows: PayrollRowComputed[],
  settings?: Settings
): PayrollSummary {
  const trialWage = settings?.trialDailyWage ?? 50;
  const zero: RunningTotal = {
    totalNet: 0,
    totalBaseSalary: 0,
    totalFullAtt: 0,
    totalPerf: 0,
    totalMeal: 0,
    totalExcellence: 0,
    totalPerformanceAdjust: 0,
    totalTrial: 0,
    totalHoliday: 0,
    totalCommission: 0,
    totalOvertime: 0,
    totalNight: 0,
    totalManager: 0,
    totalDeduction: 0,
  };
  const sum = rows.reduce<RunningTotal>(
    (acc, r) => ({
      totalNet: acc.totalNet + r.netPay,
      totalBaseSalary: acc.totalBaseSalary + r.baseSalary,
      totalFullAtt: acc.totalFullAtt + r.attendanceWage,
      totalPerf: acc.totalPerf + r.performance,
      totalMeal: acc.totalMeal + r.mealBonus,
      totalExcellence: acc.totalExcellence + r.excellenceBonus,
      totalPerformanceAdjust: acc.totalPerformanceAdjust + r.performanceAdjust,
      totalTrial: acc.totalTrial + r.trialDays * trialWage,
      totalHoliday: acc.totalHoliday + r.holidayPay,
      totalCommission: acc.totalCommission + r.commission,
      totalOvertime: acc.totalOvertime + r.overtimePay,
      totalNight: acc.totalNight + r.nightAllowance,
      totalManager: acc.totalManager + r.managerAllowance,
      totalDeduction: acc.totalDeduction + r.deduction,
    }),
    zero
  );

  const totalAllowance = sum.totalNight + sum.totalManager + sum.totalTrial;

  return {
    totalNet: sum.totalNet,
    totalBase: sum.totalBaseSalary + sum.totalFullAtt + sum.totalPerf,
    totalBaseSalary: sum.totalBaseSalary,
    totalFullAtt: sum.totalFullAtt,
    totalPerf: sum.totalPerf,
    totalMeal: sum.totalMeal,
    totalExcellence: sum.totalExcellence,
    totalPerformanceAdjust: sum.totalPerformanceAdjust,
    totalTrial: sum.totalTrial,
    totalHoliday: sum.totalHoliday,
    totalCommission: sum.totalCommission,
    totalOvertime: sum.totalOvertime,
    totalAllowance,
    totalManager: sum.totalManager,
    totalNight: sum.totalNight,
    totalDeduction: sum.totalDeduction,
    count: rows.length,
    avgNet: rows.length ? sum.totalNet / rows.length : 0,
    fullAttendanceCount: rows.filter((r) => r.isFullAttendance).length,
  };
}
