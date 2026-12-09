import { NextRequest, NextResponse } from "next/server";
import { readArchiveDates } from "@/lib/snapshots";
import { refreshIntel } from "@/scripts/fetch-intel";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isLoopback(hostname: string) {
  return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostname.toLowerCase());
}

export async function POST(request: NextRequest) {
  if (process.env.VERCEL || !isLoopback(request.nextUrl.hostname)) {
    return NextResponse.json({
      error: "此部署使用只读快照。可在 GitHub Actions 运行 Daily Intel Fetch，或等候北京时间 07:30 / 19:30 的计划同步。",
    }, { status: 403 });
  }
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  try {
    if (!host || !isLoopback(new URL(`http://${host}`).hostname) ||
        (origin && new URL(origin).host !== host) || request.headers.get("sec-fetch-site") === "cross-site") {
      return NextResponse.json({ error: "请从本机终端页面执行刷新。" }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "无法识别请求来源。" }, { status: 403 });
  }

  try {
    const snapshot = await refreshIntel();
    return NextResponse.json({ snapshot, dates: await readArchiveDates() }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EROFS" || code === "EACCES" || code === "EPERM") {
      return NextResponse.json({ error: "当前目录无法写入。请在 GitHub Actions 运行 Daily Intel Fetch 后重新部署。" }, { status: 403 });
    }
    if (code === "ELOCKED" || code === "EBUSY") {
      return NextResponse.json({ error: "采集正在进行，请稍后查看最新快照。" }, { status: 409 });
    }
    return NextResponse.json({ error: "刷新未完成。请查看服务端日志或运行 npm run fetch 检查详情。" }, { status: 500 });
  }
}
