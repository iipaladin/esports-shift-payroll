'use client';

import { useEffect, useState, type ReactElement } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface Status {
  ok: boolean;
  employees: number;
  schedules: number;
  attendance: number;
  payroll: number;
  auditLog: number;
  months: { ym: string; c: number }[];
}

export function DataDoctor(): ReactElement | null {
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);

  const load = (): void => {
    fetch('/api/status')
      .then((r) => r.json())
      .then((d: Status) => {
        setStatus(d);
        setFailed(!d.ok);
      })
      .catch(() => setFailed(true));
  };

  useEffect(() => {
    load();
  }, []);

  const refresh = (): void => {
    load();
    toast.success('状态已刷新');
  };

  if (failed) {
    return (
      <Card>
        <CardContent className="p-5">
          <h3 className="text-base font-medium text-[#ECECF1]">云端数据状态</h3>
          <p className="mt-2 rounded-md border border-[#FB7185]/30 bg-[#FB7185]/10 p-3 text-xs text-[#FB7185]">
            无法连接数据库，请检查服务端环境变量（RDS_HOST/RDS_PORT/RDS_DB/RDS_USER/RDS_PWD）配置。
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!status) return null;

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-medium text-[#ECECF1]">云端数据状态</h3>
            <p className="mt-1 text-xs text-[#9A9AA5]">
              全部数据保存在云端 MySQL 数据库，多端实时同步，不再依赖浏览器本地存储。
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={refresh}>
            刷新状态
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <StatCell label="员工" value={status.employees} />
          <StatCell label="排班记录" value={status.schedules} />
          <StatCell label="考勤记录" value={status.attendance} />
          <StatCell label="工资记录" value={status.payroll} />
          <StatCell label="操作留痕" value={status.auditLog} />
        </div>

        <div className="space-y-2">
          <p className="text-xs text-[#9A9AA5]">
            已存排班月份（{status.months.length} 个）：
          </p>
          {status.months.length === 0 ? (
            <p className="rounded-md border border-white/10 bg-black/30 p-3 text-xs text-[#9A9AA5]">
              数据库中暂无排班数据。
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[#9A9AA5]">
                    <th className="px-2 py-2 font-normal">月份</th>
                    <th className="px-2 py-2 text-right font-normal">排班格子数</th>
                  </tr>
                </thead>
                <tbody>
                  {status.months.map((m) => (
                    <tr key={m.ym} className="border-b border-white/5">
                      <td className="px-2 py-2 font-mono text-[#ECECF1]">{m.ym}</td>
                      <td className="px-2 py-2 text-right font-mono">{m.c}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function StatCell({ label, value }: { label: string; value: number }): ReactElement {
  return (
    <div className="rounded-md border border-white/10 bg-black/30 p-3">
      <div className="text-xs text-[#9A9AA5]">{label}</div>
      <div className="mt-1 font-mono text-lg font-semibold text-[#ECECF1]">{value}</div>
    </div>
  );
}
