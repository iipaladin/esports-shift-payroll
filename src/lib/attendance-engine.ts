/**
 * 考勤引擎：把排班码推导为考勤符号，并提供月度统计。
 *
 * 映射关系（deriveAttendance）：
 *   早 / 中 / 晚 / 上班 / 前台早 → √（出勤）
 *   特调 → 特（特批调休，仍计出勤）
 *   试岗 → ★（单独统计，不计入计薪出勤）
 *   调休 → ×      请假 → △
 *   未入 / 离职 → —（跳过统计，不计工资）
 *
 * 设计取舍：
 *  - 考勤默认由排班**实时推导**、不落库；attendance 表只保存人工覆盖与补充
 *    （例如加班小时、扣款、手动改出勤天数），避免双写产生口径冲突；
 *  - 「试岗」单独计数：排班/考勤页展示时要看得到，但工资引擎的计薪出勤会把它剔除。
 */
import { getDates } from "./date";
import type {
  AttendanceStatus,
  CellCode,
} from "./types";

/** 排班代码 -> 默认考勤符号 */
export function deriveAttendance(code: CellCode | undefined): AttendanceStatus {
  switch (code) {
    case "早":
    case "中":
    case "晚":
    case "上班":
    case "前台早":
      return "√";
    case "调休":
      return "×";
    case "特调":
      return "特";
    case "请假":
      return "△";
    case "试岗":
      return "★";
    case "未入":
    case "离职":
      return "—";
    default:
      return "×";
  }
}

export interface AttendanceRow {
  status: AttendanceStatus;
  manual: boolean;
}

/** 计算某员工整月考勤（含手动覆盖） */
export function buildAttendanceRow(
  scheduleRow: Record<number, CellCode> | undefined,
  overrideRow: Record<number, AttendanceStatus> | undefined,
  dates: number[]
): Record<number, AttendanceRow> {
  const out: Record<number, AttendanceRow> = {};
  for (const day of dates) {
    const ov = overrideRow?.[day];
    if (ov) out[day] = { status: ov, manual: true };
    else out[day] = { status: deriveAttendance(scheduleRow?.[day]), manual: false };
  }
  return out;
}

export interface AttendanceStats {
  present: number; // √
  rest: number; // ×（含调休；注意扣钱口径请用 regularLeave）
  leave: number; // △
  trial: number; // ★
  specialOff: number; // 特（特调，不扣考勤工资）
  regularLeave: number; // 计扣钱的缺勤天数（△ 请假；特调不计）
  workDays: number; // √ + ★（计薪出勤/试岗天数）
}

/** 统计某员工考勤天数 */
export function summarizeAttendance(
  row: Record<number, AttendanceRow>
): AttendanceStats {
  const s: AttendanceStats = {
    present: 0,
    rest: 0,
    leave: 0,
    trial: 0,
    specialOff: 0,
    regularLeave: 0,
    workDays: 0,
  };
  for (const k of Object.keys(row)) {
    const st = row[Number(k)].status;
    if (st === "—") continue; // 未入/离职不计入任何考勤统计
    if (st === "√") s.present++;
    else if (st === "×") s.rest++;
    else if (st === "△") s.leave++;
    else if (st === "★") s.trial++;
    else if (st === "特") s.specialOff++;
  }
  s.workDays = s.present + s.trial;
  // 扣钱口径：仅「请假△」计为超标的缺勤；特调（特）不扣考勤工资。
  s.regularLeave = s.leave;
  return s;
}

/**
 * 全员汇总：总出勤、总休息、总请假、总试岗（人·天）
 */
export function totalsAcrossEmployees(
  schedule: Record<string, Record<number, CellCode>>,
  override: Record<string, Record<number, AttendanceStatus>>,
  key: string
): AttendanceStats {
  const dates = getDates(key);
  const total: AttendanceStats = {
    present: 0,
    rest: 0,
    leave: 0,
    trial: 0,
    specialOff: 0,
    regularLeave: 0,
    workDays: 0,
  };
  for (const id of Object.keys(schedule)) {
    const row = buildAttendanceRow(schedule[id], override[id], dates);
    const s = summarizeAttendance(row);
    total.present += s.present;
    total.rest += s.rest;
    total.leave += s.leave;
    total.trial += s.trial;
    total.specialOff += s.specialOff;
    total.regularLeave += s.regularLeave;
    total.workDays += s.workDays;
  }
  return total;
}
