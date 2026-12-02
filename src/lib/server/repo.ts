/**
 * 服务端数据访问层： employees / shift_defs / commission_rules / schedules / attendance / payroll。
 * 统一完成 DB 行 <-> 前端领域对象的映射（如 固<->上班、试中<->试岗、员工 id 数字->字符串）。
 */
import { DEFAULT_COMMISSION, DEFAULT_SETTINGS } from "../constants";
import type {
  AttendanceStatus,
  CellCode,
  Employee,
  ManagerLevel,
  MonthData,
  PayrollEntry,
  Position,
  Settings,
  ShiftCode,
} from "../types";
import { daysInMonth } from "../date";
import { ensureKvTable, exec, getPool, query, withTransaction } from "./db";

// ---------- 班次代码映射 ----------
/** DB -> 前端 */
export function codeFromDb(code: string): CellCode {
  if (code === "固") return "上班";
  if (code === "试中") return "试岗";
  return code as CellCode;
}
/** 前端 -> DB */
export function codeToDb(code: CellCode): string {
  if (code === "上班") return "固";
  if (code === "试岗") return "试中";
  return code;
}

// ---------- 员工 ----------
const MANAGE_TO_DB: Record<ManagerLevel, "none" | "qualified" | "training"> = {
  无: "none",
  可担任: "qualified",
  培养中: "training",
};
const MANAGE_FROM_DB: Record<string, ManagerLevel> = {
  none: "无",
  qualified: "可担任",
  training: "培养中",
};

interface EmployeeRow {
  id: number;
  name: string;
  position: string;
  role_type: "fixed" | "rotating";
  manage_level: string | null;
  manage_shift: string | null;
  manage_subsidy: string | number | null;
  base_salary: string | number;
  attendance_bonus: string | number | null;
  perf_bonus: string | number | null;
  night_subsidy: string | number | null;
  status: string | null;
  hire_date: string | null;
  leave_date: string | null;
}

export function mapEmployee(r: EmployeeRow): Employee {
  return {
    id: String(r.id),
    name: r.name,
    position: r.position as Position,
    roleType: r.role_type,
    hireDate: r.hire_date ?? "",
    leaveDate: r.leave_date && r.leave_date.trim() ? r.leave_date : undefined,
    phone: "",
    idCard: "",
    bankAccount: "",
    bankName: "",
    active: r.status !== "left",
    managerLevel: MANAGE_FROM_DB[r.manage_level ?? "none"] ?? "无",
    baseSalary: Number(r.base_salary ?? 0),
    attendanceBonus: Number(r.attendance_bonus ?? 0),
    perfBonus: Number(r.perf_bonus ?? 0),
    nightSubsidy: Number(r.night_subsidy ?? 0),
    manageSubsidy: Number(r.manage_subsidy ?? 0),
  };
}

export async function listEmployees(): Promise<Employee[]> {
  const rows = await query<EmployeeRow>(
    "SELECT id,name,position,role_type,manage_level,manage_shift,manage_subsidy,base_salary,attendance_bonus,perf_bonus,night_subsidy,status,DATE_FORMAT(hire_date,'%Y-%m-%d') AS hire_date,DATE_FORMAT(leave_date,'%Y-%m-%d') AS leave_date FROM employees ORDER BY id"
  );
  return rows.map(mapEmployee);
}

export async function getEmployee(id: string): Promise<Employee | null> {
  const rows = await query<EmployeeRow>(
    "SELECT id,name,position,role_type,manage_level,manage_shift,manage_subsidy,base_salary,attendance_bonus,perf_bonus,night_subsidy,status,DATE_FORMAT(hire_date,'%Y-%m-%d') AS hire_date,DATE_FORMAT(leave_date,'%Y-%m-%d') AS leave_date FROM employees WHERE id=?",
    [Number(id)]
  );
  return rows[0] ? mapEmployee(rows[0]) : null;
}

export type EmployeeInput = Omit<Employee, "id">;

