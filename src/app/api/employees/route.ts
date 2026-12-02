import { NextRequest, NextResponse } from "next/server";
import { audit } from "@/lib/server/audit";
import {
  createEmployee,
  listEmployees,
  type EmployeeInput,
} from "@/lib/server/repo";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const employees = await listEmployees();
    return NextResponse.json({ employees });
  } catch (e) {
    console.error("[api/employees GET]", e);
    return NextResponse.json({ error: "读取员工失败" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as EmployeeInput;
    if (!body.name || !body.position) {
      return NextResponse.json({ error: "缺少姓名或岗位" }, { status: 400 });
    }
    const created = await createEmployee(body);
    await audit("create", "employees", created.id, { after: created });
    return NextResponse.json({ employee: created });
  } catch (e) {
    console.error("[api/employees POST]", e);
    return NextResponse.json({ error: "新增员工失败" }, { status: 500 });
  }
}
