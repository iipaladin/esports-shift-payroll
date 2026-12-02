'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ShiftPicker } from '@/components/schedule/shift-picker';
import { Loading } from '@/components/loading';
import { CODE_COLOR } from '@/lib/constants';
import {
  dayKey,
  getDates,
  isWeekend,
  monthTitle,
  serviceNaturalDays,
  shiftMonth,
  weekdayName,
} from '@/lib/date';
import { exportSchedule } from '@/lib/excel';
import { isHoliday } from '@/lib/holidays';
import {
  coverageByDay,
  frontMorningCoverageByDay,
  generateSchedule,
} from '@/lib/schedule-engine';
import { useStore } from '@/lib/store';
import type { CellCode } from '@/lib/types';
import { cn } from '@/lib/utils';

export default function SchedulePage() {
  const {
    employees,
    settings,
    currentMonth,
    monthData,
    monthsMap,
    hydrated,
    setCell,
    setMonthSchedule,
    saveMonthData,
    clearMonthSchedule,
  } = useStore();

  const [onlyGaps, setOnlyGaps] = useState(false);

  const dates = useMemo(() => getDates(currentMonth), [currentMonth]);
  const schedule = monthData.schedule;

  /** 员工按岗位分组排序（新增员工自动归入对应岗位组），离职者沉到组末 */
  const groupedEmployees = useMemo(() => {
    const order = ['店长', '前台', '服务员', '保洁', '厨师'] as const;
    return employees
      .filter((e) => serviceNaturalDays(currentMonth, e.hireDate, e.leaveDate) > 0)
      .sort((a, b) => {
        const pa = order.indexOf(a.position as (typeof order)[number]);
        const pb = order.indexOf(b.position as (typeof order)[number]);
        if (pa !== pb) return pa - pb;
        if (a.active !== b.active) return a.active ? -1 : 1;
        return a.name.localeCompare(b.name, 'zh-CN');
      });
  }, [employees, currentMonth]);

  const coverage = useMemo(
    () => coverageByDay(employees, schedule, dates, settings),
    [employees, schedule, dates, settings]
  );

  const frontMorning = useMemo(
    () => frontMorningCoverageByDay(employees, schedule, dates),
    [employees, schedule, dates]
  );

  const gapDays = useMemo(
    () =>
      dates.filter((d) => {
        const c = coverage[d - 1];
        const fm = frontMorning[d - 1];
        return c.middle === 0 || c.night === 0 || fm.count === 0;
      }),
    [coverage, frontMorning, dates]
  );

  /** 当天是否有“轮班岗员工调休”（用于整列浅色高亮） */
  const dayHasRest = useMemo(() => {
    const map = new Map<number, boolean>();
    for (const d of dates) {
      const has = employees.some(
        (e) =>
          (e.position === '前台' || e.position === '服务员') &&
          schedule[e.id]?.[d] === '调休'
      );
      map.set(d, has);
    }
    return map;
  }, [schedule, employees, dates]);

  /** 每天的列类型：holiday > rest > normal（节假日优先级最高） */
  const columnClass = useMemo(() => {
    const map = new Map<number, string>();
    for (const d of dates) {
      const holiday = isHoliday(dayKey(currentMonth, d));
      const rest = dayHasRest.get(d);
      if (holiday) map.set(d, 'holiday');
      else if (rest) map.set(d, 'rest');
      else map.set(d, 'normal');
    }
    return map;
  }, [dates, currentMonth, dayHasRest]);

  const shownDates = useMemo(
    () => dates.filter((d) => !onlyGaps || gapDays.includes(d)),
    [dates, onlyGaps, gapDays]
  );

  const prevKey = shiftMonth(currentMonth, -1);

  /** 自动排班（整月全新生成，会覆盖当月已有格子） */
  const handleAuto = () => {
    const prevSchedule = monthsMap[prevKey]?.schedule;
    const sched = generateSchedule(employees, currentMonth, settings, {
      prevSchedule,
    });
    setMonthSchedule(sched.schedule);
    saveMonthData();
    toast.success('已按规则自动排班，已参考上月末班次');
  };

  /** 自动补空：只填空白格，手动已排的格子一律保留 */
  const handleFillBlanks = () => {
    const prevSchedule = monthsMap[prevKey]?.schedule;
    const sched = generateSchedule(
      employees,
      currentMonth,
      settings,
      { prevSchedule },
      schedule
    );
    setMonthSchedule(sched.schedule);
    saveMonthData();
    toast.success('已补齐空白日期，你手动排的格子保持不变');
  };

  const handleSave = () => {
    saveMonthData();
    toast.success('排班已保存到本机');
  };

  const handleClear = () => {
    clearMonthSchedule();
    toast.success('已清除当月排班（工资数据未动）');
  };

  if (!hydrated) return <Loading />;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${monthTitle(currentMonth)}排班表`}
        description="半月倒班 · 月休4天 · 同岗每天最多1人休息 · 手动为主，可自动补空"
        actions={
          <>
            <Button variant="outline" onClick={handleFillBlanks}>
              自动补空
            </Button>
            <Button variant="outline" onClick={handleAuto}>
              整月自动排班
            </Button>
            <Button variant="outline" onClick={handleClear}>
              清除排班
            </Button>
            <Button onClick={handleSave}>保存</Button>
            <Button
              variant="outline"
              onClick={() =>
                exportSchedule(groupedEmployees, monthData, currentMonth, settings)
              }
            >
              导出 Excel
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <button
          type="button"
          onClick={() => setOnlyGaps((v) => !v)}
          className={cn(
            'rounded border px-2 py-1',
            onlyGaps
              ? 'border-primary/60 text-primary'
              : 'border-border hover:bg-panel'
          )}
        >
          {onlyGaps ? '显示全部日期' : '只看空班日'}
        </button>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-3 w-3 rounded-sm bg-[rgba(244,63,94,0.16)] ring-1 ring-[#F43F5E55]" />
          当天有员工调休
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-3 w-3 rounded-sm bg-[rgba(245,158,11,0.14)] ring-1 ring-[#F59E0B55]" />
          法定节假日
        </span>
        <span>
          {gapDays.length > 0
            ? `有 ${gapDays.length} 天早/中/晚存在空岗，可用「自动补空」补齐，也可手动微调`
            : '早中晚班次已全部覆盖'}
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-20 min-w-40 border-b border-r border-border bg-panel px-3 py-2 text-left text-xs font-medium text-muted-foreground">
                  员工 / 日期
                </th>
                {shownDates.map((d) => {
                  const colType = columnClass.get(d);
                  const we = isWeekend(currentMonth, d);
                  return (
                    <th
                      key={d}
                      className={cn(
                        'min-w-9 border-b border-border px-1 py-1.5 text-center text-xs font-medium',
                        colType === 'holiday' &&
                          'bg-[rgba(245,158,11,0.16)] text-[#F59E0B]',
                        colType === 'rest' &&
                          'bg-[rgba(244,63,94,0.13)] text-[#F43F5E]',
                        colType === 'normal' &&
                          (we
                            ? 'bg-panel/80 text-primary'
                            : 'bg-panel text-muted-foreground')
                      )}
                    >
                      <div>{d}</div>
                      <div className="text-[10px] font-normal opacity-80">
                        {weekdayName(currentMonth, d)}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {groupedEmployees.map((emp) => (
                <tr key={emp.id}>
                  <td className="sticky left-0 z-10 border-b border-r border-border bg-card px-3 py-1.5">
                    <div className="flex items-center gap-1.5 text-sm font-medium">
                      {emp.name}
                      {!emp.active && (
                        <span className="rounded bg-white/10 px-1 text-[10px] text-muted-foreground">
                          离职
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {emp.position}
                    </div>
                  </td>
                  {shownDates.map((d) => {
                    const code = schedule[emp.id]?.[d];
                    const color = code ? CODE_COLOR[code] : undefined;
                    const colType = columnClass.get(d);
                    // 所有格子均可编辑：离职员工的历史/当月排班也允许手动调整并落库；
                    // 「未入/离职」为日期口径的展示标记，仍可在 ShiftPicker 中改为其他班次。
                    const cellButton = (
                      <button
                        type="button"
                        title={
                          code === '前台早' ? `${emp.name} 顶前台早班` : undefined
                        }
                        className="flex h-8 w-9 items-center justify-center rounded border font-semibold transition-all hover:border-white/30"
                        style={{
                          color: color ?? '#5C5C66',
                          fontSize: code === '前台早' ? '11px' : '13px',
                          borderColor: code
                            ? `${color}55`
                            : 'rgba(255,255,255,0.08)',
                          background: code ? `${color}14` : 'transparent',
                          boxShadow:
                            code === '前台早'
                              ? `0 0 6px ${color}44`
                              : 'none',
                        }}
                      >
                        <span className="flex items-center">
                          {code ?? ''}
                        </span>
                      </button>
                    );
                    return (
                      <td
                        key={d}
                        className={cn(
                          'border-b border-border/50 p-0.5 text-center',
                          colType === 'holiday' &&
                            'bg-[rgba(245,158,11,0.08)]',
                          colType === 'rest' && 'bg-[rgba(244,63,94,0.07)]'
                        )}
                      >
                        <Popover>
                          <PopoverTrigger asChild>
                            {cellButton}
                          </PopoverTrigger>
                          <PopoverContent
                            align="center"
                            className="w-auto border-0 bg-transparent p-0 shadow-none"
                          >
                            <ShiftPicker
                              value={code}
                              employee={emp}
                              onSelect={(c: CellCode) => {
                                setCell(emp.id, d, c);
                              }}
                            />
                          </PopoverContent>
                        </Popover>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
