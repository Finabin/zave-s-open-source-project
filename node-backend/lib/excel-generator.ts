import dayjs, { type Dayjs } from "dayjs";
import utc from "dayjs/plugin/utc";
import ExcelJS from "exceljs";

dayjs.extend(utc);

export const MAX_ROWS = 100_000;
export const MAX_COLUMNS = 50;
export const MAX_CELLS = 500_000;

const MAX_ABSOLUTE_VALUE = 1_000_000_000_000;
const DEFAULT_RANDOM_MIN = -1000;
const DEFAULT_RANDOM_MAX = 1000;
const MAX_NAME_LENGTH = 50;
const MAX_UNIT_LENGTH = 20;
const MAX_DECIMALS = 10;
const MAX_FIXED_DECIMALS = 8;
const MAX_FILE_NAME_LENGTH = 80;
const XLSX_EXTENSION = ".xlsx";

const TIME_INTERVALS = ["second", "minute", "hour", "day", "month"] as const;
export type TimeIntervalUnit = (typeof TIME_INTERVALS)[number];

export type NumberMode = "fixed" | "random";

const INTERVAL_MS: Record<Exclude<TimeIntervalUnit, "month">, number> = {
  second: 1000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
};

const WALL_CLOCK_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

interface NormalizedNumberColumn {
  kind: "number";
  header: string;
  mode: NumberMode;
  /** 固定值模式下的数值 */
  value: number | null;
  min: number | null;
  max: number | null;
  decimals: number;
  numFmt: string;
}

interface NormalizedTimeColumn {
  kind: "time";
  header: string;
  start: Dayjs;
  end: Dayjs;
  interval: TimeIntervalUnit;
  points: number;
  numFmt: string;
}

type NormalizedColumn = NormalizedNumberColumn | NormalizedTimeColumn;

