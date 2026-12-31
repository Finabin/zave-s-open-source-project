import axios from 'axios'
import dayjs from 'dayjs'
import type { GenerateExcelPayload, GeneratedExcelResult } from '../types/excel'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? ''
const REQUEST_TIMEOUT = 120_000
const HEALTH_CHECK_TIMEOUT = 5_000

export type ExcelServiceStatus = 'available' | 'unavailable'

/**
 * 探测 Excel 生成服务（后端）是否可用。
 */
export async function checkExcelService(): Promise<ExcelServiceStatus> {
  try {
    const response = await axios.get<{ ok?: boolean }>(
      `${API_BASE_URL}/api/excel/health`,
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

function parseFileName(contentDisposition: unknown): string {
  const fallback = `Excel数据_${dayjs().format('YYYYMMDD_HHmmss')}.xlsx`
  if (typeof contentDisposition !== 'string') {
    return fallback
  }

  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition)
  if (utf8Match) {
    try {
      return decodeURIComponent(utf8Match[1])
    } catch {
      // 编码异常时回退到普通文件名解析
    }
  }

  const plainMatch = /filename="?([^";]+)"?/i.exec(contentDisposition)
  return plainMatch?.[1] ?? fallback
}

async function readJsonErrorMessage(blob: Blob): Promise<string> {
  try {
    const payload: unknown = JSON.parse(await blob.text())
    if (
      typeof payload === 'object' &&
      payload !== null &&
      'message' in payload &&
      typeof payload.message === 'string'
    ) {
      return payload.message
    }
  } catch {
    // 非 JSON 响应，使用通用提示
  }
  return '生成 Excel 失败'
}

export async function generateExcel(
  payload: GenerateExcelPayload,
): Promise<GeneratedExcelResult> {
  const response = await axios.post<Blob>(`${API_BASE_URL}/api/excel`, payload, {
    responseType: 'blob',
    timeout: REQUEST_TIMEOUT,
    headers: { 'Content-Type': 'application/json' },
  })

  const contentType = response.headers['content-type']
  if (typeof contentType === 'string' && contentType.includes('application/json')) {
    throw new Error(await readJsonErrorMessage(response.data))
  }

  return {
    blob: response.data,
    fileName: parseFileName(response.headers['content-disposition']),
  }
}

export async function getExcelErrorMessage(error: unknown): Promise<string> {
  if (axios.isAxiosError(error)) {
    if (error.code === 'ECONNABORTED') {
      return '生成超时，请稍后重试'
    }

    const data: unknown = error.response?.data
    if (data instanceof Blob) {
      return readJsonErrorMessage(data)
    }
    if (
      typeof data === 'object' &&
      data !== null &&
      'message' in data &&
      typeof data.message === 'string'
    ) {
      return data.message
    }

    return error.message || '生成 Excel 失败'
  }

  if (error instanceof Error) {
    return error.message
  }
  return '生成 Excel 失败'
}