export async function createEmployee(e: EmployeeInput): Promise<Employee> {
  const ret = await exec(
    "INSERT INTO employees (name,position,role_type,manage_level,manage_subsidy,base_salary,attendance_bonus,perf_bonus,night_subsidy,status,hire_date,leave_date) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    [
      e.name,
      e.position,
      e.roleType ??
        (DEFAULT_SETTINGS.positions[e.position]?.kind === "rotating"
          ? "rotating"
          : "fixed"),
      MANAGE_TO_DB[e.managerLevel] ?? "none",
      e.manageSubsidy ?? 0,
      e.baseSalary ?? 0,
      e.attendanceBonus ?? 0,
      e.perfBonus ?? 0,
      e.nightSubsidy ?? 0,
      e.active === false ? "left" : "active",
      e.hireDate && e.hireDate.trim() ? e.hireDate : null,
      e.leaveDate && e.leaveDate.trim() ? e.leaveDate : null,
    ]
  );
  const created = await getEmployee(String(ret.insertId));
  if (!created) throw new Error("创建员工后读取失败");
  return created;
}

export async function updateEmployee(
  id: string,
  patch: Partial<EmployeeInput>
): Promise<Employee> {
  const before = await getEmployee(id);
  if (!before) throw new Error("员工不存在");
  const next: Employee = { ...before, ...patch, id };
  await exec(
    "UPDATE employees SET name=?, position=?, role_type=?, manage_level=?, manage_subsidy=?, base_salary=?, attendance_bonus=?, perf_bonus=?, night_subsidy=?, status=?, hire_date=?, leave_date=? WHERE id=?",
    [
      next.name,
      next.position,
      next.roleType ??
        (DEFAULT_SETTINGS.positions[next.position]?.kind === "rotating"
          ? "rotating"
          : "fixed"),
      MANAGE_TO_DB[next.managerLevel] ?? "none",
      next.manageSubsidy ?? 0,
      next.baseSalary ?? 0,
      next.attendanceBonus ?? 0,
      next.perfBonus ?? 0,
      next.nightSubsidy ?? 0,
      next.active === false || (next.leaveDate && next.leaveDate.trim())
        ? "left"
        : "active",
      next.hireDate && next.hireDate.trim() ? next.hireDate : null,
      next.leaveDate && next.leaveDate.trim() ? next.leaveDate : null,
      Number(id),
    ]
  );
  const after = await getEmployee(id);
  if (!after) throw new Error("更新员工后读取失败");
  return after;
}

// ---------- 设置（shift_defs + commission_rules + settings_kv + 员工工资标准） ----------
const KV_KEYS = [
  "restDaysPerMonth",
  "rotationDays",
  "invertHalfMonth",
  "trialDays",
  "trialDailyWage",
  "mentorDays",
  "overtimeRate",
  "nightAllowancePerNight",
  "managerAllowance",
  "maxConsecutiveNight",
] as const;

function parseTimeRange(range: string): {
  start: string;
  end: string;
  crossDay?: boolean;
} {
  const crossDay = range.includes("次日");
  const clean = range.replace("次日", "");
  const [start = "", end = ""] = clean.split("-");
  return { start: start.trim(), end: end.trim(), crossDay: crossDay || undefined };
}

function formatTimeRange(t: { start: string; end: string; crossDay?: boolean }): string {
  return `${t.start}-${t.crossDay ? "次日" : ""}${t.end}`;
}

