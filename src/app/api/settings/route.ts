import { NextRequest, NextResponse } from "next/server";
import { audit } from "@/lib/server/audit";
import { getSettings, putSettings } from "@/lib/server/repo";
import type { Settings } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const settings = await getSettings();
    return NextResponse.json({ settings });
  } catch (e) {
    console.error("[api/settings GET]", e);
    return NextResponse.json({ error: "读取设置失败" }, { status: 500 });
  }
}

/** PUT /api/settings 保存完整设置（班次时间/全局参数/提成规则/岗位工资标准） */
export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as { settings?: Settings };
    if (!body.settings) {
      return NextResponse.json({ error: "缺少 settings" }, { status: 400 });
    }
    const before = await getSettings();
    await putSettings(body.settings);
    await audit("update", "settings", "global", {
      before: {
        restDaysPerMonth: before.restDaysPerMonth,
        overtimeRate: before.overtimeRate,
        trialDailyWage: before.trialDailyWage,
        commission: before.commission,
        salary: before.salary,
      },
      after: {
        restDaysPerMonth: body.settings.restDaysPerMonth,
        overtimeRate: body.settings.overtimeRate,
        trialDailyWage: body.settings.trialDailyWage,
        commission: body.settings.commission,
        salary: body.settings.salary,
      },
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[api/settings PUT]", e);
    return NextResponse.json({ error: "保存设置失败" }, { status: 500 });
  }
}
