"use client";

import * as React from "react";
import { DEFAULT_SETTINGS } from "./constants";
import type {
  AttendanceExtra,
  AttendanceStatus,
  CellCode,
  Employee,
  MonthData,
  PayrollEntry,
  Settings,
} from "./types";
import { cmpDate, dayKey, getDates, isServiceDay, monthKey } from "./date";
import type { PayrollRowComputed } from "./payroll-engine";

const emptyMonth = (): MonthData => ({
  schedule: {},
  attendanceOverride: {},
  attendanceExtra: {},
  payroll: {},
});

/** 当前月份的界面缓存 key（localStorage 只存 UI 状态，不再是数据源） */
const UI_MONTH_KEY = "yg_ui_current_month";

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `请求失败(${res.status})`);
  }
  return (await res.json()) as T;
}

/**
 * 展示层归一化（纯内存，不落库）：三段式日期口径。
 * 1. 入职日期之前：强制显示「未入」，覆盖库中任何已有数据；
 * 2. 离职日期之后（不含离职当天）：强制显示「离职」，覆盖库中已有数据（含请假/班次，不论来源）；
 * 3. 入职日~离职日之间（含两端）：不动任何已有格（保护手动排班，配合排班页全格可编辑）。
 * 数据库已有历史数据在读取时不被改写；考勤/工资推导同样基于归一化后的数据，非在职日不计出勤。
 */
export function normalizeForView(
  data: MonthData,
  employees: Employee[],
  key: string
): MonthData {
  const days = getDates(key);
  const sched = { ...data.schedule };
  let changed = false;
  for (const emp of employees) {
    let rowChanged = false;
    const row = { ...(sched[emp.id] ?? {}) };
    for (const d of days) {
      if (isServiceDay(key, d, emp.hireDate, emp.leaveDate)) continue; // 在职区间：不动
      const dk = dayKey(key, d);
      const mark: CellCode =
        emp.leaveDate && cmpDate(dk, emp.leaveDate) > 0 ? "离职" : "未入";
      if (row[d] === mark) continue; // 已是目标标记，避免无谓复制
      row[d] = mark; // 非在职日：强制覆盖为「未入/离职」
      rowChanged = true;
    }
    if (rowChanged) {
      sched[emp.id] = row;
      changed = true;
    }
  }
  return changed ? { ...data, schedule: sched } : data;
}

interface StoreContextValue {
  hydrated: boolean;
  employees: Employee[];
  settings: Settings;
  currentMonth: string;
  monthData: MonthData;
  /** 已加载过的月份数据缓存（月键 -> 数据），供跨月连贯参考 */
  monthsMap: Record<string, MonthData>;
  /** 法定节假日 dateKey 集合（全局，来自 holiday_defs 表） */
  holidays: ReadonlySet<string>;
  setMonth: (key: string) => void;
  refreshHolidays: () => Promise<void>;
  addEmployee: (e: Omit<Employee, "id">) => void;
  updateEmployee: (id: string, patch: Partial<Employee>) => void;
  setCell: (employeeId: string, day: number, code: CellCode) => void;
  clearCell: (employeeId: string, day: number) => void;
  setMonthSchedule: (sched: MonthData["schedule"]) => void;
  /** 手动点击「保存」：把当前整月排班写入数据库并刷新保存时间 */
  saveMonthData: () => void;
  /** 清除当月排班（只清排班，保留考勤补充与工资数据） */
  clearMonthSchedule: () => void;
  setAttendanceOverride: (
    employeeId: string,
    day: number,
    status: AttendanceStatus
  ) => void;
  resetAttendanceOverrides: () => void;
  setAttendanceExtra: (employeeId: string, extra: Partial<AttendanceExtra>) => void;
  setPayrollEntry: (employeeId: string, entry: Partial<PayrollEntry>) => void;
  /** 把当前计算出的整月工资表快照保存到数据库 payroll 表 */
  savePayrollRows: (rows: PayrollRowComputed[]) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  /** 从数据库重新加载全部数据（数据库是唯一数据源，不做本地清空） */
  resetAll: () => void;
}

