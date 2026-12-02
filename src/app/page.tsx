'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PIE_COLORS, POSITIONS } from '@/lib/constants';
import { getDates } from '@/lib/date';
import { totalsAcrossEmployees } from '@/lib/attendance-engine';
import {
  computeAllPayroll,
  fmtMoney,
  summarizePayroll,
} from '@/lib/payroll-engine';
import { useStore } from '@/lib/store';

interface StatCardProps {
  label: string;
  value: string | number;
  unit?: string;
  accent?: boolean;
  sub?: string;
}

function StatCard({ label, value, unit, accent, sub }: StatCardProps) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div
          className={`mt-2 font-mono text-3xl font-bold tracking-tight ${
            accent ? 'text-primary' : 'text-foreground'
          }`}
        >
          {value}
          {unit && (
            <span className="ml-1 text-sm font-normal text-muted-foreground">
              {unit}
            </span>
          )}
        </div>
        {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const { employees, settings, currentMonth, monthData, hydrated, holidays } =
    useStore();

  const dates = useMemo(() => getDates(currentMonth), [currentMonth]);

  const attTotals = useMemo(
    () =>
      totalsAcrossEmployees(
        monthData.schedule,
        monthData.attendanceOverride,
        currentMonth
      ),
    [monthData, currentMonth]
  );

  const payrollRows = useMemo(
    () => computeAllPayroll(employees, monthData, currentMonth, settings, holidays),
    [employees, monthData, currentMonth, settings, holidays]
  );
  const payrollSummary = useMemo(
    () => summarizePayroll(payrollRows, settings),
    [payrollRows, settings]
  );

  /** 工资构成柱状图数据（扣款为负值，红色） */
  const compositionData = useMemo(
    () => [
      { name: '基本工资', value: payrollSummary.totalBaseSalary, color: '#38BDF8' },
      { name: '考勤工资', value: payrollSummary.totalFullAtt, color: '#34D399' },
      { name: '绩效', value: payrollSummary.totalPerf, color: '#A78BFA' },
      { name: '餐食提成', value: payrollSummary.totalMeal, color: '#FBBF24' },
      { name: '优秀员工', value: payrollSummary.totalExcellence, color: '#F472B6' },
      { name: '提成', value: payrollSummary.totalCommission, color: '#F59E0B' },
      { name: '加班', value: payrollSummary.totalOvertime, color: '#2DD4BF' },
      { name: '补贴', value: payrollSummary.totalNight, color: '#FF4081' },
      { name: '扣款', value: -payrollSummary.totalDeduction, color: '#F43F5E' },
    ],
    [payrollSummary]
  );

  const positionData = useMemo(
    () =>
      POSITIONS.map((p) => ({
        name: p,
        value: employees.filter((e) => e.position === p).length,
      })).filter((d) => d.value > 0),
    [employees]
  );

  // 今日（或本月某天）排班概览：统计各班次在岗人数
  const shiftToday = useMemo(() => {
    const counts: Record<string, number> = { 早: 0, 中: 0, 晚: 0 };
    // 用月内最后一天作为“当前班次”示意不合适；改为全月各班次人·天
    for (const id of Object.keys(monthData.schedule)) {
      const row = monthData.schedule[id];
      for (const d of Object.keys(row)) {
        const c = row[Number(d)];
        if (c === '早' || c === '中' || c === '晚') counts[c]++;
      }
    }
    return counts;
  }, [monthData]);

  if (!hydrated) {
    return (
      <div className="flex h-screen w-full items-center justify-center gap-2 text-sm text-muted-foreground">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        加载中…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="运营数据看板"
        description={`${currentMonth} · ${employees.length} 名员工`}
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="在岗员工"
          value={employees.length}
          unit="人"
          sub={`出勤 ${attTotals.present} 人·天`}
        />
        <StatCard
          label="无请假人数"
          value={payrollSummary.fullAttendanceCount}
          unit="人"
          accent
          sub={`请假 ${attTotals.leave} 人·天`}
        />
        <StatCard
          label="当月实发总额"
          value={fmtMoney(payrollSummary.totalNet)}
          unit="元"
          accent
        />
        <StatCard
          label="人均工资"
          value={fmtMoney(payrollSummary.avgNet)}
          unit="元"
          sub={`试岗 ${attTotals.trial} 人·天`}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* 岗位人数分布 */}
        <Card className="lg:col-span-1">
          <CardContent className="p-5">
            <div className="mb-3 text-sm font-medium">岗位人数分布</div>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={positionData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={2}
                    strokeWidth={0}
                  >
                    {positionData.map((entry, i) => (
                      <Cell
                        key={entry.name}
                        fill={PIE_COLORS[i % PIE_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      background: '#2A2A31',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 space-y-1.5">
              {positionData.map((d, i) => (
                <div
                  key={d.name}
                  className="flex items-center justify-between text-xs"
                >
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ background: PIE_COLORS[i] }}
                    />
                    {d.name}
                  </span>
                  <span className="font-mono">{d.value} 人</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* 当月排班班次概览 */}
        <Card className="lg:col-span-1">
          <CardContent className="p-5">
            <div className="mb-3 text-sm font-medium">本月班次人·天</div>
            <div className="space-y-3">
              {(['早', '中', '晚'] as const).map((s, i) => (
                <div key={s} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">{s}班</span>
                    <span className="font-mono">{shiftToday[s]}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-panel">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(
                          100,
                          (shiftToday[s] /
                            Math.max(1, attTotals.present + attTotals.trial)) *
                            100
                        )}%`,
                        background: PIE_COLORS[i + 1],
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-5 rounded-md border border-border bg-panel/50 p-3 text-xs leading-relaxed text-muted-foreground">
              固定岗（店长/保洁/厨师）不轮班；前台与服务员每半月倒班一次，月休4天，周末不排调休。
            </div>
          </CardContent>
        </Card>

        {/* 快捷入口 */}
        <Card className="lg:col-span-1">
          <CardContent className="p-5">
            <div className="mb-3 text-sm font-medium">快捷入口</div>
            <div className="flex flex-wrap gap-2">
              <Link href="/schedule">
                <Badge variant="outline" className="cursor-pointer hover:border-primary/60">
                  排班表
                </Badge>
              </Link>
              <Link href="/attendance">
                <Badge variant="outline" className="cursor-pointer hover:border-primary/60">
                  考勤表
                </Badge>
              </Link>
              <Link href="/payroll">
                <Badge variant="outline" className="cursor-pointer hover:border-primary/60">
                  工资表
                </Badge>
              </Link>
            </div>
            <div className="mt-5 rounded-md border border-border bg-panel/50 p-3 text-xs leading-relaxed text-muted-foreground">
              实发合计
              <div className="mt-1 font-mono text-xl font-semibold text-primary">
                ¥{fmtMoney(payrollSummary.totalNet)}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 当月工资构成柱状图（整行） */}
      <Card>
        <CardContent className="p-5">
          <div className="mb-1 text-sm font-medium">当月工资构成</div>
          <div className="mb-4 text-xs text-muted-foreground">
            基本工资 / 考勤工资 / 绩效 / 餐食 / 提成 / 加班 / 补贴 各项金额对比（扣款为负）
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={compositionData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#9A9AA5', fontSize: 12 }}
                  axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#9A9AA5', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={{
                    background: '#2A2A31',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  formatter={(value: number | string) => [
                    `¥${fmtMoney(Number(value))}`,
                    '金额',
                  ]}
                />
                <Bar dataKey="value" radius={[3, 3, 0, 0]} maxBarSize={56}>
                  {compositionData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        数据保存在本机浏览器（localStorage），共 {dates.length} 天；切换顶部月份可查看历史月份。
      </p>
    </div>
  );
}
