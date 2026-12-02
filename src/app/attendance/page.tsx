'use client';

import { useMemo } from 'react';
import { PageHeader } from '@/components/page-header';
import { Loading } from '@/components/loading';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ATTENDANCE_COLOR } from '@/lib/constants';
import {
  getDates,
  isWeekend,
  monthTitle,
  serviceNaturalDays,
  weekdayName,
} from '@/lib/date';
import { exportAttendance } from '@/lib/excel';
import {
  buildAttendanceRow,
  summarizeAttendance,
} from '@/lib/attendance-engine';
import { useStore } from '@/lib/store';
import type { AttendanceStatus } from '@/lib/types';

const CYCLE: AttendanceStatus[] = ['√', '×', '△', '★'];

export default function AttendancePage() {
  const {
    employees,
    currentMonth,
    monthData,
    hydrated,
    setAttendanceOverride,
    resetAttendanceOverrides,
    setAttendanceExtra,
  } = useStore();

  const dates = useMemo(() => getDates(currentMonth), [currentMonth]);

  // 仅展示当月在职（入职后、离职前）的员工
  const visibleEmployees = useMemo(
    () =>
      employees.filter(
        (e) => serviceNaturalDays(currentMonth, e.hireDate, e.leaveDate) > 0
      ),
    [employees, currentMonth]
  );

  const cycleStatus = (s: AttendanceStatus): AttendanceStatus =>
    CYCLE[(CYCLE.indexOf(s) + 1) % CYCLE.length];

  if (!hydrated) return <Loading />;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${monthTitle(currentMonth)}考勤表`}
        description="按排班自动统计，点击符号切换；右侧补充加班时长与扣费"
        actions={
          <>
            <Button variant="outline" onClick={resetAttendanceOverrides}>
              重置为排班
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                exportAttendance(visibleEmployees, monthData, currentMonth)
              }
            >
              导出 Excel
            </Button>
          </>
        }
      />

      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-20 min-w-40 border-b border-r border-border bg-panel px-3 py-2 text-left text-xs font-medium text-muted-foreground">
                  员工
                </th>
                {dates.map((d) => {
                  const we = isWeekend(currentMonth, d);
                  return (
                    <th
                      key={d}
                      className={`min-w-9 border-b border-border px-1 py-1.5 text-center text-xs font-medium ${
                        we ? 'bg-panel/80 text-primary' : 'bg-panel text-muted-foreground'
                      }`}
                    >
                      <div>{d}</div>
                      <div className="text-[10px] font-normal opacity-80">
                        {weekdayName(currentMonth, d)}
                      </div>
                    </th>
                  );
                })}
                <th className="min-w-16 border-b border-l border-border bg-panel px-2 py-2 text-center text-xs font-medium text-emerald-400">
                  出勤
                </th>
                <th className="min-w-14 border-b border-border bg-panel px-2 py-2 text-center text-xs font-medium text-muted-foreground">
                  休息
                </th>
                <th className="min-w-14 border-b border-border bg-panel px-2 py-2 text-center text-xs font-medium text-rose-300">
                  请假
                </th>
                <th className="min-w-20 border-b border-border bg-panel px-2 py-2 text-center text-xs font-medium">
                  加班(h)
                </th>
                <th className="min-w-20 border-b border-border bg-panel px-2 py-2 text-center text-xs font-medium">
                  扣费(元)
                </th>
                <th className="min-w-32 border-b border-border bg-panel px-2 py-2 text-center text-xs font-medium">
                  备注
                </th>
                <th className="sticky right-0 z-20 min-w-20 border-b border-l border-border bg-panel px-2 py-2 text-center text-xs font-semibold text-[#34D399]">
                  上班天数
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleEmployees.map((emp) => {
                const ar = buildAttendanceRow(
                  monthData.schedule[emp.id],
                  monthData.attendanceOverride[emp.id],
                  dates
                );
                const stats = summarizeAttendance(ar);
                const extra = monthData.attendanceExtra[emp.id];
                return (
                  <tr key={emp.id}>
                    <td className="sticky left-0 z-10 border-b border-r border-border bg-card px-3 py-1.5">
                      <div className="text-sm font-medium">{emp.name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {emp.position}
                      </div>
                    </td>
                    {dates.map((d) => {
                      const st = ar[d].status;
                      const color = ATTENDANCE_COLOR[st];
                      const we = isWeekend(currentMonth, d);
                      // 休假/请假/试岗：红色底突出；出勤：正常
                      const nonWork = st !== '√';
                      return (
                        <td
                          key={d}
                          className={`border-b border-border/50 p-0.5 text-center ${
                            we ? 'bg-panel/30' : ''
                          } ${nonWork ? 'bg-[rgba(244,63,94,0.10)]' : ''}`}
                        >
                          <button
                            type="button"
                            title={ar[d].manual ? '手动修改，点击循环' : '点击修改'}
                            onClick={() =>
                              setAttendanceOverride(
                                emp.id,
                                d,
                                cycleStatus(st)
                              )
                            }
                            className="flex h-8 w-9 items-center justify-center rounded text-[14px] font-semibold transition-colors hover:bg-panel"
                            style={{
                              color,
                              boxShadow: ar[d].manual
                                ? `inset 0 0 0 1px ${color}88`
                                : nonWork
                                  ? `inset 0 0 0 1px ${color}40`
                                  : 'none',
                            }}
                          >
                            {st}
                          </button>
                        </td>
                      );
                    })}
                    <td className="border-b border-l border-border/50 px-2 py-1 text-center font-mono text-emerald-400">
                      {stats.present}
                      {stats.trial > 0 && (
                        <span className="text-primary">+{stats.trial}试</span>
                      )}
                    </td>
                    <td className="border-b border-border/50 px-2 py-1 text-center font-mono text-muted-foreground">
                      {stats.rest}
                    </td>
                    <td className="border-b border-border/50 px-2 py-1 text-center font-mono text-rose-300">
                      {stats.leave}
                    </td>
                    <td className="border-b border-border/50 px-1.5 py-1">
                      <Input
                        type="number"
                        min={0}
                        step="0.5"
                        className="h-7 w-16 text-center font-mono text-xs"
                        value={extra?.overtimeHours ?? ''}
                        placeholder="0"
                        onChange={(e) =>
                          setAttendanceExtra(emp.id, {
                            overtimeHours: Number(e.target.value),
                          })
                        }
                      />
                    </td>
                    <td className="border-b border-border/50 px-1.5 py-1">
                      <Input
                        type="number"
                        min={0}
                        className="h-7 w-16 text-center font-mono text-xs"
                        value={extra?.deduction ?? ''}
                        placeholder="0"
                        onChange={(e) =>
                          setAttendanceExtra(emp.id, {
                            deduction: Number(e.target.value),
                          })
                        }
                      />
                    </td>
                    <td className="border-b border-border/50 px-1.5 py-1">
                      <Input
                        className="h-7 text-xs"
                        value={extra?.note ?? ''}
                        placeholder="如 迟到1小时"
                        onChange={(e) =>
                          setAttendanceExtra(emp.id, { note: e.target.value })
                        }
                      />
                    </td>
                    <td className="sticky right-0 z-10 border-b border-l border-border bg-card px-2 py-1 text-center font-mono text-[15px] font-semibold text-[#34D399]">
                      {stats.workDays}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        说明：无打卡机，上班天数以排班为准（√出勤 / ×休息 / △请假 / ★试岗）。带框符号为手动修改。加班费按
        10 元/小时自动计入工资表。
      </p>
    </div>
  );
}
