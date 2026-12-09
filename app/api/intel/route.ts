import { NextRequest, NextResponse } from "next/server";
import { readArchiveDates, readSnapshot, validArchiveDate } from "@/lib/snapshots";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const date = request.nextUrl.searchParams.get("date") ?? "latest";
  if (date !== "latest" && !validArchiveDate(date)) {
    return NextResponse.json({ error: "日期格式应为 YYYY-MM-DD。" }, { status: 400 });
  }
  try {
    const dates = await readArchiveDates();
    if (date !== "latest" && !dates.includes(date)) {
      return NextResponse.json({ error: "没有该日期的存档。" }, { status: 404 });
    }
    return NextResponse.json({ snapshot: await readSnapshot(date), dates }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "快照读取失败，请检查 data 目录后重试。" }, { status: 500 });
  }
}
