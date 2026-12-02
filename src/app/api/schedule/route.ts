import { NextRequest, NextResponse } from "next/server";
import { audit } from "@/lib/server/audit";
import {
  getMonth,
  importScheduleRows,
  replaceSchedule,
  upsertCell,
} from "@/lib/server/repo";
import type { CellCode, MonthData } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * POST /api/schedule
 * - action=replace：整月替换（保存/自动排班/清除），body { ym, schedule, source }
 * - action=import：按 emp_id+ym+day upsert（Excel 导入），body.rows: {empId, day, code}[]
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: string;
      ym?: string;
      schedule?: MonthData["schedule"];
      source?: "manual" | "system";
      rows?: { empId: number; day: number; code: string }[];
    };
    if (!body.ym || !/^\d{4}-\d{2}$/.test(body.ym)) {
      return NextResponse.json({ error: "缺少有效 ym" }, { status: 400 });
    }
    if (body.action === "import") {
      const rows = Array.isArray(body.rows) ? body.rows : [];
      if (rows.length === 0) {
        return NextResponse.json({ error: "导入行为空" }, { status: 400 });
      }
      const n = await importScheduleRows(body.ym, rows);
      await audit("import", "schedules", body.ym, {
        after: { rows: n, sample: rows.slice(0, 5) },
      });
      return NextResponse.json({ ok: true, count: n });
    }
    // 默认整月替换
    const result = await replaceSchedule(
      body.ym,
      body.schedule ?? {},
      body.source ?? "manual"
    );
    await audit("replace", "schedules", body.ym, {
      before: { rows: result.before },
      after: { rows: result.after },
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    console.error("[api/schedule POST]", e);
    return NextResponse.json({ error: "保存排班失败" }, { status: 500 });
  }
}

/** PUT /api/schedule 单格编辑：{ ym, empId, day, code|null } */
export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      ym?: string;
      empId?: string;
      day?: number;
      code?: CellCode | null;
    };
    if (!body.ym || !body.empId || !body.day) {
      return NextResponse.json({ error: "缺少 ym/empId/day" }, { status: 400 });
    }
    const beforeMonth = await getMonth(body.ym);
    const before = beforeMonth.schedule[body.empId]?.[body.day] ?? null;
    await upsertCell(body.empId, body.ym, body.day, body.code ?? null);
    await audit(
      body.code ? "update" : "delete",
      "schedules",
      `${body.empId}:${body.ym}:${body.day}`,
      { before: { code: before }, after: { code: body.code ?? null } }
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[api/schedule PUT]", e);
    return NextResponse.json({ error: "保存班次失败" }, { status: 500 });
  }
}
