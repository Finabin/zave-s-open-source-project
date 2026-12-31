import type { ColumnType, NumberValueMode, TimeIntervalUnit } from '../types/excel'

export const MAX_ROWS = 100_000
export const MAX_COLUMNS = 50
export const MAX_CELLS = 500_000
export const MAX_FILE_NAME_LENGTH = 60
export const MAX_TIME_RANGE_YEARS = 2
export const DEFAULT_ROW_COUNT = 100
export const DEFAULT_DECIMALS = 2
export const DEFAULT_INTERVAL: TimeIntervalUnit = 'hour'
export const DEFAULT_RANDOM_MIN = -1000
export const DEFAULT_RANDOM_MAX = 1000
export const MAX_FIXED_DECIMALS = 8

export const COLUMN_TYPE_OPTIONS: Array<{ value: ColumnType; label: string }> = [
  { value: 'number', label: '数字' },
  { value: 'time', label: '时间' },
]

export const NUMBER_VALUE_MODE_OPTIONS: Array<{ value: NumberValueMode; label: string }> = [
  { value: 'fixed', label: '固定值' },
  { value: 'random', label: '随机值' },
]

export const TIME_INTERVAL_OPTIONS: Array<{ value: TimeIntervalUnit; label: string }> = [
  { value: 'second', label: '秒' },
  { value: 'minute', label: '分钟' },
  { value: 'hour', label: '小时' },
  { value: 'day', label: '天' },
  { value: 'month', label: '月' },
]

export const TIME_INTERVAL_MS: Record<Exclude<TimeIntervalUnit, 'month'>, number> = {
  second: 1000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
}

export const SHOW_TIME_INTERVALS: TimeIntervalUnit[] = ['second', 'minute', 'hour']