export async function getSettings(): Promise<Settings> {
  const settings: Settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as Settings;

  // 1) 全局参数（settings_kv）
  try {
    await ensureKvTable();
    const rows = await query<{ k: string; v: unknown }>(
      "SELECT k, v FROM settings_kv"
    );
    const kv: Record<string, unknown> = {};
    for (const r of rows) {
      kv[r.k] = typeof r.v === "string" ? JSON.parse(r.v) : r.v;
    }
    for (const key of KV_KEYS) {
      if (kv[key] !== undefined) {
        (settings as unknown as Record<string, unknown>)[key] = kv[key];
      }
    }
    // 岗位工资标准兜底（设置页保存过则优先）
    if (kv.salary && typeof kv.salary === "object") {
      settings.salary = kv.salary as Settings["salary"];
    }
  } catch (e) {
    console.error("[settings] settings_kv 读取失败，使用默认值:", (e as Error).message);
  }

  // 2) 班次时间（shift_defs）
  try {
    const defs = await query<{
      position: string;
      shift_code: string;
      time_range: string;
    }>("SELECT position, shift_code, time_range FROM shift_defs");
    for (const d of defs) {
      const cfg = settings.positions[d.position as Position];
      if (!cfg) continue;
      const t = parseTimeRange(d.time_range);
      if (d.shift_code === "固") {
        cfg.fixedTime = { start: t.start, end: t.end };
      } else if (cfg.shiftTimes && ["早", "中", "晚"].includes(d.shift_code)) {
        cfg.shiftTimes[d.shift_code as ShiftCode] = t;
      }
    }
  } catch (e) {
    console.error("[settings] shift_defs 读取失败:", (e as Error).message);
  }

  // 3) 提成规则（commission_rules）
  try {
    const rules = await query<{
      role: string;
      threshold: string | number;
      rate: string | number;
      note: string | null;
    }>("SELECT role, threshold, rate, note FROM commission_rules ORDER BY role, threshold");
    const frontTiers = rules
      .filter((r) => r.role === "前台")
      .map((r) => ({
        threshold: Number(r.threshold),
        rate: Number(r.rate) / 100,
        note: r.note ?? undefined,
      }))
      .sort((a, b) => a.threshold - b.threshold);
    const waiter = rules.find((r) => r.role === "服务员");
    if (frontTiers.length > 0 || waiter) {
      settings.commission = {
        frontTiers: frontTiers.length > 0 ? frontTiers : DEFAULT_COMMISSION.frontTiers,
        waiterRate: waiter ? Number(waiter.rate) / 100 : DEFAULT_COMMISSION.waiterRate,
      };
    }
  } catch (e) {
    console.error("[settings] commission_rules 读取失败:", (e as Error).message);
  }

  // 4) 岗位工资标准：KV 未保存过时，取该岗位任意一名员工的个人标准作为展示默认
  try {
    await ensureKvTable();
    const kvSalary = await query<{ v: unknown }>(
      "SELECT v FROM settings_kv WHERE k='salary'"
    );
    if (kvSalary.length > 0) return settings;
    const emps = await query<{
      position: string;
      base_salary: string | number;
      attendance_bonus: string | number | null;
      perf_bonus: string | number | null;
    }>(
      "SELECT position, base_salary, attendance_bonus, perf_bonus FROM employees ORDER BY id"
    );
    const seen = new Set<string>();
    for (const e of emps) {
      if (seen.has(e.position)) continue;
      seen.add(e.position);
      const pos = e.position as Position;
      if (settings.salary.base[pos] === undefined) continue;
      settings.salary.base[pos] = Number(e.base_salary ?? 0);
      settings.salary.fullAttendance[pos] = Number(e.attendance_bonus ?? 0);
      settings.salary.performance[pos] = Number(e.perf_bonus ?? 0);
    }
  } catch (e) {
    console.error("[settings] 员工工资标准读取失败:", (e as Error).message);
  }

  return settings;
}

