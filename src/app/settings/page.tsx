'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { POSITIONS } from '@/lib/constants';
import { useStore } from '@/lib/store';
import type { Settings, ShiftCode } from '@/lib/types';
import { DataDoctor } from '@/components/settings/data-doctor';
import { HolidayManager } from '@/components/settings/holiday-manager';
import { Loading } from '@/components/loading';

function timeStr(s: string): string {
  return s;
}

export default function SettingsPage() {
  const { settings, updateSettings, hydrated } = useStore();
  const [draft, setDraft] = useState<Settings>(settings);

  if (!hydrated) return <Loading />;

  // 每次进入同步一次
  if (draft !== settings && !dirty(draft, settings)) setDraft(settings);

  const setPositionTime = (
    pos: (typeof POSITIONS)[number],
    code: ShiftCode | 'fixed',
    field: 'start' | 'end',
    value: string
  ) => {
    setDraft((d) => {
      const next = structuredClone(d);
      const cfg = next.positions[pos];
      if (code === 'fixed' && cfg.fixedTime) {
        cfg.fixedTime[field] = value;
      } else if (code !== 'fixed' && cfg.shiftTimes) {
        const t = cfg.shiftTimes[code] ?? { start: '', end: '' };
        t[field] = value;
        cfg.shiftTimes[code] = t;
      }
      return next;
    });
  };

  const setNum = (
    key:
      | 'restDaysPerMonth'
      | 'rotationDays'
      | 'trialDays'
      | 'trialDailyWage'
      | 'mentorDays'
      | 'overtimeRate'
      | 'nightAllowancePerNight',
    value: number
  ) => {
    setDraft((d) => ({ ...d, [key]: value }));
  };

  const setSalary = (
    group: 'base' | 'fullAttendance' | 'performance',
    pos: (typeof POSITIONS)[number],
    value: number
  ) => {
    setDraft((d) => ({
      ...d,
      salary: {
        ...d.salary,
        [group]: { ...d.salary[group], [pos]: value },
      },
    }));
  };

  const save = () => {
    updateSettings(draft);
    toast.success('设置已保存');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="班次与工资设置"
        description="班次时间、轮班规则、工资标准与提成规则"
        actions={<Button onClick={save}>保存设置</Button>}
      />

      {/* 班次时间 */}
      <Card>
        <CardContent className="p-5">
          <div className="mb-4 text-sm font-medium">班次时间定义</div>
          <div className="space-y-5">
            {POSITIONS.map((pos) => {
              const cfg = draft.positions[pos];
              return (
                <div key={pos} className="rounded-lg border border-border bg-panel/40 p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <span className="text-sm font-medium">{pos}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {cfg.kind === 'fixed'
                        ? `固定岗 · ${cfg.fixedShift}班${cfg.takeRest === false ? ' · 不排休' : ''}`
                        : '轮班岗 · 半月倒班'}
                    </Badge>
                  </div>

                  {cfg.kind === 'fixed' && cfg.fixedTime ? (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-muted-foreground">上班时间</span>
                      <Input
                        type="time"
                        className="h-8 w-32"
                        value={timeStr(cfg.fixedTime.start)}
                        onChange={(e) =>
                          setPositionTime(pos, 'fixed', 'start', e.target.value)
                        }
                      />
                      <span>—</span>
                      <Input
                        type="time"
                        className="h-8 w-32"
                        value={timeStr(cfg.fixedTime.end)}
                        onChange={(e) =>
                          setPositionTime(pos, 'fixed', 'end', e.target.value)
                        }
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {(['早', '中', '晚'] as ShiftCode[]).map((code) => {
                        const t = cfg.shiftTimes?.[code];
                        if (!t) return null;
                        return (
                          <div key={code} className="flex items-center gap-1.5 text-xs">
                            <span className="w-5 font-medium">{code}</span>
                            <Input
                              type="time"
                              className="h-8 w-28"
                              value={t.start}
                              onChange={(e) =>
                                setPositionTime(pos, code, 'start', e.target.value)
                              }
                            />
                            <span className="text-muted-foreground">至</span>
                            <Input
                              type="time"
                              className="h-8 w-28"
                              value={t.end}
                              onChange={(e) =>
                                setPositionTime(pos, code, 'end', e.target.value)
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* 排班规则 */}
      <Card>
        <CardContent className="p-5">
          <div className="mb-4 text-sm font-medium">排班规则</div>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <RuleNum label="每月休息天数" value={draft.restDaysPerMonth} onChange={(v) => setNum('restDaysPerMonth', v)} />
            <RuleNum label="倒班周期(天)" value={draft.rotationDays} onChange={(v) => setNum('rotationDays', v)} />
            <RuleNum label="试岗天数" value={draft.trialDays} onChange={(v) => setNum('trialDays', v)} />
            <RuleNum label="试岗日工资(元)" value={draft.trialDailyWage} onChange={(v) => setNum('trialDailyWage', v)} />
            <RuleNum label="带训天数(排中班)" value={draft.mentorDays} onChange={(v) => setNum('mentorDays', v)} />
            <RuleNum label="加班单价(元/h)" value={draft.overtimeRate} onChange={(v) => setNum('overtimeRate', v)} />
            <RuleNum label="服务员通宵班补贴(元/晚班)" value={draft.nightAllowancePerNight} onChange={(v) => setNum('nightAllowancePerNight', v)} />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            其他硬性规则：早班调晚班需 1 天排休倒时差；周六周日与法定节假日不安排调休；前台/服务员每半月倒班，月休 4 天，同岗每天最多 1 人调休。
          </p>
        </CardContent>
      </Card>

      {/* 工资标准 */}
      <Card>
        <CardContent className="p-5">
          <div className="mb-4 text-sm font-medium">工资标准（元/月）</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th className="px-3 py-2 text-left font-medium">岗位</th>
                  <th className="px-3 py-2 text-right font-medium">基本工资</th>
                  <th className="px-3 py-2 text-right font-medium">全勤奖</th>
                  <th className="px-3 py-2 text-right font-medium">绩效奖金</th>
                  <th className="px-3 py-2 text-right font-medium">满勤合计</th>
                </tr>
              </thead>
              <tbody>
                {POSITIONS.map((pos) => (
                  <tr key={pos} className="border-t border-border/60">
                    <td className="px-3 py-2">{pos}</td>
                    <td className="px-2 py-2">
                      <MoneyInput value={draft.salary.base[pos]} onChange={(v) => setSalary('base', pos, v)} />
                    </td>
                    <td className="px-2 py-2">
                      <MoneyInput value={draft.salary.fullAttendance[pos]} onChange={(v) => setSalary('fullAttendance', pos, v)} />
                    </td>
                    <td className="px-2 py-2">
                      <MoneyInput value={draft.salary.performance[pos]} onChange={(v) => setSalary('performance', pos, v)} />
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-primary">
                      {draft.salary.base[pos] +
                        draft.salary.fullAttendance[pos] +
                        draft.salary.performance[pos]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            工资标准按岗位兜底；员工档案里可单独填写个人工资标准，优先于岗位默认。
          </p>
        </CardContent>
      </Card>

      {/* 充值提成规则 */}
      <Card>
        <CardContent className="p-5">
          <div className="mb-4 text-sm font-medium">充值提成规则</div>
          <div className="mb-3 text-xs text-muted-foreground">
            提成一律按充值金额自动计算并计入实发；店长/保洁/厨师无充值提成。
          </div>
          <div className="space-y-4">
            <div>
              <div className="mb-2 text-xs text-muted-foreground">
                前台阶梯（达到档位后按全额 × 比例）
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-muted-foreground">
                      <th className="px-3 py-2 text-left font-medium">充值金额 ≥（元）</th>
                      <th className="px-3 py-2 text-right font-medium">提成比例（%）</th>
                    </tr>
                  </thead>
                  <tbody>
                    {draft.commission.frontTiers.map((tier, i) => (
                      <tr key={i} className="border-t border-border/60">
                        <td className="px-2 py-2">
                          <MoneyInput
                            value={tier.threshold}
                            onChange={(v) =>
                              setDraft((d) => {
                                const next = structuredClone(d);
                                next.commission.frontTiers[i].threshold = v;
                                return next;
                              })
                            }
                          />
                        </td>
                        <td className="px-2 py-2">
                          <PercentInput
                            value={tier.rate * 100}
                            onChange={(v) =>
                              setDraft((d) => {
                                const next = structuredClone(d);
                                next.commission.frontTiers[i].rate = v / 100;
                                return next;
                              })
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground">
                服务员统一提成比例（%，无门槛）
              </span>
              <PercentInput
                value={draft.commission.waiterRate * 100}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    commission: { ...d.commission, waiterRate: v / 100 },
                  }))
                }
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 法定节假日配置 */}
      <HolidayManager />

      {/* 数据诊断与备份 */}
      <DataDoctor />
    </div>
  );
}

function dirty(a: Settings, b: Settings): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

function RuleNum({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs text-muted-foreground">{label}</label>
      <Input
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function MoneyInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <Input
      type="number"
      min={0}
      className="h-8 w-24 text-right font-mono"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

function PercentInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <Input
      type="number"
      min={0}
      step={0.1}
      className="h-8 w-24 text-right font-mono"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}
