// 纯函数日期工具，不依赖客户端状态

/** 当月键 YYYY-MM */
export function monthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/** 解析 YYYY-MM */
export function parseMonthKey(key: string): { year: number; month: number } {
  const [y, m] = key.split("-").map(Number);
  return { year: y, month: m };
}

/** 由月份键得到该月 Date（月内任意一天） */
export function monthKeyToDate(key: string): Date {
  const { year, month } = parseMonthKey(key);
  return new Date(year, month - 1, 1);
}

/** 当月天数 */
export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** 当月日期数组（1..n） */
export function getDates(key: string): number[] {
  const { year, month } = parseMonthKey(key);
  const n = daysInMonth(year, month);
  return Array.from({ length: n }, (_, i) => i + 1);
}

const WD = ["日", "一", "二", "三", "四", "五", "六"];

/** 某天星期（中文单字） */
export function weekdayName(key: string, day: number): string {
  const { year, month } = parseMonthKey(key);
  return WD[new Date(year, month - 1, day).getDay()];
}

/** 是否周末（周六/周日） */
export function isWeekend(key: string, day: number): boolean {
  const { year, month } = parseMonthKey(key);
  const d = new Date(year, month - 1, day).getDay();
  return d === 0 || d === 6;
}

export function todayKey(): string {
  return monthKey(new Date());
}

/** 格式化日期为 YYYY-MM-DD */
export function fmtDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** 友好月份标题，如 2026年9月 */
export function monthTitle(key: string): string {
  const { year, month } = parseMonthKey(key);
  return `${year}年${month}月`;
}

/** 由月份键与日序号拼出 YYYY-MM-DD */
export function dayKey(key: string, day: number): string {
  const { year, month } = parseMonthKey(key);
  return `${key}-${String(day).padStart(2, "0")}`;
}

/** 月份键偏移 n 个月（n 可为负），返回新月键 */
export function shiftMonth(key: string, n: number): string {
  const { year, month } = parseMonthKey(key);
  const d = new Date(year, month - 1 + n, 1);
  return monthKey(d);
}

/**
 * 计算两个 YYYY-MM-DD 日期相差的整天数（b - a）。
 */
export function diffDays(a: string, b: string): number {
  const da = new Date(a + "T00:00:00").getTime();
  const db = new Date(b + "T00:00:00").getTime();
  return Math.round((db - da) / 86400000);
}

/** 比较 YYYY-MM-DD 大小：a<b -> -1, a==b -> 0, a>b -> 1 */
export function cmpDate(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function normalizeDate(d: string | null | undefined): string | null {
  if (!d) return null;
  return d;
}

/** 给定月份内，某员工实际在职自然日数（含入职当天、含离职当天） */
export function serviceNaturalDays(
  key: string,
  hireDate: string | null | undefined,
  leaveDate: string | null | undefined
): number {
  const hd = normalizeDate(hireDate);
  const ld = normalizeDate(leaveDate);
  const { year, month } = parseMonthKey(key);
  const monthStart = `${key}-01`;
  const monthEnd = `${key}-${String(daysInMonth(year, month)).padStart(2, "0")}`;

  const start = hd && cmpDate(hd, monthStart) > 0 ? hd : monthStart;
  const end = ld && cmpDate(ld, monthEnd) < 0 ? ld : monthEnd;

  if (cmpDate(start, end) > 0) return 0;
  return diffDays(start, end) + 1;
}

/** 给定月份内，某员工是否在某一天在职（含入职当天、含离职当天） */
export function isServiceDay(
  key: string,
  day: number,
  hireDate: string | null | undefined,
  leaveDate: string | null | undefined
): boolean {
  const hd = normalizeDate(hireDate);
  const ld = normalizeDate(leaveDate);
  const d = dayKey(key, day);
  if (hd && cmpDate(d, hd) < 0) return false;
  if (ld && cmpDate(d, ld) > 0) return false;
  return true;
}

/** 该月轮班岗休假额度（按在职自然日比例，向下取整，最少 0） */
export function restQuotaFor(
  key: string,
  hireDate: string | null | undefined,
  leaveDate: string | null | undefined,
  baseQuota = 4
): number {
  const { year, month } = parseMonthKey(key);
  const totalDays = daysInMonth(year, month);
  const natural = serviceNaturalDays(key, hireDate, leaveDate);
  if (natural <= 0) return 0;
  return Math.max(0, Math.floor((baseQuota * natural) / totalDays));
}

/** 该员工当月的在职日集合 */
export function serviceDaySet(
  key: string,
  days: number[],
  hireDate: string | null | undefined,
  leaveDate: string | null | undefined
): Set<number> {
  return new Set(days.filter((d) => isServiceDay(key, d, hireDate, leaveDate)));
}