export type BuildExcelResult =
  | { ok: true; buffer: ArrayBuffer; fileName: string }
  | { ok: false; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function readFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseWallClock(value: unknown): Dayjs | null {
  const text = readString(value);
  if (!WALL_CLOCK_PATTERN.test(text)) {
    return null;
  }
  const parsed = dayjs.utc(text);
  return parsed.isValid() ? parsed : null;
}

function isTimeInterval(value: unknown): value is TimeIntervalUnit {
  return (
    typeof value === "string" &&
    (TIME_INTERVALS as readonly string[]).includes(value)
  );
}

function buildHeader(name: string, unit: string): string {
  return unit ? `${name}（${unit}）` : name;
}

function escapeUnitForFormat(unit: string): string {
  return unit.replace(/["\\]/g, "");
}

function buildNumberFormat(decimals: number, unit: string): string {
  const base = decimals > 0 ? `0.${"0".repeat(decimals)}` : "0";
  const suffix = escapeUnitForFormat(unit);
  return suffix ? `${base}"${suffix}"` : base;
}

/**
 * 计算固定值的小数位数；忽略浮点表示误差，支持科学计数法表示的小数。
 */
function countFractionDigits(value: number): number {
  if (!Number.isFinite(value) || value === 0) {
    return 0;
  }
  // 先去掉浮点表示误差，再统计小数部分（避免 12.3456789 之类出现 0000002 尾巴）
  const text = String(Number(value.toPrecision(15)));
  if (/e/i.test(text)) {
    // 极小值会变成科学计数法，按有效数字展开
    const [mantissa, exponent] = text.split(/e/i);
    const fractionLength = Math.max(
      0,
      mantissa.split(".")[1]?.length ?? 0,
    );
    return Math.max(0, fractionLength - Number(exponent));
  }
  const dotIndex = text.indexOf(".");
  if (dotIndex < 0) {
    return 0;
  }
  return text.slice(dotIndex + 1).replace(/0+$/, "").length;
}

function buildDateFormat(interval: TimeIntervalUnit): string {
  switch (interval) {
    case "second":
    case "minute":
    case "hour":
      return "yyyy-mm-dd hh:mm:ss";
    case "day":
      return "yyyy-mm-dd";
    case "month":
      return "yyyy-mm";
    default:
      return "yyyy-mm-dd hh:mm:ss";
  }
}

function countTimePoints(
  start: Dayjs,
  end: Dayjs,
  interval: TimeIntervalUnit,
): number {
  if (interval === "month") {
    let count = 0;
    while (!start.add(count, "month").isAfter(end)) {
      count += 1;
      if (count > MAX_ROWS) {
        return count;
      }
    }
    return count;
  }
  return Math.floor((end.valueOf() - start.valueOf()) / INTERVAL_MS[interval]) + 1;
}

function normalizeNumberColumn(
  raw: Record<string, unknown>,
  label: string,
  errors: string[],
): NormalizedNumberColumn | null {
  const unit = readString(raw.unit).slice(0, MAX_UNIT_LENGTH);
  const header = buildHeader(readString(raw.name), unit);
  const mode: NumberMode = raw.mode === "fixed" ? "fixed" : "random";

  if (mode === "fixed") {
    const value = readFiniteNumber(raw.value);
    if (value === null) {
      errors.push(`${label}：请填写固定值`);
      return null;
    }
    if (Math.abs(value) > MAX_ABSOLUTE_VALUE) {
      errors.push(`${label}：固定值数值过大`);
      return null;
    }
    const fractionDigits = countFractionDigits(value);
    if (fractionDigits > MAX_FIXED_DECIMALS) {
      errors.push(`${label}：固定值最多支持 ${MAX_FIXED_DECIMALS} 位小数`);
      return null;
    }
    return {
      kind: "number",
      header,
      mode,
      value,
      min: null,
      max: null,
      decimals: fractionDigits,
      numFmt: buildNumberFormat(fractionDigits, unit),
    };
  }

  const decimalsValue = raw.decimals ?? 2;
  const decimals = readFiniteNumber(decimalsValue);
  if (
    decimals === null ||
    !Number.isInteger(decimals) ||
    decimals < 0 ||
    decimals > MAX_DECIMALS
  ) {
    errors.push(`${label}：小数位数需为 0~${MAX_DECIMALS} 的整数`);
    return null;
  }

  const hasMin = raw.min !== undefined && raw.min !== null;
  const hasMax = raw.max !== undefined && raw.max !== null;
  const min = hasMin ? readFiniteNumber(raw.min) : null;
  const max = hasMax ? readFiniteNumber(raw.max) : null;

  if (hasMin !== hasMax) {
    errors.push(`${label}：随机数据最小值和随机数据最大值需同时填写或同时留空`);
    return null;
  }
  if (hasMin && (min === null || max === null)) {
    errors.push(`${label}：随机数据范围必须是有效数字`);
    return null;
  }
  if (min !== null && max !== null) {
    if (Math.abs(min) > MAX_ABSOLUTE_VALUE || Math.abs(max) > MAX_ABSOLUTE_VALUE) {
      errors.push(`${label}：随机数据范围数值过大`);
      return null;
    }
    if (min > max) {
      errors.push(`${label}：随机数据最小值不能大于随机数据最大值`);
      return null;
    }
  }

  return {
    kind: "number",
    header,
    mode,
    value: null,
    min,
    max,
    decimals,
    numFmt: buildNumberFormat(decimals, unit),
  };
}

function normalizeTimeColumn(
  raw: Record<string, unknown>,
  label: string,
  errors: string[],
): NormalizedTimeColumn | null {
  const unit = readString(raw.unit).slice(0, MAX_UNIT_LENGTH);
  const start = parseWallClock(raw.startTime);
  const end = parseWallClock(raw.endTime);

  if (!start || !end) {
    errors.push(`${label}：请选择有效的时间范围`);
    return null;
  }

  if (!isTimeInterval(raw.interval)) {
    errors.push(`${label}：时间间隔不合法`);
    return null;
  }
  const interval = raw.interval;

  if (end.isBefore(start)) {
    errors.push(`${label}：时间范围的结束时间不能早于开始时间`);
    return null;
  }
  if (end.isAfter(start.add(2, "year"))) {
    errors.push(`${label}：时间范围最大支持 2 年`);
    return null;
  }

  const points = countTimePoints(start, end, interval);
  if (points > MAX_ROWS) {
    errors.push(
      `${label}：按当前时间范围和间隔将生成 ${points} 行，超过单次上限 ${MAX_ROWS} 行，请增大间隔或缩短时间范围`,
    );
    return null;
  }

  return {
    kind: "time",
    header: buildHeader(readString(raw.name), unit),
    start,
    end,
    interval,
    points,
    numFmt: buildDateFormat(interval),
  };
}

function normalizeColumns(rawColumns: unknown, errors: string[]): NormalizedColumn[] {
  if (!Array.isArray(rawColumns) || rawColumns.length === 0) {
    errors.push("请至少配置一列数据");
    return [];
  }
  if (rawColumns.length > MAX_COLUMNS) {
    errors.push(`列数不能超过 ${MAX_COLUMNS} 列`);
    return [];
  }

  const columns: NormalizedColumn[] = [];
  const names = new Set<string>();

  rawColumns.forEach((raw, index) => {
    const label = `第 ${index + 1} 列`;
    if (!isRecord(raw)) {
      errors.push(`${label}：配置格式不正确`);
      return;
    }

    const name = readString(raw.name);
    if (!name) {
      errors.push(`${label}：请填写列名称`);
      return;
    }
    if (name.length > MAX_NAME_LENGTH) {
      errors.push(`${label}：列名称不能超过 ${MAX_NAME_LENGTH} 个字符`);
      return;
    }
    if (names.has(name)) {
      errors.push(`${label}：列名称“${name}”重复`);
      return;
    }
    names.add(name);

    if (raw.type === "number") {
      const column = normalizeNumberColumn(raw, label, errors);
      if (column) {
        columns.push(column);
      }
      return;
    }
    if (raw.type === "time") {
      const column = normalizeTimeColumn(raw, label, errors);
      if (column) {
        columns.push(column);
      }
      return;
    }
    errors.push(`${label}：列数据类型只能是数字或时间`);
  });

  return columns;
}

function resolveRowCount(rawRowCount: unknown, errors: string[]): number {
  const rowCount = readFiniteNumber(rawRowCount);
  if (rowCount === null || !Number.isInteger(rowCount)) {
    errors.push("请填写数据行数");
    return 0;
  }
  if (rowCount < 1 || rowCount > MAX_ROWS) {
    errors.push(`数据行数需为 1~${MAX_ROWS} 的整数`);
    return 0;
  }
  return rowCount;
}

function randomNumber(min: number | null, max: number | null, decimals: number): number {
  const lower = min ?? DEFAULT_RANDOM_MIN;
  const upper = max ?? DEFAULT_RANDOM_MAX;
  const value = lower + Math.random() * (upper - lower);
  const rounded = decimals === 0 ? Math.round(value) : Number(value.toFixed(decimals));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function toExcelDate(value: Dayjs): Date {
  // 使用 UTC 组件在本地时区构造日期：ExcelJS 会按本地时区换算 Excel 序列值，
  // 这样生成的单元格在任何服务器时区下都显示为配置的“墙上时间”。
  return new Date(
    value.year(),
    value.month(),
    value.date(),
    value.hour(),
    value.minute(),
    value.second(),
    value.millisecond(),
  );
}

function stripInvalidFileNameChars(value: string): string {
  return value.replace(/[\\/:*?"<>|\r\n]/g, "").trim();
}

/**
 * 未填写文件名称时的默认命名：当日日期 + 随机四位编号。
 */
function buildDefaultFileName(): string {
  return `${dayjs().format("YYYYMMDD")}_${Math.floor(
    1000 + Math.random() * 9000,
  )}`;
}

function sanitizeFileName(rawName: unknown, defaultName: string): string {
  const base = stripInvalidFileNameChars(readString(rawName)) || defaultName;
  const withoutExtension = base.toLowerCase().endsWith(XLSX_EXTENSION)
    ? base.slice(0, -XLSX_EXTENSION.length).trim()
    : base;
  const name = withoutExtension
    .slice(0, MAX_FILE_NAME_LENGTH - XLSX_EXTENSION.length)
    .trim();
  return `${name || "excel-data"}${XLSX_EXTENSION}`;
}

export async function buildExcel(input: unknown): Promise<BuildExcelResult> {
  if (!isRecord(input)) {
    return { ok: false, message: "请求体格式不正确" };
  }

  const errors: string[] = [];
  const columns = normalizeColumns(input.columns, errors);
  const rowCount = resolveRowCount(input.rowCount, errors);

  if (errors.length === 0 && rowCount * columns.length > MAX_CELLS) {
    errors.push(
      `单次最多生成 ${MAX_CELLS} 个单元格，当前为 ${rowCount} 行 × ${columns.length} 列，请减少行数或列数`,
    );
  }

  if (errors.length > 0) {
    return { ok: false, message: errors[0] };
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "开发工具合集";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("数据", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  const headerRow = sheet.getRow(1);
  columns.forEach((column, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = column.header;
    cell.font = { bold: true };
    cell.alignment = { vertical: "middle" };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF2F3F5" },
    };

    const excelColumn = sheet.getColumn(index + 1);
    excelColumn.width = Math.min(40, Math.max(12, column.header.length * 2 + 6));
    excelColumn.numFmt = column.numFmt;
  });

  const rows: Array<Array<number | Date | null>> = [];
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const row: Array<number | Date | null> = columns.map((column) => {
      if (column.kind === "number") {
        if (column.mode === "fixed") {
          return column.value;
        }
        return randomNumber(column.min, column.max, column.decimals);
      }
      if (rowIndex >= column.points) {
        return null;
      }
      return toExcelDate(column.start.add(rowIndex, column.interval));
    });
    rows.push(row);
  }
  sheet.addRows(rows);

  const buffer = await workbook.xlsx.writeBuffer();
  return {
    ok: true,
    buffer,
    fileName: sanitizeFileName(input.fileName, buildDefaultFileName()),
  };
}
