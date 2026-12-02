'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { EmployeeFormDialog } from '@/components/employees/employee-form-dialog';
import { Loading } from '@/components/loading';
import { PIE_COLORS, POSITIONS } from '@/lib/constants';
import { importEmployees } from '@/lib/excel';
import { useStore } from '@/lib/store';
import type { Employee } from '@/lib/types';

export default function EmployeesPage() {
  const { employees, hydrated, addEmployee, updateEmployee } = useStore();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [keyword, setKeyword] = useState('');
  const [nowMs, setNowMs] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  const filtered = employees.filter(
    (e) =>
      !keyword ||
      e.name.includes(keyword) ||
      e.position.includes(keyword) ||
      e.phone.includes(keyword)
  );

  const positionColor = (pos: string): string => {
    const idx = POSITIONS.indexOf(pos as (typeof POSITIONS)[number]);
    return PIE_COLORS[idx] ?? '#9A9AA5';
  };

  /** 入职距今天不满 30 天的新员工（仅对有效日期判定） */
  const isNewcomer = (emp: Employee): boolean => {
    if (nowMs == null || !emp.hireDate) return false;
    const t = new Date(`${emp.hireDate}T00:00:00`).getTime();
    if (Number.isNaN(t)) return false;
    return t <= nowMs && nowMs - t < 30 * 24 * 3600 * 1000;
  };

  const handleSubmit = (data: Omit<Employee, 'id'>, id?: string) => {
    if (id) {
      updateEmployee(id, data);
      toast.success('员工信息已更新');
    } else {
      addEmployee(data);
      toast.success('员工已添加');
    }
  };

  const handleImport = async (file: File) => {
    try {
      const list = await importEmployees(file);
      if (!list.length) {
        toast.error('未识别到有效员工，请检查表头（需含“姓名”列）');
        return;
      }
      list.forEach((e) => addEmployee(e));
      toast.success(`已导入 ${list.length} 名员工`);
    } catch {
      toast.error('导入失败，请确认是员工花名册 Excel');
    }
  };

  if (!hydrated) return <Loading />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="员工管理"
        description={`共 ${employees.length} 名员工 · 在职 ${employees.filter((e) => e.active).length} 人`}
        actions={
          <>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImport(f);
                e.target.value = '';
              }}
            />
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              导入 Excel
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              新增员工
            </Button>
          </>
        }
      />

      <Input
        className="max-w-xs"
        placeholder="搜索姓名 / 岗位 / 手机号"
        value={keyword}
        onChange={(e) => setKeyword(e.target.value)}
      />

      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-panel/60 text-left text-xs text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">姓名</th>
                <th className="px-4 py-2.5 font-medium">岗位</th>
                <th className="px-4 py-2.5 font-medium">入职日期</th>
                <th className="px-4 py-2.5 font-medium">管理岗</th>
                <th className="px-4 py-2.5 font-medium text-right">基本工资</th>
                <th className="px-4 py-2.5 font-medium text-right">考勤工资</th>
                <th className="px-4 py-2.5 font-medium text-right">绩效奖金</th>
                <th className="px-4 py-2.5 font-medium">手机号</th>
                <th className="px-4 py-2.5 font-medium">身份证号</th>
                <th className="px-4 py-2.5 font-medium">银行账号</th>
                <th className="px-4 py-2.5 font-medium">开户行</th>
                <th className="px-4 py-2.5 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr
                  key={e.id}
                  className="border-b border-border/60 last:border-0 hover:bg-panel/50"
                >
                  <td className="px-4 py-2.5 font-medium">
                    <span className="inline-flex items-center gap-2">
                      {e.name}
                      {!e.active && (
                        <Badge
                          variant="outline"
                          className="border-white/15 text-[10px] text-muted-foreground"
                        >
                          离职{e.leaveDate ? ` · ${e.leaveDate}` : ''}
                        </Badge>
                      )}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge
                      variant="outline"
                      className="gap-1.5"
                      style={{ color: positionColor(e.position) }}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: positionColor(e.position) }}
                      />
                      {e.position}
                    </Badge>
                  </td>
                  <td
                    className={`px-4 py-2.5 font-mono ${
                      isNewcomer(e)
                        ? 'text-emerald-400 font-semibold'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {e.hireDate}
                    {isNewcomer(e) && (
                      <span className="ml-1.5 align-middle text-[10px] text-emerald-400">
                        新
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    {e.managerLevel && e.managerLevel !== '无' ? (
                      <Badge
                        variant="outline"
                        className="border-amber-400/30 text-[11px] text-amber-300"
                      >
                        {e.managerLevel}
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground/60">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono">{e.baseSalary}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-muted-foreground">
                    {e.attendanceBonus}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-muted-foreground">
                    {e.perfBonus}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-muted-foreground">
                    {e.phone || '—'}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">
                    {e.idCard || '—'}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">
                    {e.bankAccount || '—'}
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    {e.bankName || '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditing(e);
                        setOpen(true);
                      }}
                    >
                      编辑
                    </Button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-muted-foreground">
                    暂无员工数据
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <EmployeeFormDialog
        open={open}
        onOpenChange={setOpen}
        employee={editing}
        onSubmit={handleSubmit}
      />
    </div>
  );
}