export async function putSettings(settings: Settings): Promise<void> {
  // 1) 全局参数
  await ensureKvTable();
  for (const key of KV_KEYS) {
    const v = (settings as unknown as Record<string, unknown>)[key];
    if (v === undefined) continue;
    await exec(
      "INSERT INTO settings_kv (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v=VALUES(v)",
      [key, JSON.stringify(v)]
    );
  }
  // 岗位工资标准仅存 KV 作兜底默认（不传播到 employees，个人工资以员工档案为准）
  if (settings.salary) {
    await exec(
      "INSERT INTO settings_kv (k, v) VALUES ('salary', ?) ON DUPLICATE KEY UPDATE v=VALUES(v)",
      [JSON.stringify(settings.salary)]
    );
  }
  // 2) 班次时间
  for (const [pos, cfg] of Object.entries(settings.positions ?? {})) {
    if (cfg.kind === "fixed" && cfg.fixedTime) {
      await exec(
        "INSERT INTO shift_defs (position, shift_code, time_range) VALUES (?,?,?) ON DUPLICATE KEY UPDATE time_range=VALUES(time_range)",
        [pos, "固", formatTimeRange(cfg.fixedTime)]
      ).catch(async () => {
        // 无唯一索引时退化：先查再更新/插入
        const rows = await query<{ id: number }>(
          "SELECT id FROM shift_defs WHERE position=? AND shift_code=?",
          [pos, "固"]
        );
        if (rows[0]) {
          await exec("UPDATE shift_defs SET time_range=? WHERE id=?", [
            formatTimeRange(cfg.fixedTime!),
            rows[0].id,
          ]);
        } else {
          await exec(
            "INSERT INTO shift_defs (position, shift_code, time_range) VALUES (?,?,?)",
            [pos, "固", formatTimeRange(cfg.fixedTime!)]
          );
        }
      });
    }
    if (cfg.kind === "rotating" && cfg.shiftTimes) {
      for (const [code, t] of Object.entries(cfg.shiftTimes)) {
        if (!t) continue;
        const rows = await query<{ id: number }>(
          "SELECT id FROM shift_defs WHERE position=? AND shift_code=?",
          [pos, code]
        );
        if (rows[0]) {
          await exec("UPDATE shift_defs SET time_range=? WHERE id=?", [
            formatTimeRange(t),
            rows[0].id,
          ]);
        } else {
          await exec(
            "INSERT INTO shift_defs (position, shift_code, time_range) VALUES (?,?,?)",
            [pos, code, formatTimeRange(t)]
          );
        }
      }
    }
  }
  // 3) 提成规则：整表替换（维护入口）
  if (settings.commission) {
    const before = await query("SELECT * FROM commission_rules ORDER BY id");
    await withTransaction(async (conn) => {
      await conn.execute("DELETE FROM commission_rules");
      const rows: { role: string; threshold: number; rate: number; note: string | null }[] = [];
      for (const t of settings.commission.frontTiers) {
        rows.push({ role: "前台", threshold: t.threshold, rate: t.rate * 100, note: t.note ?? null });
      }
      rows.push({ role: "服务员", threshold: 0, rate: settings.commission.waiterRate * 100, note: "无门槛统一比例" });
      for (const r of rows) {
        await conn.execute(
          "INSERT INTO commission_rules (role, threshold, rate, note) VALUES (?,?,?,?)",
          [r.role, r.threshold, r.rate, r.note]
        );
      }
    });
    const after = await query("SELECT * FROM commission_rules ORDER BY id");
    const { audit } = await import("./audit");
    await audit("update", "commission_rules", "all", { before, after });
  }
}

// ---------- 月度数据（排班 + 考勤补充/覆盖 + 工资手填项） ----------
interface ScheduleRow {
  emp_id: number;
  day: number;
  shift_code: string;
}

interface AttendanceRow {
  emp_id: number;
  attend_days: string | number | null;
  late_deduction: string | number | null;
  overtime_hours: string | number | null;
  trial_days: string | number | null;
  remark: string | null;
}

interface PayrollRow {
  emp_id: number;
  recharge_amount: string | number | null;
  commission: string | number | null;
  night_subsidy: string | number | null;
  manage_subsidy: string | number | null;
  deduction: string | number | null;
  remark: string | null;
}

/** attendance.remark / payroll.remark 中存放的扩展 JSON */
interface RemarkJson {
  source?: string;
  note?: string;
  overrides?: Record<number, AttendanceStatus>;
  commissionManual?: number;
  performanceAdjust?: number;
  mealBonus?: number;
  excellenceBonus?: number;
  /** 手动录入的加班时长（小时）；快照覆盖时须保留，否则用户手填值丢失 */
  overtimeHours?: number;
  /** 工资快照附加：推导出的出勤/请假/试岗天数与满勤标记（便于核对，不参与再计算） */
  attendDays?: number;
  leaveDays?: number;
  trialDays?: number;
  nightCount?: number;
  isFullAttendance?: boolean;
}

function parseRemark(raw: string | null): RemarkJson {
  if (!raw) return {};
  try {
    const j = JSON.parse(raw) as RemarkJson;
    return j && typeof j === "object" ? j : {};
  } catch {
    return { note: raw };
  }
}

