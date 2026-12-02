'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { PayrollEntryDialog } from '@/components/payroll/payroll-entry-dialog';
import { Loading } from '@/components/loading';
import { monthTitle } from '@/lib/date';
import { exportPayroll } from '@/lib/excel';
import {
  computeAllPayroll,
  fmtMoney,
  summarizePayroll,
  type PayrollRowComputed,
} from '@/lib/payroll-engine';
import { useStore } from '@/lib/store';
import type { Employee } from '@/lib/types';

export default function PayrollPage() {
  const {
    employees,
    settings,
    currentMonth,
    monthData,
    hydrated,
    holidays,
    savePayrollRows,
  } = useStore();
  const [editing, setEditing] = useState<Employee | null>(null);
  const [open, setOpen] = useState(false);

  const rows = useMemo(
    () => computeAllPayroll(employees, monthData, currentMonth, settings, holidays),
    [employees, monthData, currentMonth, settings, holidays]
  );
  const summary = useMemo(
    () => summarizePayroll(rows, settings),
    [rows, settings]
  );

  if (!hydrated) return <Loading />;

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setOpen(true);
  };

  const handleSave = () => {
    savePayrollRows(rows);
    toast.success('工资表已保存到数据库');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${monthTitle(currentMonth)}工资表`}
        description={`满勤 ${summary.fullAttendanceCount} 人 · 平均 ${fmtMoney(summary.avgNet)} 元`}
        actions={
          <>
            <Button onClick={handleSave}>保存工资表</Button>
            <Button
              variant="outline"
              onClick={() =>
                exportPayroll(employees, monthData, currentMonth, settings, holidays)
              }
            >
              导出 Excel
            </Button>
          </>
        }
      />

      {/* 汇总卡片 */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <SummaryCard label="实发工资总额" value={fmtMoney(summary.totalNet)} accent />
        <SummaryCard label="基本+考勤工资+绩效" value={fmtMoney(summary.totalBase)} />
        <SummaryCard label="充值提成" value={fmtMoney(summary.totalCommission)} />
        <SummaryCard
          label="加班费+通宵补贴"
          value={fmtMoney(summary.totalOvertime + summary.totalNight)}
        />
        <SummaryCard label="扣款合计" value={fmtMoney(summary.totalDeduction)} negative />
      </div>

      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-panel text-xs text-muted-foreground">
                <Th className="text-left">姓名</Th>
                <Th className="text-left">职务</Th>
                <Th>基本工资</Th>
                <Th>考勤工资</Th>
                <Th>绩效</Th>
                <Th>节假日工资</Th>
                <Th>餐食提成</Th>
                <Th>优秀员工</Th>
                <Th>考勤天数(计薪)</Th>
                <Th>加班(h)</Th>
                <Th>加班费</Th>
                <Th>通宵班(晚/补贴)</Th>
                <Th>充值金额</Th>
                <Th>提成</Th>
                <Th>扣款</Th>
                <Th className="text-primary">实发合计</Th>
                <Th className="text-right">操作</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r: PayrollRowComputed) => (
                <tr
                  key={r.employee.id}
                  className="border-b border-border/60 last:border-0 hover:bg-panel/40"
                >
                  <td className="px-3 py-2">
                    <div className="font-medium">{r.employee.name}</div>
                    {r.trialDays > 0 && (
                      <Badge variant="outline" className="mt-0.5 text-[10px] text-primary">
                        含试岗{r.trialDays}天
                      </Badge>
                    )}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {r.employee.position}
                  </td>
                  <Td>{fmtMoney(r.baseSalary)}</Td>
                  <Td>{r.attendanceWage ? fmtMoney(r.attendanceWage) : '—'}</Td>
                  <Td>{r.performance ? fmtMoney(r.performance) : '—'}</Td>
                  <Td>
                    {r.holidayPay ? (
                      <span title={`节假日${r.holidayDays}天`}>
                        {fmtMoney(r.holidayPay)}
                      </span>
                    ) : (
                      '—'
                    )}
                  </Td>
                  <Td>{r.mealBonus ? fmtMoney(r.mealBonus) : '—'}</Td>
                  <Td>{r.excellenceBonus ? fmtMoney(r.excellenceBonus) : '—'}</Td>
                  <Td>{r.attendanceDays}</Td>
                  <Td>{r.overtimeHours || '—'}</Td>
                  <Td>{r.overtimePay ? fmtMoney(r.overtimePay) : '—'}</Td>
                  <Td>
                    {r.employee.position === '服务员' && r.nightCount > 0
                      ? `${r.nightCount}晚 · ${fmtMoney(r.nightAllowance)}`
                      : '—'}
                  </Td>
                  <Td>{r.recharge ? fmtMoney(r.recharge) : '—'}</Td>
                  <td className="px-3 py-2 text-right font-mono text-[#38BDF8]">
                    {r.commission ? fmtMoney(r.commission) : '—'}
                  </td>
                  <Td className="text-rose-300">{r.deduction ? fmtMoney(r.deduction) : '—'}</Td>
                  <td className="px-3 py-2 text-right font-mono font-semibold text-primary">
                    {fmtMoney(r.netPay)}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openEdit(r.employee)}
                    >
                      编辑
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border bg-panel/60 font-medium">
                <td className="px-3 py-2.5" colSpan={2}>
                  合计
                </td>
                <td className="px-3 py-2.5 text-right font-mono" colSpan={3}>
                  {fmtMoney(summary.totalBase)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-emerald-300/90">
                  {summary.totalHoliday ? fmtMoney(summary.totalHoliday) : ''}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-amber-300/80">
                  {summary.totalMeal ? fmtMoney(summary.totalMeal) : ''}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-pink-300">
                  {summary.totalExcellence ? fmtMoney(summary.totalExcellence) : ''}
                </td>
                <td className="px-3 py-2.5" />
                <td className="px-3 py-2.5" />
                <td className="px-3 py-2.5 text-right font-mono">
                  {fmtMoney(summary.totalOvertime)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono">
                  {fmtMoney(summary.totalNight)}
                </td>
                <td className="px-3 py-2.5" />
                <td className="px-3 py-2.5 text-right font-mono text-sky-300">
                  {fmtMoney(summary.totalCommission)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-rose-300">
                  {fmtMoney(summary.totalDeduction)}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-primary">
                  {fmtMoney(summary.totalNet)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <PayrollEntryDialog
        open={open}
        onOpenChange={setOpen}
        employee={editing}
        holidayPay={editing ? rows.find((r) => r.employee.id === editing.id)?.holidayPay : 0}
        holidayDays={editing ? rows.find((r) => r.employee.id === editing.id)?.holidayDays : 0}
      />
    </div>
  );
}

function Th({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <th className={`whitespace-nowrap px-3 py-2.5 font-medium ${className}`}>
      {children}
    </th>
  );
}

function Td({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <td
      className={`px-3 py-2 text-right font-mono text-muted-foreground ${className}`}
    >
      {children}
    </td>
  );
}

function SummaryCard({
  label,
  value,
  accent,
  negative,
}: {
  label: string;
  value: string;
  accent?: boolean;
  negative?: boolean;
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div
        className={`mt-1.5 font-mono text-xl font-semibold ${
          accent
            ? 'text-primary'
            : negative
            ? 'text-rose-300'
            : 'text-foreground'
        }`}
      >
        ¥{value}
      </div>
    </div>
  );
}
