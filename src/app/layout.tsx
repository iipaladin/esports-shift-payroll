import type { Metadata } from 'next';
import './globals.css';
import { StoreProvider } from '@/lib/store';
import { AppShell } from '@/components/app-shell';
import { Toaster } from '@/components/ui/sonner';

export const metadata: Metadata = {
  title: {
    default: 'ShiftPay · 排班考勤工资管理系统',
    template: '%s | ShiftPay',
  },
  description:
    '面向电竞馆 / 网咖等线下门店的排班、考勤、工资一体化管理系统。',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body>
        <StoreProvider>
          <AppShell>{children}</AppShell>
          <Toaster position="top-center" richColors />
        </StoreProvider>
      </body>
    </html>
  );
}
