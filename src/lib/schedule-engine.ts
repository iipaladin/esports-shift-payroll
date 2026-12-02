/**
 * 排班引擎：根据员工档案、全局设置与已有排班，生成指定月份的排班表。
 *
 * 两类岗位：
 *  - 固定岗（店长 / 保洁 / 厨师）：整月「上班」；店长按调休额度生成调休，保洁/厨师不排休；
 *  - 轮班岗（前台 / 服务员）：**半月固定档** —— 每月分两段（1–15 / 16–月末），
 *    每人整段固定一个班次，避免逐日跳班导致的交接混乱与作息紊乱。
 *
 * 三个不可违反的约束：
 *  1. **只填空白格**：已有排班（无论来自手动、导入还是上次生成）一律不覆盖；
 *  2. **试岗 / 带教跨月连续**：按入职日的绝对天数差计算，而非"当月第几天"；
 *  3. **就业期归一化**：生成后把入职前 / 离职后的格子标为「未入」/「离职」，同样只填空白格。
 *
 * 本模块为纯函数：不读写数据库、不依赖当前时间，输入相同则输出相同，便于回归验证。
 */
import {
  cmpDate,
  dayKey,
  daysInMonth,
  diffDays,
  getDates,
  isServiceDay,
  parseMonthKey,
  restQuotaFor,
  serviceDaySet,
} from "./date";
import { isHoliday } from "./holidays";
import { rotatingGroupOf } from "./constants";
import type {
  CellCode,
  Employee,
  Schedule,
  Settings,
  ShiftCode,
} from "./types";

export interface ScheduleResult {
  schedule: Schedule;
}

export interface ScheduleOptions {
  prevSchedule?: Schedule;
}

type AnyRow = Record<number, CellCode | undefined>;
type GroupKind = "front" | "waiter";
type SlotRole = ShiftCode | "机动";

/* -------------------------------------------------------------------------- */
/* 基础工具                                                                    */
/* -------------------------------------------------------------------------- */

