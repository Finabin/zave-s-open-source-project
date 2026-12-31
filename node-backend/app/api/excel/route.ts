import { NextResponse } from "next/server";
import { buildExcel } from "@/lib/excel-generator";

const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const FALLBACK_FILE_NAME = "excel-data.xlsx";

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { message: "请求体不是合法的 JSON" },
      { status: 400 },
    );
  }

  try {
    const result = await buildExcel(payload);
    if (!result.ok) {
      return NextResponse.json({ message: result.message }, { status: 400 });
    }

    return new Response(result.buffer, {
      status: 200,
      headers: {
        "Content-Type": XLSX_MIME,
        "Content-Disposition": `attachment; filename="${FALLBACK_FILE_NAME}"; filename*=UTF-8''${encodeURIComponent(result.fileName)}`,
        "Content-Length": String(result.buffer.byteLength),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[api/excel] 生成 Excel 失败", error);
    return NextResponse.json(
      { message: "生成 Excel 失败，请稍后重试" },
      { status: 500 },
    );
  }
}
