import { NextRequest, NextResponse } from "next/server";
import { getMonth } from "@/lib/server/repo";

export const dynamic = "force-dynamic";

/** 月度数据：排班 + 考勤覆盖/补充 + 工资手填项 + 保存时间 */
export async function GET(req: NextRequest) {
  try {
    const ym = req.nextUrl.searchParams.get("ym");
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) {
      return NextResponse.json({ error: "缺少有效 ym 参数" }, { status: 400 });
    }
    const bundle = await getMonth(ym);
    return NextResponse.json(bundle);
  } catch (e) {
    console.error("[api/month GET]", e);
    return NextResponse.json({ error: "读取月度数据失败" }, { status: 500 });
  }
}