export interface MonthBundle {
  schedule: MonthData["schedule"];
  attendanceOverride: MonthData["attendanceOverride"];
  attendanceExtra: MonthData["attendanceExtra"];
  payroll: MonthData["payroll"];
  savedAt?: number;
}

export async function getMonth(ym: string): Promise<MonthBundle> {
  const schedule: MonthData["schedule"] = {};
  const rows = await query<ScheduleRow>(
    "SELECT emp_id, day, shift_code FROM schedules WHERE ym=? ORDER BY emp_id, day",
    [ym]
  );
  for (const r of rows) {
    const empId = String(r.emp_id);
    if (!schedule[empId]) schedule[empId] = {};
    schedule[empId][r.day] = codeFromDb(r.shift_code);
  }

  const attendanceOverride: MonthData["attendanceOverride"] = {};
  const attendanceExtra: MonthData["attendanceExtra"] = {};
  const attRows = await query<AttendanceRow>(
    "SELECT emp_id, attend_days, late_deduction, overtime_hours, trial_days, remark FROM attendance WHERE ym=?",
    [ym]
  );
  for (const r of attRows) {
    const empId = String(r.emp_id);
    const remark = parseRemark(r.remark);
    attendanceExtra[empId] = {
      overtimeHours: Number(r.overtime_hours ?? 0),
      deduction: Number(r.late_deduction ?? 0),
      note: remark.note ?? "",
      attendDaysOverride:
        r.attend_days !== null && remark.source === "manual"
          ? Number(r.attend_days)
          : null,
      trialDaysOverride:
        r.trial_days !== null && remark.source === "manual"
          ? Number(r.trial_days)
          : null,
    };
    if (remark.overrides) {
      attendanceOverride[empId] = { ...remark.overrides };
    }
  }

  const payroll: MonthData["payroll"] = {};
  const payRows = await query<PayrollRow>(
    "SELECT emp_id, recharge_amount, commission, night_subsidy, manage_subsidy, deduction, remark FROM payroll WHERE ym=?",
    [ym]
  );
  for (const r of payRows) {
    const empId = String(r.emp_id);
    const remark = parseRemark(r.remark);
    payroll[empId] = {
      recharge: Number(r.recharge_amount ?? 0),
      commissionManual: remark.commissionManual,
      overtimeHours: remark.overtimeHours ?? 0,
      // night_subsidy 列仅为整月快照存档，禁止读回充当"手动覆盖"：
      // 通宵补贴无手动入口（弹窗只读），引擎须始终按当月排班晚班数自动计算，
      // 读回旧快照值会在排班变动后覆盖新计算结果
      nightAllowance: 0,
      managerAllowance: Number(r.manage_subsidy ?? 0),
      performanceAdjust: remark.performanceAdjust ?? 0,
      // mealBonus 缺省必须是 undefined（未设置），引擎才能回退岗位默认值（厨师 200）；
      // 若给 0 会被 `??` 视为显式值，覆盖默认值
      mealBonus: remark.mealBonus,
      excellenceBonus: remark.excellenceBonus ?? 0,
      deduction: Number(r.deduction ?? 0),
      note: remark.note ?? "",
    };
  }

  // 保存时间：schedules / payroll / attendance 三者最新 updated_at
  const ts = await query<{ t: string | null }>(
    "SELECT MAX(u) AS t FROM (SELECT MAX(updated_at) AS u FROM schedules WHERE ym=? UNION ALL SELECT MAX(updated_at) FROM payroll WHERE ym=? UNION ALL SELECT MAX(updated_at) FROM attendance WHERE ym=?) x",
    [ym, ym, ym]
  );
  const savedAt = ts[0]?.t ? new Date(ts[0].t.replace(" ", "T")).getTime() : undefined;

  return { schedule, attendanceOverride, attendanceExtra, payroll, savedAt };
}

