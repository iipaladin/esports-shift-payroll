'use client';

import { CODE_COLOR } from '@/lib/constants';
import type { CellCode, Employee } from '@/lib/types';
import { cn } from '@/lib/utils';

interface ShiftPickerProps {
  employee: Employee;
  value: CellCode | undefined;
  onSelect: (code: CellCode) => void;
}

/**
 * 班次选择弹层（毛玻璃背景，确保与下方表格文字可区分）。
 * - 固定岗：店长 上班/调休/特调/请假；保洁、厨师 上班/请假
 * - 前台：早/中/晚 + 调休/特调/请假/试岗
 * - 服务员：早/中/晚 + 调休/特调/请假/试岗
 */
export function ShiftPicker({ employee, value, onSelect }: ShiftPickerProps) {
  const isFixed =
    employee.position === '店长' ||
    employee.position === '保洁' ||
    employee.position === '厨师';

  let options: CellCode[];
  if (employee.position === '保洁' || employee.position === '厨师') {
    options = ['上班', '请假'];
  } else if (employee.position === '店长') {
    options = ['上班', '调休', '特调', '请假'];
  } else {
    // 前台 / 服务员：早/中/晚
    options = ['早', '中', '晚', '调休', '特调', '请假', '试岗'];
  }

  return (
    <div
      className="w-[176px] rounded-lg p-1.5 shadow-xl ring-1 ring-white/10"
      style={{
        background: 'rgba(34, 34, 40, 0.55)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
      }}
    >
      <div className="grid grid-cols-3 gap-1">
        {options.map((code) => {
          const active = value === code;
          const color = CODE_COLOR[code];
          return (
            <button
              key={code}
              type="button"
              onClick={() => onSelect(code)}
              className={cn(
                'h-8 rounded-md border text-[12.5px] font-medium transition-all duration-150',
                active
                  ? 'border-transparent text-white'
                  : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.08]'
              )}
              style={
                active
                  ? {
                      backgroundColor: color,
                      boxShadow: `0 0 12px ${color}99`,
                    }
                  : { color }
              }
            >
              {code}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 px-1 text-[11px] leading-tight text-[#9A9AA5]">
        {isFixed ? '固定岗：上班 / 请假' : '点击选择班次或状态'}
      </p>
    </div>
  );
}
