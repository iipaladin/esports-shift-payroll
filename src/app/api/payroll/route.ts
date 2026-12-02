import { NextRequest, NextResponse } from "next/server";
import { audit } from "@/lib/server/audit";
import {
  getPayrollStatus,
  savePayrollSnapshot,
  upsertPayrollEntry,
  type PayrollEntryUpsert,
  type PayrollSnapshotRow,
} from "@/lib/server/repo";

export const dynamic = "force-dynamic";

/** GET /api/payroll?ym= 返回当月每人的工资状态（draft/confirmed/paid） */
export async function GET(req: NextRequest) {
  try {
    const ym = req.nextUrl.searchParams.get("ym");
    if (!ym) return NextResponse.json({ error: "缺少 ym" }, { status: 400 });
    const status = await getPayrollStatus(ym);
    return NextResponse.json({ status });
  } catch (e) {
    console.error("[api/payroll GET]", e);
    return NextResponse.json({ error: "读取工资状态失败" }, { status: 500 });
  }
}

/** PUT /api/payroll 工资条目手填项：{ ym, empId, ...patch } */
export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as PayrollEntryUpsert & {
      ym?: string;
      empId?: string;
    };
    if (!body.ym || !body.empId) {
      return NextResponse.json({ error: "缺少 ym/empId" }, { status: 400 });
    }
    const { ym, empId, ...patch } = body;
    await upsertPayrollEntry(empId, ym, patch);
    await audit("update", "payroll", `${empId}:${ym}`, { after: patch });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[api/payroll PUT]", e);
    return NextResponse.json({ error: "保存工资条目失败" }, { status: 500 });
  }
}

/** POST /api/payroll 保存整月工资快照：{ ym, rows: PayrollSnapshotRow[], payStatus?: "draft" | "confirmed" }（默认 confirmed） */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      ym?: string;
      rows?: PayrollSnapshotRow[];
      payStatus?: "draft" | "confirmed";
    };
    if (!body.ym || !Array.isArray(body.rows)) {
      return NextResponse.json({ error: "缺少 ym/rows" }, { status: 400 });
    }
    const payStatus = body.payStatus === "draft" ? "draft" : "confirmed";
    const n = await savePayrollSnapshot(body.ym, body.rows, payStatus);
    await audit(payStatus === "draft" ? "save_draft" : "confirm", "payroll", body.ym, {
      after: { rows: n, total: body.rows.reduce((s, r) => s + r.grossPay, 0), payStatus },
    });
    return NextResponse.json({ ok: true, count: n, payStatus });
  } catch (e) {
    console.error("[api/payroll POST]", e);
    return NextResponse.json({ error: "保存工资表失败" }, { status: 500 });
  }
}