// ---------- 排班写入 ----------
/** 整月替换（保存 / 自动排班 / 清除） */
export async function replaceSchedule(
  ym: string,
  schedule: MonthData["schedule"],
  source: "manual" | "system"
): Promise<{ before: number; after: number }> {
  const [yy, mm] = ym.split("-").map(Number);
  const monthDays = daysInMonth(yy, mm);
  return withTransaction(async (conn) => {
    const [cntRows] = await conn.query(
      "SELECT COUNT(*) AS n FROM schedules WHERE ym=?",
      [ym]
    );
    const before = Number((cntRows as { n: number }[])[0]?.n ?? 0);
    await conn.execute("DELETE FROM schedules WHERE ym=?", [ym]);
    let after = 0;
    for (const [empId, days] of Object.entries(schedule)) {
      for (const [dayStr, code] of Object.entries(days)) {
        const day = Number(dayStr);
        if (!Number.isInteger(day) || day < 1 || day > monthDays) continue;
        await conn.execute(
          "INSERT INTO schedules (emp_id, ym, day, shift_code, is_manage, source) VALUES (?,?,?,?,0,?)",
          [Number(empId), ym, day, codeToDb(code as CellCode), source]
        );
        after++;
      }
    }
    return { before, after };
  });
}

/** 单格 upsert；code 为 null 表示清除该格 */
export async function upsertCell(
  empId: string,
  ym: string,
  day: number,
  code: CellCode | null
): Promise<void> {
  if (code === null) {
    await exec("DELETE FROM schedules WHERE emp_id=? AND ym=? AND day=?", [
      Number(empId),
      ym,
      day,
    ]);
    return;
  }
  await exec(
    "INSERT INTO schedules (emp_id, ym, day, shift_code, is_manage, source) VALUES (?,?,?,?,0,'manual') ON DUPLICATE KEY UPDATE shift_code=VALUES(shift_code), source='manual'",
    [Number(empId), ym, day, codeToDb(code)]
  );
}

/** 导入排班：按 emp_id+ym+day upsert，不动未涉及格子 */
export async function importScheduleRows(
  ym: string,
  rows: { empId: number; day: number; code: string }[]
): Promise<number> {
  let n = 0;
  await withTransaction(async (conn) => {
    for (const r of rows) {
      await conn.execute(
        "INSERT INTO schedules (emp_id, ym, day, shift_code, is_manage, source) VALUES (?,?,?,?,0,'import') ON DUPLICATE KEY UPDATE shift_code=VALUES(shift_code), source='import'",
        [r.empId, ym, r.day, r.code]
      );
      n++;
    }
  });
  return n;
}

// ---------- 考勤写入 ----------
export interface AttendanceUpsert {
  overtimeHours?: number;
  deduction?: number; // -> late_deduction
  note?: string;
  attendDaysOverride?: number | null;
  trialDaysOverride?: number | null;
  overrides?: Record<number, AttendanceStatus>;
}

export async function upsertAttendance(
  empId: string,
  ym: string,
  patch: AttendanceUpsert
): Promise<void> {
  const existing = await query<AttendanceRow>(
    "SELECT emp_id, attend_days, late_deduction, overtime_hours, trial_days, remark FROM attendance WHERE emp_id=? AND ym=?",
    [Number(empId), ym]
  );
  const cur = existing[0];
  const remark = parseRemark(cur?.remark ?? null);
  const nextRemark: RemarkJson = {
    ...remark,
    source: "manual",
    note: patch.note !== undefined ? patch.note : remark.note,
    overrides: patch.overrides !== undefined ? patch.overrides : remark.overrides,
  };
  const attendDays =
    patch.attendDaysOverride !== undefined
      ? patch.attendDaysOverride
      : remark.source === "manual"
        ? cur?.attend_days !== null && cur?.attend_days !== undefined
          ? Number(cur.attend_days)
          : null
        : null;
  const trialDays =
    patch.trialDaysOverride !== undefined
      ? patch.trialDaysOverride
      : remark.source === "manual"
        ? cur?.trial_days !== null && cur?.trial_days !== undefined
          ? Number(cur.trial_days)
          : null
        : null;
  const overtime =
    patch.overtimeHours !== undefined
      ? patch.overtimeHours
      : Number(cur?.overtime_hours ?? 0);
  const deduction =
    patch.deduction !== undefined ? patch.deduction : Number(cur?.late_deduction ?? 0);

  if (cur) {
    await exec(
      "UPDATE attendance SET attend_days=?, late_deduction=?, overtime_hours=?, trial_days=?, remark=? WHERE emp_id=? AND ym=?",
      [
        attendDays,
        deduction,
        overtime,
        trialDays,
        JSON.stringify(nextRemark),
        Number(empId),
        ym,
      ]
    );
  } else {
    await exec(
      "INSERT INTO attendance (emp_id, ym, attend_days, late_deduction, overtime_hours, trial_days, remark) VALUES (?,?,?,?,?,?,?)",
      [
        Number(empId),
        ym,
        attendDays,
        deduction,
        overtime,
        trialDays,
        JSON.stringify(nextRemark),
      ]
    );
  }
}

