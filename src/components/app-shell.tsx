'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import {
  CalendarDays,
  ClipboardCheck,
  LayoutDashboard,
  Menu,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useStore } from '@/lib/store';
import { MonthSwitcher } from '@/components/month-switcher';
import { Loading } from '@/components/loading';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: '数据看板', icon: LayoutDashboard },
  { href: '/employees', label: '员工管理', icon: Users },
  { href: '/schedule', label: '排班管理', icon: CalendarDays },
  { href: '/attendance', label: '考勤管理', icon: ClipboardCheck },
  { href: '/payroll', label: '工资管理', icon: Wallet },
  { href: '/settings', label: '系统设置', icon: Settings },
];

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-2">
      <span
        className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-[10px] bg-black"
        style={{
          boxShadow:
            '0 0 0 1px rgba(233,30,99,0.55), 0 0 10px rgba(233,30,99,0.55), 0 0 20px rgba(233,30,99,0.28)',
        }}
      >
        <Image
          src="/logo.jpg"
          alt="ShiftPay"
          width={36}
          height={36}
          priority
          className="h-9 w-9 rounded-md object-contain p-0.5"
        />
      </span>
      <div className="leading-tight">
        <div className="text-[15px] font-semibold tracking-wide text-white">
          ShiftPay
        </div>
        <div className="text-[11px] text-[#9A9AA5]">运营管理控制台</div>
      </div>
    </div>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-1 px-3">
      {NAV_ITEMS.map((item) => {
        const active =
          item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] transition-all duration-150',
              active
                ? 'bg-[rgba(233,30,99,0.14)] font-medium text-white'
                : 'text-[#B7B7C0] hover:bg-[rgba(255,255,255,0.05)] hover:text-white',
            )}
          >
            {active && (
              <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-[#E91E63] shadow-[0_0_8px_rgba(233,30,99,0.8)]" />
            )}
            <Icon
              className={cn(
                'h-[18px] w-[18px] transition-colors',
                active ? 'text-[#E91E63]' : 'text-[#9A9AA5] group-hover:text-white',
              )}
            />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { hydrated } = useStore();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-[#1A1A1F]">
      {/* 桌面侧边栏 */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-[rgba(255,255,255,0.08)] bg-[#151519] lg:flex">
        <div className="flex h-16 items-center border-b border-[rgba(255,255,255,0.06)]">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto py-4">
          <NavLinks />
        </div>
        <div className="border-t border-[rgba(255,255,255,0.06)] px-5 py-3 text-[11px] text-[#5C5C66]">
          数据本地存储 · v1.0
        </div>
      </aside>

      {/* 移动端抽屉 */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-[#151519]">
            <div className="flex h-16 items-center justify-between border-b border-[rgba(255,255,255,0.06)]">
              <Brand />
              <button
                className="mr-3 rounded-md p-1.5 text-[#9A9AA5] hover:bg-[rgba(255,255,255,0.06)]"
                onClick={() => setDrawerOpen(false)}
                aria-label="关闭菜单"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4">
              <NavLinks onNavigate={() => setDrawerOpen(false)} />
            </div>
          </aside>
        </div>
      )}

      {/* 主区域 */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-[rgba(255,255,255,0.08)] bg-[#1A1A1F]/90 px-4 backdrop-blur lg:px-6">
          <button
            className="rounded-md p-2 text-[#B7B7C0] hover:bg-[rgba(255,255,255,0.06)] lg:hidden"
            onClick={() => setDrawerOpen(true)}
            aria-label="打开菜单"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex-1">
            <MonthSwitcher />
          </div>
        </header>
        <main className="min-w-0 flex-1 px-4 py-5 lg:px-6 lg:py-6">
          {hydrated ? children : <Loading />}
        </main>
      </div>
    </div>
  );
}
