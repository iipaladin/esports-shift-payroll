'use client';

import { ChevronLeft, ChevronRight, CalendarRange } from 'lucide-react';
import { useStore } from '@/lib/store';
import { monthKey, monthTitle, parseMonthKey } from '@/lib/date';

function shiftMonth(key: string, delta: number): string {
  const { year, month } = parseMonthKey(key);
  const d = new Date(year, month - 1 + delta, 1);
  return monthKey(d);
}

export function MonthSwitcher() {
  const { currentMonth, setMonth } = useStore();
  if (!currentMonth) return null;

  const now = monthKey(new Date());

  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center overflow-hidden rounded-lg border border-[rgba(255,255,255,0.1)] bg-[#222228]">
        <button
          className="px-2 py-2 text-[#9A9AA5] transition-colors hover:bg-[rgba(255,255,255,0.06)] hover:text-white"
          onClick={() => setMonth(shiftMonth(currentMonth, -1))}
          aria-label="上一月"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="flex items-center gap-1.5 px-2 text-[13.5px] font-medium text-white">
          <CalendarRange className="h-4 w-4 text-[#E91E63]" />
          <span className="tabular">{monthTitle(currentMonth)}</span>
        </div>
        <button
          className="px-2 py-2 text-[#9A9AA5] transition-colors hover:bg-[rgba(255,255,255,0.06)] hover:text-white"
          onClick={() => setMonth(shiftMonth(currentMonth, 1))}
          aria-label="下一月"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <select
        value={currentMonth}
        onChange={(e) => setMonth(e.target.value)}
        className="hidden h-9 rounded-lg border border-[rgba(255,255,255,0.1)] bg-[#222228] px-2 text-[13px] text-white outline-none focus:border-[#E91E63] sm:block"
        aria-label="选择月份"
      >
        {Array.from({ length: 24 }, (_, i) => {
          const offset = 23 - i; // 从未来 1 个月到过去 22 个月
          const m = shiftMonth(now, 1 - offset);
          return (
            <option key={m} value={m}>
              {monthTitle(m)}
            </option>
          );
        })}
      </select>

      {currentMonth !== now && (
        <button
          onClick={() => setMonth(now)}
          className="rounded-lg border border-[rgba(233,30,99,0.4)] px-3 py-1.5 text-[12.5px] text-[#FF4081] transition-colors hover:bg-[rgba(233,30,99,0.1)]"
        >
          回到本月
        </button>
      )}
    </div>
  );
}