/** 清除某员工当月的逐日考勤覆盖（保留补充字段） */
export async function clearAttendanceOverrides(ym: string): Promise<void> {
  const rows = await query<AttendanceRow & { emp_id: number }>(
    "SELECT emp_id, remark FROM attendance WHERE ym=?",
    [ym]
  );
  for (const r of rows) {
    const remark = parseRemark(r.remark);
    if (!remark.overrides) continue;
    delete remark.overrides;
    await exec("UPDATE attendance SET remark=? WHERE emp_id=? AND ym=?", [
      JSON.stringify(remark),
      r.emp_id,
      ym,
    ]);
  }
}

// ---------- 工资写入 ----------
export interface PayrollEntryUpsert {
  recharge?: number;
  commissionManual?: number | null;
  nightAllowance?: number;
  managerAllowance?: number;
  performanceAdjust?: number;
  mealBonus?: number;
  excellenceBonus?: number;
  overtimeHours?: number;
  deduction?: number;
  note?: string;
}

export async function upsertPayrollEntry(
  empId: string,
  ym: string,
  patch: PayrollEntryUpsert
): Promise<void> {
  const existing = await query<PayrollRow>(
    "SELECT emp_id, recharge_amount, commission, night_subsidy, manage_subsidy, deduction, remark FROM payroll WHERE emp_id=? AND ym=?",
    [Number(empId), ym]
  );
  const cur = existing[0];
  const remark = parseRemark(cur?.remark ?? null);
  const nextRemark: RemarkJson = {
    ...remark,
    note: patch.note !== undefined ? patch.note : remark.note,
    commissionManual:
      patch.commissionManual !== undefined
        ? (patch.commissionManual ?? undefined)
        : remark.commissionManual,
    performanceAdjust:
      patch.performanceAdjust !== undefined
        ? patch.performanceAdjust
        : (remark.performanceAdjust ?? 0),
    mealBonus:
      patch.mealBonus !== undefined ? patch.mealBonus : (remark.mealBonus ?? 0),
    excellenceBonus:
      patch.excellenceBonus !== undefined
        ? patch.excellenceBonus
        : (remark.excellenceBonus ?? 0),
    overtimeHours:
      patch.overtimeHours !== undefined
        ? patch.overtimeHours
        : (remark.overtimeHours ?? 0),
  };
  const recharge =
    patch.recharge !== undefined ? patch.recharge : Number(cur?.recharge_amount ?? 0);
  const night =
    patch.nightAllowance !== undefined
      ? patch.nightAllowance
      : Number(cur?.night_subsidy ?? 0);
  const manage =
    patch.managerAllowance !== undefined
      ? patch.managerAllowance
      : Number(cur?.manage_subsidy ?? 0);
  const deduction =
    patch.deduction !== undefined ? patch.deduction : Number(cur?.deduction ?? 0);

  if (cur) {
    await exec(
      "UPDATE payroll SET recharge_amount=?, night_subsidy=?, manage_subsidy=?, deduction=?, remark=?, pay_status='draft' WHERE emp_id=? AND ym=?",
      [recharge, night, manage, deduction, JSON.stringify(nextRemark), Number(empId), ym]
    );
  } else {
    await exec(
      "INSERT INTO payroll (emp_id, ym, recharge_amount, night_subsidy, manage_subsidy, deduction, remark, pay_status) VALUES (?,?,?,?,?,?,?,'draft')",
      [Number(empId), ym, recharge, night, manage, deduction, JSON.stringify(nextRemark)]
    );
  }
}