function hashSeed(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function isWeekendDay(key: string, d: number): boolean {
  const wd = new Date(dayKey(key, d) + "T00:00:00").getDay();
  return wd === 0 || wd === 6;
}

function canRestOn(key: string, d: number): boolean {
  const dk = dayKey(key, d);
  return !isWeekendDay(key, d) && !isHoliday(dk);
}

/** 试岗/带教默认天数（与 settings 默认值一致；跨月连续计算） */
const TRIAL_DAYS = 4;
const MENTOR_DAYS = 7;

/** 可排调休的工作日（去掉周末/节假日），返回日序号 */
function restableDays(key: string, days: number[]): number[] {
  return days.filter((d) => canRestOn(key, d));
}

/** 该员工当日是否已被手动/既有排班占用（补空模式用） */
function lockedCode(base: Schedule, id: string, d: number): CellCode | undefined {
  const c = base[id]?.[d];
  return c === undefined ? undefined : c;
}

/**
 * 该员工当日所处阶段：新员工试岗 / 带教 / 正常。
 * 按入职日绝对天数差计算，跨月连续：入职日起连续 4 天试岗，随后 7 天带教。
 */
function phaseOf(
  emp: Employee,
  key: string,
  d: number
): "trial" | "mentor" | "normal" {
  if (!emp.hireDate) return "normal";
  const diff = diffDays(emp.hireDate, dayKey(key, d));
  if (diff < 0) return "normal"; // 入职前，由 normalizeEmploymentPeriods 标「未入」
  if (diff < TRIAL_DAYS) return "trial";
  if (diff < TRIAL_DAYS + MENTOR_DAYS) return "mentor";
  return "normal";
}

/* -------------------------------------------------------------------------- */
/* 固定岗：店长（休4）、保洁/厨师（不休）                                        */
/* -------------------------------------------------------------------------- */

function scheduleFixed(
  employees: Employee[],
  key: string,
  days: number[],
  base: Schedule,
  out: Schedule,
  settings: Settings
): void {
  for (const emp of employees) {
    const cfg = settings.positions[emp.position];
    if (!cfg || cfg.kind !== "fixed") continue;

    const svc = serviceDaySet(key, days, emp.hireDate, emp.leaveDate);
    if (svc.size === 0) continue;

    const restable = restableDays(key, [...svc]);
    const usedRestDays = new Set<number>();
    const row: AnyRow = { ...(out[emp.id] ?? {}) };

    if (cfg.takeRest) {
      const quota = restQuotaFor(key, emp.hireDate, emp.leaveDate);
      const target = Math.min(quota, restable.length);
      let guard = 0;
      let chosen = 0;
      while (chosen < target && guard++ < 500) {
        const d = restable[(hashSeed(emp.id) + chosen * 7 + guard) % restable.length];
        if (!usedRestDays.has(d) && lockedCode(base, emp.id, d) === undefined) {
          usedRestDays.add(d);
          row[d] = "调休";
          chosen++;
        }
      }
    }

    for (const d of days) {
      if (!svc.has(d)) continue;
      const locked = lockedCode(base, emp.id, d);
      if (locked) row[d] = locked;
      else if (row[d] === undefined) row[d] = cfg.fixedShift ?? "上班";
    }
    out[emp.id] = row as Record<number, CellCode>;
  }
}

/* -------------------------------------------------------------------------- */
/* 轮班岗（前台 / 服务员）：半月固定档                                            */
/*                                                                             */
/* - 每月分两段（1–15、16–月末），员工在整段内固定一个班次，不逐日跳变；           */
/* - 段内每天按目标覆盖：前台 早/中/晚 各 1；服务员 晚 2、早 1、中 1、机动 1；      */
/* - 晚班转早/中班的人，在半月切换点（窗口 14–18）安插一天过渡休；                */
/* - 同岗每天最多 1 人调休，过渡休计入本人月度调休额度；                          */
/* - 新员工试岗/带教、未入/离职、手动锁定格保持独立处理。                          */
/* -------------------------------------------------------------------------- */

const ROTATING: ShiftCode[] = ["早", "中", "晚"];
const SWITCH_WINDOW = [14, 15, 16, 17, 18];

/** 满编时各段角色槽（稳定顺序，决定每段谁占哪个角色） */
const BLOCK1_SLOTS: Record<GroupKind, SlotRole[]> = {
  front: ["早", "中", "晚"],
  waiter: ["早", "中", "机动", "晚", "晚"],
};

/**
 * 服务员第二段按第一段槽位序号的轮转映射（晚班仍固定为 2，仅 1 人晚转早需过渡休）：
 * 早->中、中->晚、机动->机动、晚(A)->晚（连续）、晚(B)->早（过渡休）
 */
const WAITER_BLOCK2_BY_SLOT: SlotRole[] = ["中", "晚", "机动", "晚", "早"];

type GroupKind2 = GroupKind;
type _Unused = GroupKind2;

function advanceShift(code: ShiftCode): ShiftCode {
  const i = ROTATING.indexOf(code);
  return ROTATING[(i + 1) % ROTATING.length];
}

function blockOf(d: number): 0 | 1 {
  return d <= 15 ? 0 : 1;
}

function secondSlot(kind: GroupKind, slotIndex: number): SlotRole {
  if (kind === "front") {
    const first = BLOCK1_SLOTS.front[slotIndex] ?? "早";
    return first === "机动" ? "机动" : advanceShift(first);
  }
  return WAITER_BLOCK2_BY_SLOT[slotIndex] ?? "机动";
}

/**
 * 为单个轮班组（前台 / 服务员）排整月班次。
 *
 * 算法步骤：
 *  1. 按姓名稳定排序，确定成员的"标准槽位"归属——与入职日期解耦，保证同月内班次不跳动；
 *  2. 逐段（1–15 / 16–月末）分配槽位：整段在职的老员工占标准槽（前台早/中/晚，服务员早/中/机动/晚/晚），
 *     当月新入职或月中离职者优先承接机动槽，避免挤占老员工的固定班次；
 *  3. 段内按员工在职日填充班次；机动槽仅在固定角色缺席（调休/带教）时按「晚 > 早 > 中」优先顶替；
 *  4. 第一段晚班、第二段转早/中的员工，在 14–18 号窗口错峰安排一天调休，作为"晚转白"过渡；
 *  5. 全流程只写空白格，人工已排的班次一律保留（自动排班永不覆盖手动结果）。
 */
function scheduleRotatingGroup(
  kind: GroupKind,
  employees: Employee[],
  key: string,
  days: number[],
  base: Schedule,
  out: Schedule,
  _options: ScheduleOptions
): void {
  const { year, month } = parseMonthKey(key);
  const groupName = kind === "front" ? "前台" : "服务员";
  // 规范顺序：按姓名稳定排序，决定标准槽位归属（不受入职日期影响）。
  const members = employees
    .filter((e) => rotatingGroupOf(e.position) === groupName && e.active)
    .sort((a, b) => a.name.localeCompare(b.name, "zh"));
  if (members.length === 0) return;

  const serviceMap = new Map<string, Set<number>>();
  members.forEach((emp) => {
    serviceMap.set(emp.id, serviceDaySet(key, days, emp.hireDate, emp.leaveDate));
  });

  /** 某人在指定段是否整段在职（用于判定标准槽归属） */
  const servesWholeBlock = (id: string, block: 0 | 1): boolean => {
    const [lo, hi] = block === 0 ? [1, 15] : [16, days.length];
    const svc = serviceMap.get(id) ?? new Set<number>();
    for (let d = lo; d <= hi; d++) if (!svc.has(d)) return false;
    return true;
  };

  // 每段槽位分配。
  // 标准槽（早/中/晚/晚）优先给整段在职的老员工；机动槽优先留给当月新入职/月中入离职者，
  // 避免新员工占用固定班次把老员工挤去顶班。
  const roleOf = new Map<string, [SlotRole | null, SlotRole | null]>();
  members.forEach((m) => roleOf.set(m.id, [null, null]));
  const slotIndexOf = new Map<string, [number, number]>();
  members.forEach((m) => slotIndexOf.set(m.id, [-1, -1]));

  /** 该员工是否在当月 1 号及之前入职（用于区分老员工 / 当月新员工） */
  const isNewThisMonth = (m: Employee): boolean => {
    if (!m.hireDate) return false;
    const [hy, hm] = m.hireDate.split("-").map(Number);
    return hy === year && hm === month;
  };

  const assignBlockSlots = (block: 0 | 1): void => {
    const [lo, hi] = block === 0 ? [1, 15] : [16, days.length];
    const inBlock = members.filter((m) =>
      [...(serviceMap.get(m.id) ?? [])].some((d) => d >= lo && d <= hi)
    );
    // 整段在职者：老员工在前；部分段在职 / 当月新人排在后面（优先承接机动槽）
    const full = inBlock
      .filter((m) => servesWholeBlock(m.id, block))
      .sort(
        (a, b) =>
          Number(isNewThisMonth(a)) - Number(isNewThisMonth(b)) ||
          a.name.localeCompare(b.name, "zh")
      );
    const partial = inBlock
      .filter((m) => !servesWholeBlock(m.id, block))
      .sort((a, b) => a.name.localeCompare(b.name, "zh"));
    const ordered = [...full, ...partial];

    // 槽位分配：当月新员工优先承接「机动（备班）」槽，老员工占满 早/中/晚/晚 固定岗；
    // 人员多于固定岗时，余下老员工再按机动处理。
    const stdSlots = BLOCK1_SLOTS[kind];
    if (kind === "waiter") {
      // 服务员：把新员工排到机动槽位（slots 中「机动」的位置），其余按顺序占标准槽
      const flexIdx = stdSlots.indexOf("机动");
      const newbies = ordered.filter((m) => isNewThisMonth(m));
      const vets = ordered.filter((m) => !isNewThisMonth(m));
      const usedIndex = new Set<number>();
      const assignRole = (emp: Employee, slotIndex: number): void => {
        const pair = roleOf.get(emp.id)!;
        const idxPair = slotIndexOf.get(emp.id)!;
        idxPair[block] = slotIndex;
        pair[block] = stdSlots[slotIndex] ?? "机动";
        usedIndex.add(slotIndex);
      };
      // 新员工优先占机动槽
      let cursor = flexIdx >= 0 ? flexIdx : stdSlots.length;
      for (const nb of newbies) {
        if (cursor < stdSlots.length) {
          assignRole(nb, cursor);
          // 若有多个新人，机动槽满后取其它未用槽
          cursor = stdSlots.findIndex((_, i) => !usedIndex.has(i));
        } else {
          assignRole(nb, cursor);
          cursor++;
        }
      }
      // 老员工依次占未使用的槽位
      let vi = 0;
      for (const vet of vets) {
        while (vi < stdSlots.length && usedIndex.has(vi)) vi++;
        const idx = vi < stdSlots.length ? vi : stdSlots.length;
        assignRole(vet, idx);
        vi++;
      }
    } else {
      // 前台无机动槽，直接按顺序占槽
      ordered.forEach((emp, slotIndex) => {
        const pair = roleOf.get(emp.id)!;
        const idxPair = slotIndexOf.get(emp.id)!;
        idxPair[block] = slotIndex;
        pair[block] = stdSlots[slotIndex] ?? "机动";
      });
    }
  };

  // 第一段
  assignBlockSlots(0);
  // 第二段：第一段也在职者按第一段槽位映射；仅第二段在职者（月中入职）占剩余槽
  {
    const [lo, hi] = [16, days.length];
    const inBlock2 = members.filter((m) =>
      [...(serviceMap.get(m.id) ?? [])].some((d) => d >= lo && d <= hi)
    );
    const carried = inBlock2.filter((m) => roleOf.get(m.id)?.[0] !== null);
    const onlySecond = inBlock2
      .filter((m) => roleOf.get(m.id)?.[0] === null)
      .sort((a, b) => a.name.localeCompare(b.name, "zh"));
    carried.forEach((emp) => {
      const pair = roleOf.get(emp.id)!;
      const firstSlot = slotIndexOf.get(emp.id)?.[0] ?? -1;
      pair[1] = firstSlot >= 0 ? secondSlot(kind, firstSlot) : "机动";
    });
    // 月中入职者取未被占用的标准槽，否则机动
    const usedSlots = new Set<SlotRole>(
      carried.map((m) => roleOf.get(m.id)![1]!)
    );
    onlySecond.forEach((emp) => {
      const pair = roleOf.get(emp.id)!;
      const freeStandard = BLOCK1_SLOTS[kind].find(
        (s) => s !== "机动" && ![...usedSlots].includes(s)
      );
      const role: SlotRole = freeStandard ?? "机动";
      pair[1] = role;
      if (role !== "机动") usedSlots.add(role);
    });
  }

  // 调休（含晚转白过渡休）
  const restDayOf = planRests(kind, members, roleOf, serviceMap, key, base);

  // 逐日落格
  for (const d of days) {
    const active = members.filter((w) =>
      (serviceMap.get(w.id) ?? new Set()).has(d)
    );
    if (active.length === 0) continue;

    const b = blockOf(d);
    const assigned = new Map<string, ShiftCode>();

    // 1) 固定角色落位：每人整段固定班次，不串岗（手动锁定格优先）。
    //    服务员第 5 人「机动」默认上中班（备班），仅在固定角色当天缺人时才顶替。
    for (const w of active) {
      const lk = lockedCode(base, w.id, d);
      if (lk === "早" || lk === "中" || lk === "晚") {
        assigned.set(w.id, lk);
        continue;
      }
      if (restDayOf.get(w.id)?.has(d)) continue;
      if (phaseOf(w, key, d) !== "normal") continue; // 试岗/带教单独处理
      const role = roleOf.get(w.id)?.[b];
      if (role === "早" || role === "中" || role === "晚") {
        assigned.set(w.id, role);
      } else if (role === "机动") {
        assigned.set(w.id, "中"); // 备班默认中班
      }
    }

    // 2) 机动（备班）补缺口：仅当固定角色当天无人（调休/新人带教）时顶替，晚>早>中
    for (const sh of ["晚", "早", "中"] as ShiftCode[]) {
      const have = [...assigned.values()].filter((v) => v === sh).length;
      if (have >= roleTargetCount(kind, sh)) continue;
      // 找当天默认中班、可被调走的备班（机动角色）
      const cover = active.find(
        (w) =>
          roleOf.get(w.id)?.[b] === "机动" &&
          !restDayOf.get(w.id)?.has(d) &&
          phaseOf(w, key, d) === "normal" &&
          !lockedCode(base, w.id, d)
      );
      if (cover) assigned.set(cover.id, sh);
    }

    // 写入
    for (const w of active) {
      const row: AnyRow = { ...(out[w.id] ?? {}) };
      const lk = lockedCode(base, w.id, d);
      if (lk) {
        row[d] = lk;
      } else if (restDayOf.get(w.id)?.has(d)) {
        row[d] = "调休";
      } else {
        const ph = phaseOf(w, key, d);
        if (ph === "trial") row[d] = "试岗";
        else if (ph === "mentor") row[d] = "中";
        else row[d] = assigned.get(w.id) ?? "早";
      }
      out[w.id] = row as Record<number, CellCode>;
    }
  }
}

/** 满编时某班次目标人数（服务员晚2/早1/中1；前台各1） */
function roleTargetCount(kind: GroupKind, sh: ShiftCode): number {
  if (kind === "front") return 1;
  if (sh === "晚") return 2;
  return 1;
}

/** 安排调休：晚转白过渡休优先，再补足月度额度；同岗每天最多 1 人 */
function planRests(
  kind: GroupKind,
  members: Employee[],
  roleOf: Map<string, [SlotRole | null, SlotRole | null]>,
  serviceMap: Map<string, Set<number>>,
  key: string,
  base: Schedule
): Map<string, Set<number>> {
  const groupUsed = new Set<number>();
  const restDayOf = new Map<string, Set<number>>();

  // 1) 过渡休：第一段晚班、第二段转早/中
  members.forEach((emp, order) => {
    const pair = roleOf.get(emp.id);
    if (!pair) return;
    const first = pair[0];
    const second = pair[1];
    if (first !== "晚" || (second !== "早" && second !== "中")) return;
    const day = pickTransitionDay(emp, serviceMap, key, groupUsed, order, base);
    if (day !== null) groupUsed.add(day);
    restDayOf.set(emp.id, day !== null ? new Set([day]) : new Set());
  });

  // 2) 补足月度调休额度
  for (const emp of members) {
    const svc = serviceMap.get(emp.id) ?? new Set<number>();
    const mine = restDayOf.get(emp.id) ?? new Set<number>();
    restDayOf.set(emp.id, mine);
    if (svc.size === 0) continue;

    const quota = restQuotaFor(key, emp.hireDate, emp.leaveDate);
    const normalPool = restableDays(key, [...svc]).filter(
      (d) =>
        phaseOf(emp, key, d) === "normal" &&
        lockedCode(base, emp.id, d) === undefined
    );
    const pool = normalPool.length > 0 ? normalPool : restableDays(key, [...svc]);
    let guard = 0;
    while (mine.size < Math.min(quota, pool.length) && guard++ < 500) {
      const d = pool[(hashSeed(emp.id) + mine.size * 7 + guard) % pool.length];
      if (!groupUsed.has(d)) {
        groupUsed.add(d);
        mine.add(d);
      }
    }
  }

  void kind;
  return restDayOf;
}

/** 在 14–18 窗口内为晚转白者选一天过渡休（工作日、同岗不撞休），按序号错峰 */
function pickTransitionDay(
  emp: Employee,
  serviceMap: Map<string, Set<number>>,
  key: string,
  groupUsed: Set<number>,
  order: number,
  base: Schedule
): number | null {
  const svc = serviceMap.get(emp.id) ?? new Set<number>();
  const shift = order % SWITCH_WINDOW.length;
  const rotated = [...SWITCH_WINDOW.slice(shift), ...SWITCH_WINDOW.slice(0, shift)];
  for (const d of rotated) {
    if (!svc.has(d)) continue;
    if (groupUsed.has(d)) continue;
    if (phaseOf(emp, key, d) !== "normal") continue;
    if (!canRestOn(key, d)) continue;
    if (lockedCode(base, emp.id, d) !== undefined) continue;
    return d;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* 主入口                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * 自动排班。
 * - 不传 base：整月全新生成
 * - 传入 base（自动补空）：已有格子一律保留，只填空白
 */
export function generateSchedule(
  employees: Employee[],
  key: string,
  settings: Settings,
  options: ScheduleOptions = {},
  base?: Schedule
): ScheduleResult {
  const days = getDates(key);
  const activeEmployees = employees.filter((e) => e.active);
  const existing: Schedule = base ?? {};
  const out: Schedule = {};

  scheduleFixed(activeEmployees, key, days, existing, out, settings);
  scheduleRotatingGroup("front", activeEmployees, key, days, existing, out, options);
  scheduleRotatingGroup("waiter", activeEmployees, key, days, existing, out, options);

  // base 中存在但不在当前花名册的手动排班原样保留
  for (const id of Object.keys(existing)) {
    if (!out[id]) out[id] = { ...existing[id] };
  }

  // 按入职/离职日期把非在职时段的空白格标为「未入」「离职」（已有内容一律保留）
  normalizeEmploymentPeriods(employees, key, days, out);

  return { schedule: out };
}

/**
 * 根据入职/离职日期把非在职时段的「空白格」标为「未入」或「离职」。
 * 已有内容的格子一律保留（手动排班优先，离职员工的历史/当月排班不会被自动抹掉）。
 */
function normalizeEmploymentPeriods(
  employees: Employee[],
  key: string,
  days: number[],
  out: Schedule
): void {
  for (const emp of employees) {
    const row: AnyRow = { ...(out[emp.id] ?? {}) };
    for (const d of days) {
      if (isServiceDay(key, d, emp.hireDate, emp.leaveDate)) continue;
      if (row[d] !== undefined) continue; // 保留手动/已有排班
      const dk = dayKey(key, d);
      if (emp.leaveDate && cmpDate(dk, emp.leaveDate) > 0) {
        row[d] = "离职";
      } else {
        row[d] = "未入";
      }
    }
    out[emp.id] = row as Record<number, CellCode>;
  }
}

/* -------------------------------------------------------------------------- */
/* 覆盖情况（供页面预警）                                                       */
/* -------------------------------------------------------------------------- */

export interface Coverage {
  dayIndex: number;
  early: number;
  middle: number;
  night: number;
}

const IGNORE_COVERAGE = new Set<CellCode>(["未入", "离职"]);

export function coverageByDay(
  employees: Employee[],
  schedule: Schedule,
  days: number[],
  _settings?: Settings
): Coverage[] {
  return days.map((d) => {
    let early = 0;
    let middle = 0;
    let night = 0;
    for (const emp of employees) {
      const c = schedule[emp.id]?.[d];
      if (!c || IGNORE_COVERAGE.has(c)) continue;
      if (c === "早" || c === "前台早") early++;
      else if (c === "中") middle++;
      else if (c === "晚") night++;
    }
    return { dayIndex: d, early, middle, night };
  });
}

export interface FrontMorning {
  dayIndex: number;
  count: number;
}

export function frontMorningCoverageByDay(
  employees: Employee[],
  schedule: Schedule,
  days: number[]
): FrontMorning[] {
  const front = employees.filter((e) => e.position === "前台");
  return days.map((d) => {
    let count = 0;
    for (const emp of front) {
      const c = schedule[emp.id]?.[d];
      if (!c || IGNORE_COVERAGE.has(c)) continue;
      if (c === "早" || c === "前台早") count++;
    }
    return { dayIndex: d, count };
  });
}

export { daysInMonth };
