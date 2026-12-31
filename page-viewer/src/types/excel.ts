import type { Dayjs } from 'dayjs'

export type ColumnType = 'number' | 'time'

export type NumberValueMode = 'fixed' | 'random'

export type TimeIntervalUnit = 'second' | 'minute' | 'hour' | 'day' | 'month'

export interface NumberColumnPayload {
  name: string
  type: 'number'
  unit?: string
  /** fixed：每行写入固定值，仅使用 value；random：在 min ~ max 间随机，使用 min/max/decimals */
  mode: NumberValueMode
  value?: number
  min?: number
  max?: number
  decimals?: number
}

export interface TimeColumnPayload {
  name: string
  type: 'time'
  unit?: string
  startTime: string
  endTime: string
  interval: TimeIntervalUnit
}

export type ColumnPayload = NumberColumnPayload | TimeColumnPayload

export interface GenerateExcelPayload {
  /** 导出文件名称；留空时由后端按“当日日期_随机四位编号”生成 */
  fileName?: string
  rowCount: number
  columns: ColumnPayload[]
}

export interface ColumnFormValue {
  name?: string
  type?: ColumnType
  unit?: string
  mode?: NumberValueMode
  value?: number | null
  min?: number | null
  max?: number | null
  decimals?: number | null
  interval?: TimeIntervalUnit
  timeRange?: [Dayjs, Dayjs] | null
}

export interface ExcelFormValues {
  fileName?: string
  rowCount?: number | null
  /** 指定行数控制列的索引，仅允许选择时间类型列 */
  controlColumn?: number | null
  columns: ColumnFormValue[]
}

export interface GeneratedExcelResult {
  blob: Blob
  fileName: string
}