/** 保存整月工资快照（含计算结果列）；payStatus 默认 confirmed，可传 draft 存草稿 */
export interface PayrollSnapshotRow {
  empId: number;
  basePay: number;
  fullAttBonus: number;
  perfPay: number;
  trialPay: number;
  rechargeAmount: number;
  commission: number;
  overtimePay: number;
  nightSubsidy: number;
  manageSubsidy: number;
  deduction: number;
  grossPay: number;
  holidayPay: number;
  remark: RemarkJson;
}

export async function savePayrollSnapshot(
  ym: string,
  rows: PayrollSnapshotRow[],
  payStatus: "draft" | "confirmed" = "confirmed"
): Promise<number> {
  let n = 0;
  await withTransaction(async (conn) => {
    for (const r of rows) {
      const [exist] = await conn.query(
        "SELECT id FROM payroll WHERE emp_id=? AND ym=?",
        [r.empId, ym]
      );
      const id = (exist as { id: number }[])[0]?.id;
      const remark = JSON.stringify(r.remark);
      if (id) {
        await conn.execute(
          "UPDATE payroll SET base_pay=?, full_att_bonus=?, perf_pay=?, trial_pay=?, recharge_amount=?, commission=?, overtime_pay=?, night_subsidy=?, holiday_pay=?, manage_subsidy=?, deduction=?, gross_pay=?, remark=?, pay_status=? WHERE id=?",
          [
            r.basePay,
            r.fullAttBonus,
            r.perfPay,
            r.trialPay,
            r.rechargeAmount,
            r.commission,
            r.overtimePay,
            r.nightSubsidy,
            r.holidayPay,
            r.manageSubsidy,
            r.deduction,
            r.grossPay,
            remark,
            payStatus,
            id,
          ]
        );
      } else {
        await conn.execute(
          "INSERT INTO payroll (emp_id, ym, base_pay, full_att_bonus, perf_pay, trial_pay, recharge_amount, commission, overtime_pay, night_subsidy, holiday_pay, manage_subsidy, deduction, gross_pay, remark, pay_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          [
            r.empId,
            ym,
            r.basePay,
            r.fullAttBonus,
            r.perfPay,
            r.trialPay,
            r.rechargeAmount,
            r.commission,
            r.overtimePay,
            r.nightSubsidy,
            r.holidayPay,
            r.manageSubsidy,
            r.deduction,
            r.grossPay,
            remark,
            payStatus,
          ]
        );
      }
      n++;
    }
  });
  return n;
}

/** 读取全部法定节假日配置，返回 { "YYYY-MM-DD": name }（全局表，跨年份） */
export async function getHolidaysAll(): Promise<Record<string, string>> {
  const rows = await query<{ year: number; day: string; name: string }>(
    "SELECT year, day, name FROM holiday_defs ORDER BY year, day"
  );
  const map: Record<string, string> = {};
  for (const r of rows) {
    const dk = `${r.year}-${r.day}`;
    map[dk] = r.name;
  }
  return map;
}

/** 覆写某年整年的节假日配置（year, items: [{day, name}]） */
export async function setHolidays(
  year: number,
  items: { day: string; name: string }[]
): Promise<void> {
  await withTransaction(async (conn) => {
    await conn.execute("DELETE FROM holiday_defs WHERE year=?", [year]);
    for (const it of items) {
      if (!/^\d{2}-\d{2}$/.test(it.day)) continue;
      await conn.execute(
        "INSERT INTO holiday_defs (year, day, name) VALUES (?,?,?)",
        [year, it.day, it.name]
      );
    }
  });
}

export async function getPayrollStatus(
  ym: string
): Promise<Record<string, string>> {
  const rows = await query<{ emp_id: number; pay_status: string }>(
    "SELECT emp_id, pay_status FROM payroll WHERE ym=?",
    [ym]
  );
  const map: Record<string, string> = {};
  for (const r of rows) map[String(r.emp_id)] = r.pay_status;
  return map;
}

export { getPool };
