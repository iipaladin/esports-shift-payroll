import { NextRequest, NextResponse } from "next/server";
import { audit } from "@/lib/server/audit";
import {
  getEmployee,
  updateEmployee,
  type EmployeeInput,
} from "@/lib/server/repo";

export const dynamic = "force-dynamic";

export async function PUT(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await ctx.params;
    const patch = (await req.json()) as Partial<EmployeeInput>;
    const before = await getEmployee(id);
    if (!before) {
      return NextResponse.json({ error: "员工不存在" }, { status: 404 });
    }
    const after = await updateEmployee(id, patch);
    await audit("update", "employees", id, { before, after });
    return NextResponse.json({ employee: after });
  } catch (e) {
    console.error("[api/employees/:id PUT]", e);
    return NextResponse.json({ error: "更新员工失败" }, { status: 500 });
  }
}
