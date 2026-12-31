import { NextResponse } from "next/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  StdioClientTransport,
  type StdioServerParameters,
} from "@modelcontextprotocol/sdk/client/stdio.js";

const MAX_URL_LENGTH = 2048;
const MAX_RESPONSE_CHARS = 20_000;
/**
 * 默认使用 mcp-fetch-server@1.2.0（提供 fetch_markdown 工具，参数 url/max_length/start_index）。
 * 可通过环境变量 FETCH_MCP_COMMAND / FETCH_MCP_ARGS 替换为其他 Fetch MCP 实现。
 */
const DEFAULT_COMMAND = "npx";
const DEFAULT_ARGS = ["-y", "mcp-fetch-server@1.2.0"];
const FETCH_TOOL_NAME = "fetch_markdown";
const CONNECT_TIMEOUT = 30_000;
const FETCH_TIMEOUT = 60_000;

type FetchPayload = {
  url: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function readPayload(raw: unknown): FetchPayload | null {
  if (!isRecord(raw)) {
    return null;
  }
  const url = typeof raw.url === "string" ? raw.url.trim() : "";
  if (!url || url.length > MAX_URL_LENGTH || !isValidHttpUrl(url)) {
    return null;
  }
  return { url };
}

function buildEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === "string") {
      env[key] = value;
    }
  }
  return env;
}

function buildServerParams(): StdioServerParameters {
  const command = process.env.FETCH_MCP_COMMAND || DEFAULT_COMMAND;
  const rawArgs = process.env.FETCH_MCP_ARGS;
  const args = rawArgs
    ? rawArgs.split(/\s+/).filter(Boolean)
    : DEFAULT_ARGS;
  return {
    command,
    args,
    env: buildEnv(),
    stderr: "pipe",
  };
}

function extractText(content: unknown): string {
  if (!Array.isArray(content)) {
    return "";
  }
  return content
    .filter(
      (item): item is { type: "text"; text: string } =>
        isRecord(item) &&
        item.type === "text" &&
        typeof item.text === "string",
    )
    .map((item) => item.text)
    .join("\n");
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { message: "请求体不是合法的 JSON" },
      { status: 400 },
    );
  }

  const payload = readPayload(raw);
  if (!payload) {
    return NextResponse.json(
      { message: "请输入合法的 http/https 网页地址" },
      { status: 400 },
    );
  }

  const transport = new StdioClientTransport(buildServerParams());
  const client = new Client(
    {
      name: "your-node-backend",
      version: "1.0.0",
    },
    {
      capabilities: {},
    },
  );

  try {
    await withTimeout(client.connect(transport), CONNECT_TIMEOUT, "连接抓取服务超时");

    const result = await withTimeout(
      client.callTool({
        name: FETCH_TOOL_NAME,
        arguments: {
          url: payload.url,
          max_length: MAX_RESPONSE_CHARS,
          start_index: 0,
        },
      }),
      FETCH_TIMEOUT,
      "抓取超时",
    );

    if (result.isError) {
      const detail = extractText(result.content);
      return NextResponse.json(
        { message: detail || "抓取失败，请检查网页地址是否可访问" },
        { status: 400 },
      );
    }

    const text = extractText(result.content);
    if (!text) {
      return NextResponse.json(
        { message: "抓取结果为空，请稍后重试" },
        { status: 502 },
      );
    }

    return new Response(text, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Length": String(Buffer.byteLength(text, "utf-8")),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[api/fetch-mcp] 抓取失败", error);
    return NextResponse.json(
      { message: "抓取失败，请稍后重试" },
      { status: 500 },
    );
  } finally {
    await client.close().catch(() => {});
  }
}
