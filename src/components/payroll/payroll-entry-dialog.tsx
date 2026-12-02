'use client';

import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useStore } from '@/lib/store';
import { commissionFor } from '@/lib/payroll-engine';
import type { Employee } from '@/lib/types';

interface PayrollEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: Employee | null;
  /** 节假日工资（引擎按排班+节假日表自动计算，只读展示） */
  holidayPay?: number;
  holidayDays?: number;
}

interface FormState {
  recharge: string;
  overtimeHours: string;
  managerAllowance: string;
  performanceAdjust: string;
  mealBonus: string;
  excellenceBonus: string;
  deduction: string;
  note: string;
}

export function PayrollEntryDialog({
  open,
  onOpenChange,
  employee,
  holidayPay,
  holidayDays,
}: PayrollEntryDialogProps) {
  const { monthData, settings, setPayrollEntry } = useStore();
  const [form, setForm] = useState<FormState>({
    recharge: '',
    overtimeHours: '',
    managerAllowance: '',
    performanceAdjust: '',
    mealBonus: '',
    excellenceBonus: '',
    deduction: '',
    note: '',
  });

  useEffect(() => {
    if (!employee) return;
    const pay = monthData.payroll[employee.id];
    const extra = monthData.attendanceExtra[employee.id];
    const defaultManager =
      employee.managerLevel === '无'
        ? 0
        : settings.managerAllowance[employee.managerLevel];
    // 餐食提成默认：厨师200，其他岗位0
    const defaultMeal = employee.position === '厨师' ? 200 : 0;
    setForm({
      recharge: pay?.recharge ? String(pay.recharge) : '',
      overtimeHours:
        pay?.overtimeHours != null && pay.overtimeHours > 0
          ? String(pay.overtimeHours)
          : extra?.overtimeHours
          ? String(extra.overtimeHours)
          : '',
      managerAllowance: pay != null ? String(pay.managerAllowance) : String(defaultManager),
      performanceAdjust:
        pay?.performanceAdjust != null && pay.performanceAdjust !== 0
          ? String(pay.performanceAdjust)
          : '',
      mealBonus: pay != null ? String(pay.mealBonus ?? 0) : String(defaultMeal),
      excellenceBonus:
        pay?.excellenceBonus != null && pay.excellenceBonus > 0
          ? String(pay.excellenceBonus)
          : '',
      deduction:
        pay?.deduction != null && pay.deduction > 0
          ? String(pay.deduction)
          : extra?.deduction
          ? String(extra.deduction)
          : '',
      note: pay?.note ?? '',
    });
  }, [employee, open, monthData, settings]);

  if (!employee) return null;

  const update = (key: keyof FormState, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  const handleSave = () => {
    setPayrollEntry(employee.id, {
      recharge: Number(form.recharge) || 0,
      overtimeHours: Number(form.overtimeHours) || 0,
      nightAllowance: 0, // 通宵补贴由排班晚班自动统计
      managerAllowance: Number(form.managerAllowance) || 0,
      // 绩效增减允许负数，不能用 || 0 吞掉负值
      performanceAdjust: form.performanceAdjust === '' ? 0 : Number(form.performanceAdjust),
      mealBonus: Number(form.mealBonus) || 0,
      excellenceBonus: Number(form.excellenceBonus) || 0,
      deduction: Number(form.deduction) || 0,
      note: form.note,
    });
    onOpenChange(false);
  };

  const showRecharge =
    employee.position === '前台' || employee.position === '服务员';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            编辑工资项 · {employee.name}
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              {employee.position}
            </span>
          </DialogTitle>
          <DialogDescription>
            {showRecharge
              ? '提成按充值金额自动计算：前台阶梯（≥1.5万2% / ≥2.6万3.5% / ≥3万5%），服务员统一 5% 无门槛。'
              : '该岗位无充值提成。'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {showRecharge && (
            <NumField
              label={
                employee.position === '前台'
                  ? '充值金额（元）· 前台阶梯提成'
                  : '充值金额（元）· 服务员统一5%'
              }
              value={form.recharge}
              onChange={(v) => update('recharge', v)}
              placeholder="0"
            />
          )}
          {showRecharge && (
            <div className="rounded-md border border-white/10 bg-white/5 px-3 py-2 text-sm">
              <span className="text-muted-foreground">提成（自动计算）：</span>
              <span className="font-mono font-medium">
                {commissionFor(
                  employee.position,
                  Number(form.recharge) || 0,
                  settings.commission
                )}{' '}
                元
              </span>
            </div>
          )}
          {typeof holidayPay === 'number' && holidayPay > 0 && (
            <div className="rounded-md border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-sm">
              <span className="text-muted-foreground">
                节假日工资（节假日{holidayDays ?? 0}天·三倍）：
              </span>
              <span className="font-mono font-medium text-emerald-300">
                {holidayPay} 元
              </span>
            </div>
          )}
          <NumField
            label="加班时长（小时）· 10元/小时"
            value={form.overtimeHours}
            onChange={(v) => update('overtimeHours', v)}
            placeholder="默认取考勤表"
            step="0.5"
          />
          <NightInfo
            isWaiter={employee.position === '服务员'}
            monthData={monthData}
            employeeId={employee.id}
            perNight={settings.nightAllowancePerNight}
          />
          <NumField
            label="管理岗补贴（元）· 可担任500/培养中300"
            value={form.managerAllowance}
            onChange={(v) => update('managerAllowance', v)}
            placeholder="临时顶替不另计"
          />
          <NumField
            label="绩效考核费用增减（元）· 正数奖励 / 负数扣减"
            value={form.performanceAdjust}
            onChange={(v) => update('performanceAdjust', v)}
            placeholder="0"
            signed
          />
          <NumField
            label="餐食提成（元）· 手动填写"
            value={form.mealBonus}
            onChange={(v) => update('mealBonus', v)}
            placeholder={employee.position === '厨师' ? '200' : '0'}
          />
          <NumField
            label="优秀员工奖励（元）· 全员可填，固定发放"
            value={form.excellenceBonus}
            onChange={(v) => update('excellenceBonus', v)}
            placeholder="0"
          />
          <NumField
            label="扣款（元）"
            value={form.deduction}
            onChange={(v) => update('deduction', v)}
            placeholder="默认取考勤表扣费"
          />
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">备注</Label>
            <Input
              value={form.note}
              onChange={(e) => update('note', e.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button onClick={handleSave}>保存</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NightInfo({
  isWaiter,
  monthData,
  employeeId,
  perNight,
}: {
  isWaiter: boolean;
  monthData: ReturnType<typeof useStore>['monthData'];
  employeeId: string;
  perNight: number;
}) {
  const nightCount = isWaiter
    ? Object.entries(monthData.schedule[employeeId] ?? {}).filter(
        ([, code]) => code === '晚'
      ).length
    : 0;
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">
        通宵班补贴（仅服务员·按排班自动统计）
      </Label>
      <div className="flex h-9 items-center justify-between rounded-md border border-white/10 bg-white/5 px-3 text-sm">
        <span className="text-muted-foreground">
          {isWaiter ? `晚班 ${nightCount} 天` : '前台晚班不算通宵班'}
        </span>
        <span className="font-mono text-[#A78BFA]">
          {isWaiter ? `${nightCount} × ${perNight} = ${nightCount * perNight} 元` : '0 元'}
        </span>
      </div>
    </div>
  );
}

function NumField({
  label,
  value,
  onChange,
  placeholder,
  step = '1',
  signed = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  step?: string;
  signed?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Input
        type="number"
        step={step}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        {...(signed ? {} : { min: 0 })}
      />
    </div>
  );
}
