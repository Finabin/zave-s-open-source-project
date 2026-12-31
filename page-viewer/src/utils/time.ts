import type { Dayjs } from 'dayjs'
import { MAX_ROWS, TIME_INTERVAL_MS } from '../constants/excel'
import type { TimeIntervalUnit } from '../types/excel'

/**
 * 计算时间列按范围与间隔能生成的点数，与后端 countTimePoints 保持一致。
 */
export function countTimeRows(
  start: Dayjs,
  end: Dayjs,
  interval: TimeIntervalUnit,
): number {
  if (interval === 'month') {
    let count = 0
    while (!start.add(count, 'month').isAfter(end)) {
      count += 1
      if (count > MAX_ROWS) {
        return count
      }
    }
    return count
  }

  return Math.floor((end.valueOf() - start.valueOf()) / TIME_INTERVAL_MS[interval]) + 1
}
