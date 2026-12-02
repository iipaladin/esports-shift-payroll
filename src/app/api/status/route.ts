import { NextResponse } from "next/server";
import { query } from "@/lib/server/db";

export const dynamic = "force-dynamic";

interface CountRow {
  c: number;
}

/** GET /api/status — 云端数据库各表规模（设置页状态卡片用） */
export async function GET(): Promise<NextResponse> {
  try {
    const [emp] = await query<CountRow>("SELECT COUNT(*) AS c FROM employees");
    const [sch] = await query<CountRow>("SELECT COUNT(*) AS c FROM schedules");
    const [att] = await query<CountRow>("SELECT COUNT(*) AS c FROM attendance");
    const [pay] = await query<CountRow>("SELECT COUNT(*) AS c FROM payroll");
    const [log] = await query<CountRow>("SELECT COUNT(*) AS c FROM audit_log");
    const months = await query<{ ym: string; c: number }>(
      "SELECT ym, COUNT(*) AS c FROM schedules GROUP BY ym ORDER BY ym DESC"
    );
    return NextResponse.json({
      ok: true,
      employees: emp?.c ?? 0,
      schedules: sch?.c ?? 0,
      attendance: att?.c ?? 0,
      payroll: pay?.c ?? 0,
      auditLog: log?.c ?? 0,
      months,
    });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}
