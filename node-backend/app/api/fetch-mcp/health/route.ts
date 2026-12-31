import { NextResponse } from "next/server";

/**
 * 健康检查接口：前端首页通过该接口探测 Excel 生成服务是否可用。
 */
export async function GET() {
  return NextResponse.json(
    { ok: true, service: "fetch-mcp", timestamp: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
