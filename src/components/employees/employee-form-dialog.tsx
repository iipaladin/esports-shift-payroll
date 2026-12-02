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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { POSITIONS } from '@/lib/constants';
import type { Employee, ManagerLevel, Position } from '@/lib/types';

interface EmployeeFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: Employee | null; // null 表示新增
  defaultPosition?: Position;
  onSubmit: (data: Omit<Employee, 'id'>, id?: string) => void;
}

interface FormState {
  name: string;
  position: Position;
  hireDate: string;
  phone: string;
  idCard: string;
  bankAccount: string;
  bankName: string;
  managerLevel: ManagerLevel;
  active: boolean;
  leaveDate: string;
  baseSalary: number;
  attendanceBonus: number;
  perfBonus: number;
  nightSubsidy: number;
  manageSubsidy: number;
}

const todayStr = (): string => new Date().toISOString().slice(0, 10);

const emptyForm = (position: Position = '前台'): FormState => ({
  name: '',
  position,
  hireDate: todayStr(),
  phone: '',
  idCard: '',
  bankAccount: '',
  bankName: '',
  managerLevel: '无',
  active: true,
  leaveDate: '',
  baseSalary: 0,
  attendanceBonus: 0,
  perfBonus: 0,
  nightSubsidy: 0,
  manageSubsidy: 0,
});

export function EmployeeFormDialog({
  open,
  onOpenChange,
  employee,
  defaultPosition,
  onSubmit,
}: EmployeeFormDialogProps) {
  const [form, setForm] = useState<FormState>(emptyForm(defaultPosition));

  useEffect(() => {
    if (employee) {
      setForm({
        name: employee.name,
        position: employee.position,
        hireDate: employee.hireDate,
        phone: employee.phone,
        idCard: employee.idCard,
        bankAccount: employee.bankAccount,
        bankName: employee.bankName,
        managerLevel: employee.managerLevel ?? '无',
        active: employee.active,
        leaveDate: employee.leaveDate ?? '',
        baseSalary: employee.baseSalary,
        attendanceBonus: employee.attendanceBonus,
        perfBonus: employee.perfBonus,
        nightSubsidy: employee.nightSubsidy,
        manageSubsidy: employee.manageSubsidy,
      });
    } else {
      setForm(emptyForm(defaultPosition));
    }
  }, [employee, open, defaultPosition]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
  };

  const handleSubmit = () => {
    if (!form.name.trim()) return;
    onSubmit(
      {
        name: form.name.trim(),
        position: form.position,
        hireDate: form.hireDate,
        phone: form.phone.trim(),
        idCard: form.idCard.trim(),
        bankAccount: form.bankAccount.trim(),
        bankName: form.bankName.trim(),
        managerLevel: form.managerLevel,
        active: !form.leaveDate,
        leaveDate: form.leaveDate || undefined,
        baseSalary: form.baseSalary,
        attendanceBonus: form.attendanceBonus,
        perfBonus: form.perfBonus,
        nightSubsidy: form.nightSubsidy,
        manageSubsidy: form.manageSubsidy,
      },
      employee?.id
    );
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{employee ? '编辑员工' : '新增员工'}</DialogTitle>
          <DialogDescription>
            填写员工基本信息与工资发放账户，带 * 为必填。
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-4 py-2">
          <Field label="姓名*">
            <Input
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              placeholder="员工姓名"
            />
          </Field>
          <Field label="岗位*">
            <Select
              value={form.position}
              onValueChange={(v) => update('position', v as Position)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {POSITIONS.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="入职日期">
            <Input
              type="date"
              value={form.hireDate}
              onChange={(e) => update('hireDate', e.target.value)}
            />
          </Field>
          <Field label="离职日期（留空=在职）">
            <Input
              type="date"
              value={form.leaveDate}
              onChange={(e) => update('leaveDate', e.target.value)}
            />
          </Field>
          <Field label="手机号">
            <Input
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
              placeholder="11 位手机号"
            />
          </Field>
          <Field label="身份证号" full>
            <Input
              value={form.idCard}
              onChange={(e) => update('idCard', e.target.value)}
            />
          </Field>
          <Field label="银行账号">
            <Input
              value={form.bankAccount}
              onChange={(e) => update('bankAccount', e.target.value)}
            />
          </Field>
          <Field label="开户行">
            <Input
              value={form.bankName}
              onChange={(e) => update('bankName', e.target.value)}
              placeholder="如 工商银行"
            />
          </Field>
          <Field label="管理岗等级" full>
            <Select
              value={form.managerLevel}
              onValueChange={(v) => update('managerLevel', v as ManagerLevel)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="无">无</SelectItem>
                <SelectItem value="可担任">可担任</SelectItem>
                <SelectItem value="培养中">培养中</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="基本工资(元/月)">
            <Input
              type="number"
              min={0}
              value={form.baseSalary}
              onChange={(e) => update('baseSalary', Number(e.target.value))}
            />
          </Field>
          <Field label="考勤工资(元/月)">
            <Input
              type="number"
              min={0}
              value={form.attendanceBonus}
              onChange={(e) => update('attendanceBonus', Number(e.target.value))}
            />
          </Field>
          <Field label="绩效奖金(元/月)">
            <Input
              type="number"
              min={0}
              value={form.perfBonus}
              onChange={(e) => update('perfBonus', Number(e.target.value))}
            />
          </Field>
          <Field label="通宵补贴(元/月)">
            <Input
              type="number"
              min={0}
              value={form.nightSubsidy}
              onChange={(e) => update('nightSubsidy', Number(e.target.value))}
            />
          </Field>
          <Field label="管理岗补贴(元/月)">
            <Input
              type="number"
              min={0}
              value={form.manageSubsidy}
              onChange={(e) => update('manageSubsidy', Number(e.target.value))}
            />
          </Field>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button onClick={handleSubmit} disabled={!form.name.trim()}>
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  children,
  full,
}: {
  label: string;
  children: React.ReactNode;
  full?: boolean;
}) {
  return (
    <div className={full ? 'col-span-2 space-y-1.5' : 'space-y-1.5'}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
