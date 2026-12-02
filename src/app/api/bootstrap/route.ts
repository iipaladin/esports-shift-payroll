import { NextResponse } from "next/server";
import { query } from "@/lib/server/db";
import { getHolidaysAll, getSettings, listEmployees } from "@/lib/server/repo";

export const dynamic = "force-dynamic";

/** 启动引导：一次返回员工花名册 + 系统设置 + 最近排班月份（前端初始化数据源） */
export async function GET() {
  try {
    const [employees, settings, months, holidays] = await Promise.all([
      listEmployees(),
      getSettings(),
      query<{ ym: string }>(
        "SELECT DISTINCT ym FROM schedules ORDER BY ym DESC LIMIT 24"
      ),
      getHolidaysAll(),
    ]);
    return NextResponse.json({
      employees,
      settings,
      scheduleMonths: months.map((m) => m.ym),
      holidays,
    });
  } catch (e) {
    console.error("[api/bootstrap]", e);
    return NextResponse.json({ error: "加载基础数据失败" }, { status: 500 });
  }
}
