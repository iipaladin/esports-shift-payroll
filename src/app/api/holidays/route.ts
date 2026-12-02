import { NextRequest, NextResponse } from "next/server";
import { audit } from "@/lib/server/audit";
import { getHolidaysAll, setHolidays } from "@/lib/server/repo";

export const dynamic = "force-dynamic";

/** GET /api/holidays 返回全部节假日配置 { "YYYY-MM-DD": name } */
export async function GET() {
  try {
    const holidays = await getHolidaysAll();
    return NextResponse.json({ holidays });
  } catch (e) {
    console.error("[api/holidays]", e);
    return NextResponse.json({ error: "读取节假日配置失败" }, { status: 500 });
  }
}

/** POST /api/holidays 覆写某年整年配置，body: { year: number, items: [{ day, name }] } */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      year?: number;
      items?: { day: string; name: string }[];
    };
    if (typeof body.year !== "number" || !Array.isArray(body.items)) {
      return NextResponse.json({ error: "缺少 year/items" }, { status: 400 });
    }
    await setHolidays(body.year, body.items);
    await audit("update", "holiday_defs", String(body.year), { after: body.items });
    return NextResponse.json({ ok: true, count: body.items.length });
  } catch (e) {
    console.error("[api/holidays POST]", e);
    return NextResponse.json({ error: "保存节假日配置失败" }, { status: 500 });
  }
}