const StoreContext = React.createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = React.useState(false);
  const [employees, setEmployees] = React.useState<Employee[]>([]);
  const [settings, setSettings] = React.useState<Settings>(DEFAULT_SETTINGS);
  const [currentMonth, setCurrentMonthState] = React.useState<string>("");
  const [monthData, setMonthData] = React.useState<MonthData>(emptyMonth());
  const [monthsMap, setMonthsMap] = React.useState<Record<string, MonthData>>({});
  const [holidays, setHolidays] = React.useState<ReadonlySet<string>>(new Set());

  // 最新状态引用（供异步回调使用，避免闭包过期）
  const employeesRef = React.useRef(employees);
  employeesRef.current = employees;
  const settingsRef = React.useRef(settings);
  settingsRef.current = settings;
  const monthRef = React.useRef(currentMonth);
  monthRef.current = currentMonth;
  const monthDataRef = React.useRef(monthData);
  monthDataRef.current = monthData;

  const loadMonth = React.useCallback(
    async (key: string, emps?: Employee[]): Promise<MonthData> => {
      const bundle = await apiJson<{
        schedule: MonthData["schedule"];
        attendanceOverride: MonthData["attendanceOverride"];
        attendanceExtra: MonthData["attendanceExtra"];
        payroll: MonthData["payroll"];
        savedAt?: number;
      }>(`/api/month?ym=${encodeURIComponent(key)}`);
      const data: MonthData = {
        schedule: bundle.schedule ?? {},
        attendanceOverride: bundle.attendanceOverride ?? {},
        attendanceExtra: bundle.attendanceExtra ?? {},
        payroll: bundle.payroll ?? {},
        savedAt: bundle.savedAt,
      };
      return normalizeForView(data, emps ?? employeesRef.current, key);
    },
    []
  );

  const bootstrap = React.useCallback(async () => {
    const {
      employees: emps,
      settings: sets,
      scheduleMonths,
      holidays: hols,
    } = await apiJson<{
      employees: Employee[];
      settings: Settings;
      scheduleMonths?: string[];
      holidays?: Record<string, string>;
    }>("/api/bootstrap");
    // 默认定位：优先用户上次选中的月份（localStorage）；否则当前月有排班数据用当前月，
    // 都没有则用库里最近的数据月（保证打开即见数据）
    let storedKey: string | null = null;
    try {
      storedKey = localStorage.getItem(UI_MONTH_KEY);
    } catch {
      /* localStorage 不可用时忽略 */
    }
    const nowKey = monthKey(new Date());
    let key = nowKey;
    if (storedKey && /^\d{4}-\d{2}$/.test(storedKey)) {
      key = storedKey;
    } else if (
      scheduleMonths &&
      scheduleMonths.length > 0 &&
      !scheduleMonths.includes(nowKey)
    ) {
      key = scheduleMonths[0];
    }
    const data = await loadMonth(key, emps);
    setEmployees(emps);
    setSettings(sets);
    setHolidays(new Set(Object.keys(hols ?? {})));
    setCurrentMonthState(key);
    setMonthData(data);
    setMonthsMap({ [key]: data });
    setHydrated(true);
  }, [loadMonth]);

  React.useEffect(() => {
    bootstrap().catch((e) => {
      console.error("[store] 初始化加载失败:", e);
      // 失败也结束 hydrated，让页面渲染错误提示而非永久白屏
      setHydrated(true);
    });
  }, [bootstrap]);

  /** 写失败兜底：重新拉取当月数据，避免界面与库不一致 */
  const recoverMonth = React.useCallback(() => {
    const key = monthRef.current;
    if (!key) return;
    loadMonth(key)
      .then((data) => {
        setMonthData(data);
        setMonthsMap((mm) => ({ ...mm, [key]: data }));
      })
      .catch(() => {});
  }, [loadMonth]);

  const setMonth = React.useCallback(
    (key: string) => {
      setCurrentMonthState(key);
      try {
        localStorage.setItem(UI_MONTH_KEY, key);
      } catch {
        /* ignore */
      }
      const cached = monthsMap[key];
      if (cached) {
        setMonthData(cached);
        return;
      }
      loadMonth(key)
        .then((data) => {
          setMonthData(data);
          setMonthsMap((mm) => ({ ...mm, [key]: data }));
        })
        .catch((e) => console.error("[store] 加载月份失败:", e));
    },
    [loadMonth, monthsMap]
  );

  /** 本地乐观更新（内存态），持久化由具体方法里的 API 调用完成 */
  const updateLocal = React.useCallback(
    (fn: (d: MonthData) => MonthData) => {
      setMonthData((prev) => {
        const next = fn(prev);
        setMonthsMap((mm) => ({ ...mm, [monthRef.current]: next }));
        return next;
      });
    },
    []
  );

  const value: StoreContextValue = {
    hydrated,
    employees,
    settings,
    currentMonth,
    monthData,
    monthsMap,
    holidays,
    setMonth,
    refreshHolidays: async () => {
      try {
        const res = await fetch("/api/holidays");
        const d = (await res.json()) as { holidays?: Record<string, string> };
        setHolidays(new Set(Object.keys(d?.holidays ?? {})));
      } catch {
        /* 静默失败，忽略 */
      }
    },

    addEmployee: (e) => {
      apiJson<{ employee: Employee }>("/api/employees", {
        method: "POST",
        body: JSON.stringify(e),
      })
        .then(({ employee }) => {
          const nextEmployees = [...employeesRef.current, employee];
          setEmployees(nextEmployees);
          // 展示层归一化（只填空白格）：让新员工在已加载月份立即显示「未入」标记
          setMonthsMap((mm) => {
            const nextMap: Record<string, MonthData> = { ...mm };
            for (const mk of Object.keys(nextMap)) {
              nextMap[mk] = normalizeForView(nextMap[mk], nextEmployees, mk);
            }
            if (monthRef.current && nextMap[monthRef.current]) {
              setMonthData(nextMap[monthRef.current]);
            }
            return nextMap;
          });
        })
        .catch((err) => console.error("[store] 新增员工失败:", err));
    },

    updateEmployee: (id, patch) => {
      apiJson<{ employee: Employee }>(`/api/employees/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify(patch),
      })
        .then(({ employee }) => {
          const nextEmployees = employeesRef.current.map((e) =>
            e.id === id ? employee : e
          );
          setEmployees(nextEmployees);
          // 入职/离职日期变更会影响所有已加载月份的展示与考勤口径：
          // 丢弃陈旧缓存，从服务器重拉各月份数据包（含最新的排班/考勤/工资）。
          const affectsEmployment =
            Object.prototype.hasOwnProperty.call(patch, "hireDate") ||
            Object.prototype.hasOwnProperty.call(patch, "leaveDate");
          if (affectsEmployment) {
            setMonthsMap((mm) => {
              const keys = Object.keys(mm);
              if (keys.length > 0) {
                Promise.all(
                  keys.map((mk) =>
                    loadMonth(mk, nextEmployees).then(
                      (data) => [mk, data] as const
                    )
                  )
                )
                  .then((entries) => {
                    setMonthsMap((prev) => {
                      const next: Record<string, MonthData> = { ...prev };
                      for (const [mk, data] of entries) next[mk] = data;
                      return next;
                    });
                    const cur = monthRef.current;
                    const hit = entries.find(([mk]) => mk === cur);
                    if (hit) setMonthData(hit[1]);
                  })
                  .catch((e) =>
                    console.error("[store] 重拉月份数据失败:", e)
                  );
              }
              return mm; // 先原样返回，异步重拉完成后统一替换
            });
          }
        })
        .catch((err) => console.error("[store] 更新员工失败:", err));
    },

    setCell: (employeeId, day, code) => {
      updateLocal((d) => ({
        ...d,
        schedule: {
          ...d.schedule,
          [employeeId]: { ...(d.schedule[employeeId] ?? {}), [day]: code },
        },
      }));
      apiJson("/api/schedule", {
        method: "PUT",
        body: JSON.stringify({ ym: monthRef.current, empId: employeeId, day, code }),
      }).catch((e) => {
        console.error("[store] 保存班次失败:", e);
        recoverMonth();
      });
    },

    clearCell: (employeeId, day) => {
      updateLocal((d) => {
        const row = { ...(d.schedule[employeeId] ?? {}) };
        delete row[day];
        return { ...d, schedule: { ...d.schedule, [employeeId]: row } };
      });
      apiJson("/api/schedule", {
        method: "PUT",
        body: JSON.stringify({
          ym: monthRef.current,
          empId: employeeId,
          day,
          code: null,
        }),
      }).catch((e) => {
        console.error("[store] 清除班次失败:", e);
        recoverMonth();
      });
    },

    setMonthSchedule: (sched) => {
      updateLocal((d) => ({ ...d, schedule: sched }));
    },

    saveMonthData: () => {
      const key = monthRef.current;
      const sched = monthDataRef.current.schedule;
      const savedAt = Date.now();
      updateLocal((d) => ({ ...d, savedAt }));
      apiJson("/api/schedule", {
        method: "POST",
        body: JSON.stringify({ ym: key, schedule: sched, source: "manual" }),
      })
        .then(() => {
          // 保存成功后重拉当月权威数据，工资表/考勤页的推导随之自动刷新
          loadMonth(key)
            .then((data) => {
              setMonthData(data);
              setMonthsMap((mm) => ({ ...mm, [key]: data }));
            })
            .catch(() => {});
        })
        .catch((e) => {
          console.error("[store] 保存排班失败:", e);
          recoverMonth();
        });
    },

    clearMonthSchedule: () => {
      const key = monthRef.current;
      const savedAt = Date.now();
      updateLocal((d) => ({ ...d, schedule: {}, savedAt }));
      apiJson("/api/schedule", {
        method: "POST",
        body: JSON.stringify({ ym: key, schedule: {}, source: "manual" }),
      }).catch((e) => {
        console.error("[store] 清除排班失败:", e);
        recoverMonth();
      });
    },

    setAttendanceOverride: (employeeId, day, status) => {
      const nextOverrides = {
        ...(monthDataRef.current.attendanceOverride[employeeId] ?? {}),
        [day]: status,
      };
      updateLocal((d) => ({
        ...d,
        attendanceOverride: {
          ...d.attendanceOverride,
          [employeeId]: nextOverrides,
        },
      }));
      apiJson("/api/attendance", {
        method: "PUT",
        body: JSON.stringify({
          ym: monthRef.current,
          empId: employeeId,
          overrides: nextOverrides,
        }),
      }).catch((e) => {
        console.error("[store] 保存考勤覆盖失败:", e);
        recoverMonth();
      });
    },

    resetAttendanceOverrides: () => {
      const key = monthRef.current;
      updateLocal((d) => ({ ...d, attendanceOverride: {} }));
      apiJson(`/api/attendance?ym=${encodeURIComponent(key)}`, {
        method: "DELETE",
      }).catch((e) => {
        console.error("[store] 清除考勤覆盖失败:", e);
        recoverMonth();
      });
    },

    setAttendanceExtra: (employeeId, extra) => {
      updateLocal((d) => {
        const baseExtra: AttendanceExtra = {
          overtimeHours: 0,
          deduction: 0,
          note: "",
        };
        return {
          ...d,
          attendanceExtra: {
            ...d.attendanceExtra,
            [employeeId]: {
              ...baseExtra,
              ...(d.attendanceExtra[employeeId] ?? {}),
              ...extra,
            },
          },
        };
      });
      apiJson("/api/attendance", {
        method: "PUT",
        body: JSON.stringify({ ym: monthRef.current, empId: employeeId, ...extra }),
      }).catch((e) => {
        console.error("[store] 保存考勤补充失败:", e);
        recoverMonth();
      });
    },

    setPayrollEntry: (employeeId, entry) => {
      updateLocal((d) => {
        const baseEntry: PayrollEntry = {
          recharge: 0,
          overtimeHours: 0,
          nightAllowance: 0,
          managerAllowance: 0,
          performanceAdjust: 0,
          mealBonus: 0,
          excellenceBonus: 0,
          deduction: 0,
          note: "",
        };
        return {
          ...d,
          payroll: {
            ...d.payroll,
            [employeeId]: {
              ...baseEntry,
              ...(d.payroll[employeeId] ?? {}),
              ...entry,
            },
          },
        };
      });
      apiJson("/api/payroll", {
        method: "PUT",
        body: JSON.stringify({ ym: monthRef.current, empId: employeeId, ...entry }),
      }).catch((e) => {
        console.error("[store] 保存工资条目失败:", e);
        recoverMonth();
      });
    },

    savePayrollRows: (rows) => {
      const payload = rows.map((r) => ({
        empId: r.employee.id,
        basePay: r.baseSalary,
        fullAttBonus: r.attendanceWage,
        perfPay: r.performance,
        trialPay: r.trialDays * settingsRef.current.trialDailyWage,
        rechargeAmount: r.recharge,
        commission: r.commission,
        overtimePay: r.overtimePay,
        nightSubsidy: r.nightAllowance,
        holidayPay: r.holidayPay,
        manageSubsidy: r.managerAllowance,
        deduction: r.deduction,
        grossPay: r.grossBeforeDeduction,
        remark: {
          attendanceWage: r.attendanceWage,
          mealBonus: r.mealBonus,
          excellenceBonus: r.excellenceBonus,
          performanceAdjust: r.performanceAdjust,
          netPay: r.netPay,
          attendanceDays: r.attendanceDays,
          holidayDays: r.holidayDays,
          holidayPay: r.holidayPay,
          nightCount: r.nightCount,
          overtimeHours: r.overtimeHours,
          note: r.note,
        },
      }));
      apiJson("/api/payroll", {
        method: "POST",
        body: JSON.stringify({ ym: monthRef.current, rows: payload }),
      }).catch((e) => console.error("[store] 保存工资表失败:", e));
    },

    updateSettings: (patch) => {
      const next = { ...settingsRef.current, ...patch };
      setSettings(next);
      apiJson("/api/settings", {
        method: "PUT",
        body: JSON.stringify({ settings: next }),
      }).catch((e) => console.error("[store] 保存设置失败:", e));
    },

    resetAll: () => {
      // 数据库是唯一数据源：重新从服务端加载，不做任何本地清空/删除
      setHydrated(false);
      bootstrap().catch((e) => {
        console.error("[store] 重新加载失败:", e);
        setHydrated(true);
      });
    },
  };

  return (
    <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
  );
}

export function useStore(): StoreContextValue {
  const ctx = React.useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used within StoreProvider");
  return ctx;
}
