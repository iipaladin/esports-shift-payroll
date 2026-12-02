import { NextRequest, NextResponse } from "next/server";
import { audit } from "@/lib/server/audit";
import {
  clearAttendanceOverrides,
  upsertAttendance,
  type AttendanceUpsert,
} from "@/lib/server/repo";

export const dynamic = "force-dynamic";

/** PUT /api/attendance 考勤录入/覆盖：{ ym, empId, ...patch } */
export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as AttendanceUpsert & {
      ym?: string;
      empId?: string;
    };
    if (!body.ym || !body.empId) {
      return NextResponse.json({ error: "缺少 ym/empId" }, { status: 400 });
    }
    const { ym, empId, ...patch } = body;
    await upsertAttendance(empId, ym, patch);
    await audit("update", "attendance", `${empId}:${ym}`, { after: patch });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[api/attendance PUT]", e);
    return NextResponse.json({ error: "保存考勤失败" }, { status: 500 });
  }
}

/** DELETE /api/attendance?ym= 清除当月全部逐日考勤覆盖 */
export async function DELETE(req: NextRequest) {
  try {
    const ym = req.nextUrl.searchParams.get("ym");
    if (!ym) return NextResponse.json({ error: "缺少 ym" }, { status: 400 });
    await clearAttendanceOverrides(ym);
    await audit("update", "attendance", ym, { note: "清除当月逐日考勤覆盖" });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[api/attendance DELETE]", e);
    return NextResponse.json({ error: "清除考勤覆盖失败" }, { status: 500 });
  }
}
