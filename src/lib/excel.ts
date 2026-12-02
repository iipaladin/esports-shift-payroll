import * as XLSX from "xlsx";
import { POSITIONS } from "./constants";
import { getDates, monthTitle, parseMonthKey, weekdayName } from "./date";
import {
  buildAttendanceRow,
  summarizeAttendance,
} from "./attendance-engine";
import { computeAllPayroll, fmtMoney } from "./payroll-engine";
import type {
  AttendanceStatus,
  CellCode,
  Employee,
  MonthData,
  Position,
  Settings,
  ShiftCode,
} from "./types";

function download(workbook: XLSX.WorkBook, filename: string): void {
  XLSX.writeFile(workbook, filename);
}

/* ===================== 排班导出 ===================== */

export function exportSchedule(
  employees: Employee[],
  data: MonthData,
  key: string,
  settings: Settings
): void {
  const dates = getDates(key);
  const aoa: (string | number)[][] = [];

  aoa.push([`${monthTitle(key)}排班表`]);
  aoa.push(["姓名", "岗位", ...dates]);
  aoa.push(["", "", ...dates.map((d) => "周" + weekdayName(key, d))]);

  for (const emp of employees) {
    const row = data.schedule[emp.id] ?? {};
    aoa.push([
      emp.name,
      emp.position,
      ...dates.map((d) => row[d] ?? ""),
    ]);
  }

  // 班次时间图例
  aoa.push([]);
  aoa.push(["班次时间"]);
  for (const pos of POSITIONS) {
    const cfg = settings.positions[pos];
    if (cfg.kind === "fixed" && cfg.fixedTime && cfg.fixedShift) {
      aoa.push([
        pos,
        cfg.fixedShift,
        `${cfg.fixedTime.start}-${cfg.fixedTime.end}`,
      ]);
    } else if (cfg.shiftTimes) {
      for (const code of ["早", "中", "晚"] as ShiftCode[]) {
        const t = cfg.shiftTimes[code];
        if (t) aoa.push([pos, code, `${t.start}-${t.end}`]);
      }
    }
  }
  aoa.push([]);
  aoa.push([
    "说明：",
    `"前台早"=服务员跨岗顶前台早班（可顶人员：${settings.frontCoverNames.join("、")}）`,
  ]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [
    { wch: 10 },
    { wch: 8 },
    ...dates.map(() => ({ wch: 6 })),
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "排班表");
  download(wb, `${monthTitle(key)}排班表.xlsx`);
}

/* ===================== 考勤导出 ===================== */

export function exportAttendance(
  employees: Employee[],
  data: MonthData,
  key: string
): void {
  const dates = getDates(key);
  const aoa: (string | number)[][] = [];
  aoa.push([`${monthTitle(key)}考勤表`]);
  aoa.push(["姓名", "岗位", ...dates, "上班天数", "加班(h)", "扣费(元)", "备注"]);
  aoa.push(["", "", ...dates.map((d) => "周" + weekdayName(key, d)), "", "", "", ""]);

  for (const emp of employees) {
    const ar = buildAttendanceRow(
      data.schedule[emp.id],
      data.attendanceOverride[emp.id],
      dates
    );
    const stats = summarizeAttendance(ar);
    const extra = data.attendanceExtra[emp.id];
    aoa.push([
      emp.name,
      emp.position,
      ...dates.map((d) => ar[d].status),
      stats.workDays,
      extra?.overtimeHours ?? 0,
      extra?.deduction ?? 0,
      extra?.note ?? "",
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [
    { wch: 10 },
    { wch: 8 },
    ...dates.map(() => ({ wch: 5 })),
    { wch: 9 },
    { wch: 8 },
    { wch: 9 },
    { wch: 20 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "考勤表");
  download(wb, `${monthTitle(key)}考勤表.xlsx`);
}

/* ===================== 工资导出 ===================== */

export function exportPayroll(
  employees: Employee[],
  data: MonthData,
  key: string,
  settings: Settings,
  holidays?: ReadonlySet<string>
): void {
  const rows = computeAllPayroll(employees, data, key, settings, holidays);
  const period = monthTitle(key);

  const header = [
    "期间", "序号", "姓名", "职务", "入职日期", "手机号", "身份证号", "银行账号", "开户行",
    "基本工资", "考勤工资", "绩效奖金", "节假日工资", "餐食提成", "优秀员工奖励", "考勤天数(计薪)", "加班时长(h)", "加班费", "通宵补贴", "管理岗补贴", "绩效增减",
    "充值金额", "提成", "扣款", "实发合计", "备注",
  ];

  const aoa: (string | number)[][] = [];
  aoa.push([`${period}工资表`]);
  aoa.push(header);

  rows.forEach((r, i) => {
    aoa.push([
      period,
      i + 1,
      r.employee.name,
      r.employee.position,
      r.employee.hireDate,
      r.employee.phone,
      r.employee.idCard,
      r.employee.bankAccount,
      r.employee.bankName,
      r.baseSalary,
      r.attendanceWage,
      r.performance,
      r.holidayPay,
      r.mealBonus,
      r.excellenceBonus,
      r.attendanceDays,
      r.overtimeHours,
      r.overtimePay,
      r.nightAllowance,
      r.managerAllowance,
      r.performanceAdjust,
      r.recharge,
      r.commission,
      r.deduction,
      r.netPay,
      r.note,
    ]);
  });

  // 合计行
  const tot = rows.reduce(
    (acc, r) => {
      acc.base += r.baseSalary;
      acc.fa += r.attendanceWage;
      acc.perf += r.performance;
      acc.hol += r.holidayPay;
      acc.meal += r.mealBonus;
      acc.perfAdj += r.performanceAdjust;
      acc.ot += r.overtimePay;
      acc.night += r.nightAllowance;
      acc.manager += r.managerAllowance;
      acc.comm += r.commission;
      acc.ded += r.deduction;
      acc.net += r.netPay;
      return acc;
    },
    { base: 0, fa: 0, perf: 0, hol: 0, meal: 0, perfAdj: 0, ot: 0, night: 0, manager: 0, comm: 0, ded: 0, net: 0 }
  );
  aoa.push([
    "合计", "", "", "", "", "", "", "", "",
    tot.base, tot.fa, tot.perf, tot.hol, tot.meal, "", "", tot.ot, tot.night, tot.manager, tot.perfAdj,
    "", tot.comm, tot.ded, tot.net, "", "",
  ]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [
    { wch: 10 }, { wch: 5 }, { wch: 9 }, { wch: 8 }, { wch: 11 },
    { wch: 13 }, { wch: 19 }, { wch: 14 }, { wch: 10 },
    { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 11 },
    { wch: 8 }, { wch: 9 }, { wch: 10 }, { wch: 9 }, { wch: 10 }, { wch: 10 },
    { wch: 8 }, { wch: 10 }, { wch: 18 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "工资表");
  download(wb, `${period}工资表.xlsx`);
}

/* ===================== 员工导入 ===================== */

export async function importEmployees(file: File): Promise<Employee[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "" });

  const list: Employee[] = [];
  rows.forEach((r, i) => {
    const name = String(r["姓名"] ?? r["name"] ?? "").trim();
    if (!name) return;
    const posRaw = String(r["岗位"] ?? r["职务"] ?? r["position"] ?? "").trim();
    const position = normalizePosition(posRaw);
    list.push({
      id: `imp-${Date.now()}-${i}`,
      name,
      position,
      hireDate: normalizeDate(r["入职日期"] ?? r["入职"]),
      phone: String(r["手机号"] ?? r["手机"] ?? r["电话"] ?? "").trim(),
      idCard: String(r["身份证号"] ?? r["身份证"] ?? "").trim(),
      bankAccount: String(r["银行账号"] ?? r["账号"] ?? "").trim(),
      bankName: String(r["开户行"] ?? "").trim(),
      managerLevel: "无",
      active: true,
      baseSalary: num(r["基本工资"]),
      attendanceBonus: num(r["考勤工资"] ?? r["全勤奖"]),
      perfBonus: num(r["绩效奖金"] ?? r["绩效"]),
      nightSubsidy: num(r["通宵补贴"]),
      manageSubsidy: num(r["管理岗补贴"]),
    });
  });
  return list;
}

function num(v: unknown): number {
  const n = Number(String(v ?? "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function normalizePosition(raw: string): Position {
  const s = raw.trim();
  if (s.includes("店长")) return "店长";
  if (s.includes("前台")) return "前台";
  // 历史「实习服务员/实习」岗位已并入服务员
  if (s.includes("服务") || s.includes("管家") || s.includes("电竞") || s.includes("实习")) return "服务员";
  if (s.includes("保洁")) return "保洁";
  if (s.includes("厨")) return "厨师";
  return "服务员";
}

function normalizeDate(v: unknown): string {
  if (v instanceof Date) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, "0");
    const d = String(v.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const s = String(v ?? "").trim();
  // 支持 YYYY/M/D 或 YYYY-M-D
  const mt = s.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (mt) {
    return `${mt[1]}-${mt[2].padStart(2, "0")}-${mt[3].padStart(2, "0")}`;
  }
  return s;
}

/* ===================== 排班导入（写入当月） ===================== */

export async function importSchedule(
  file: File
): Promise<{ schedule: MonthData["schedule"]; names: string[] }> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  // 优先名为“排班表”的 sheet
  const ws =
    wb.Sheets["排班表"] ?? wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: "",
  });

  // 找表头行（含“姓名”）
  let headerRow = -1;
  for (let i = 0; i < Math.min(aoa.length, 8); i++) {
    if (String(aoa[i]?.[0] ?? "").includes("姓名")) {
      headerRow = i;
      break;
    }
  }
  if (headerRow < 0) return { schedule: {}, names: [] };

  const header = aoa[headerRow];
  const nameCol = 0;
  const dayCols: { day: number; col: number }[] = [];
  header.forEach((h, c) => {
    const n = Number(h);
    if (n >= 1 && n <= 31) dayCols.push({ day: n, col: c });
  });

  const schedule: MonthData["schedule"] = {};
  const names: string[] = [];
  for (let r = headerRow + 1; r < aoa.length; r++) {
    const rowArr = aoa[r] ?? [];
    const nm = String(rowArr[nameCol] ?? "").trim();
    if (!nm) continue;
    names.push(nm);
    const pseudoId = `impname:${nm}`;
    const cells: Record<number, CellCode> = {};
    for (const { day, col } of dayCols) {
      const raw = String(rowArr[col] ?? "").trim();
      const code = normalizeCell(raw);
      if (code) cells[day] = code;
    }
    schedule[pseudoId] = cells;
  }
  return { schedule, names };
}

/** 把各种写法归一到 CellCode */
function normalizeCell(raw: string): CellCode | null {
  const s = raw.trim();
  if (!s) return null;
  // 试岗/试X（试早/试中/试晚/试A/试中…）
  if (s.startsWith("试")) return "试岗";
  if (s.includes("特调") || s === "特") return "特调";
  if (s.includes("调休") || s === "休") return "调休";
  if (s.includes("请假")) return "请假";
  if (s === "未入" || s.includes("未入职")) return "未入";
  if (s === "离职" || s.includes("已离职")) return "离职";
  // 历史「前台早」跨岗码已取消，按早班归一
  if (s.includes("前台") && (s.includes("早") || s.includes("A")))
    return "早";
  if (s.includes("早") || s === "A") return "早";
  if (s.includes("中") || s === "B") return "中";
  if (s.includes("晚") || s === "C" || s.includes("夜")) return "晚";
  return null;
}

/* ===================== 历史工资表导入（仅员工档案） ===================== */

export async function importPayrollForEmployees(
  file: File
): Promise<Employee[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const ws = wb.Sheets["工资表"] ?? wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: "",
  });

  let headerRow = -1;
  for (let i = 0; i < Math.min(aoa.length, 10); i++) {
    if (String(aoa[i]?.[2] ?? "").includes("姓名")) {
      headerRow = i;
      break;
    }
  }
  if (headerRow < 0) return [];

  const list: Employee[] = [];
  for (let r = headerRow + 1; r < aoa.length; r++) {
    const a = aoa[r] ?? [];
    const name = String(a[2] ?? "").trim();
    if (!name || name === "合计") continue;
    list.push({
      id: `imp-${Date.now()}-${r}`,
      name,
      position: normalizePosition(String(a[3] ?? "")),
      hireDate: normalizeDate(a[4]),
      phone: String(a[5] ?? "").trim(),
      idCard: String(a[6] ?? "").trim(),
      bankAccount: String(a[7] ?? "").trim(),
      bankName: String(a[8] ?? "").trim(),
      managerLevel: "无",
      active: true,
      baseSalary: 0,
      attendanceBonus: 0,
      perfBonus: 0,
      nightSubsidy: 0,
      manageSubsidy: 0,
    });
  }
  return list;
}

// 供其他模块复用类型
export type { AttendanceStatus };
void parseMonthKey;
void fmtMoney;
