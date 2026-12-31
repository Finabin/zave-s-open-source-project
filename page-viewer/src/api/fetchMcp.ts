import axios from 'axios'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? ''
const REQUEST_TIMEOUT = 120_000
const HEALTH_CHECK_TIMEOUT = 5_000

export type FetchMcpServiceStatus = 'available' | 'unavailable'

/**
 * 探测 Fetch MCP 抓取服务（后端）是否可用。
 */
export async function checkFetchMcpService(): Promise<FetchMcpServiceStatus> {
  try {
    const response = await axios.get<{ ok?: boolean }>(
      `${API_BASE_URL}/api/fetch-mcp/health`,
      {
        timeout: HEALTH_CHECK_TIMEOUT,
        headers: { Accept: 'application/json' },
      },
    )
    if (response.status !== 200) {
      return 'unavailable'
    }
    const contentType = response.headers['content-type']
    if (
      typeof contentType === 'string' &&
      contentType.includes('application/json')
    ) {
      const ok = response.data?.ok
      return ok === undefined || ok === true ? 'available' : 'unavailable'
    }
    // 响应不是 JSON，说明请求被重定向到了其他页面，视为不可用
    return 'unavailable'
  } catch {
    return 'unavailable'
  }
}

/**
 * 抓取网页并转换为 Markdown：后端已实现，响应为纯文本 Markdown，
 * 失败时返回 JSON { message }。
 */
export interface FetchMcpPayload {
  /** 待抓取的网页地址（http/https） */
  url: string
}

export async function fetchAsMarkdown(payload: FetchMcpPayload): Promise<string> {
  const response = await axios.post<string>(
    `${API_BASE_URL}/api/fetch-mcp`,
    payload,
    {
      responseType: 'text',
      timeout: REQUEST_TIMEOUT,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/markdown, text/plain',
      },
    },
  )
  return typeof response.data === 'string' ? response.data : ''
}

export function getFetchMcpErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (error.code === 'ECONNABORTED') {
      return '抓取超时，请稍后重试'
    }

    const data: unknown = error.response?.data
    if (typeof data === 'string' && data) {
      try {
        const parsed: unknown = JSON.parse(data)
        if (
          typeof parsed === 'object' &&
          parsed !== null &&
          'message' in parsed &&
          typeof parsed.message === 'string'
        ) {
          return parsed.message
        }
      } catch {
        // 非 JSON 响应，使用通用提示
      }
    }
    if (
      typeof data === 'object' &&
      data !== null &&
      'message' in data &&
      typeof data.message === 'string'
    ) {
      return data.message
    }

    return error.message || '抓取失败，请稍后重试'
  }

  if (error instanceof Error) {
    return error.message
  }
  return '抓取失败，请稍后重试'
}
