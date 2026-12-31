import { useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent as ReactDragEvent } from 'react'
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Tag,
} from 'antd'
import {
  ArrowLeftOutlined,
  DeleteOutlined,
  FileExcelOutlined,
  HolderOutlined,
  PlusOutlined,
} from '@ant-design/icons'
import type { Dayjs } from 'dayjs'
import { generateExcel, getExcelErrorMessage } from '../api/excel'
import {
  COLUMN_TYPE_OPTIONS,
  DEFAULT_DECIMALS,
  DEFAULT_INTERVAL,
  DEFAULT_RANDOM_MAX,
  DEFAULT_RANDOM_MIN,
  DEFAULT_ROW_COUNT,
  MAX_CELLS,
  MAX_COLUMNS,
  MAX_FILE_NAME_LENGTH,
  MAX_FIXED_DECIMALS,
  MAX_ROWS,
  MAX_TIME_RANGE_YEARS,
  NUMBER_VALUE_MODE_OPTIONS,
  SHOW_TIME_INTERVALS,
  TIME_INTERVAL_OPTIONS,
} from '../constants/excel'
import type {
  ColumnFormValue,
  ColumnPayload,
  ExcelFormValues,
  GenerateExcelPayload,
  NumberValueMode,
  TimeIntervalUnit,
} from '../types/excel'
import { downloadBlob } from '../utils/download'
import { countTimeRows } from '../utils/time'

interface ExcelGeneratorPageProps {
  onBack: () => void
}

type ColumnFieldKey =
  | 'name'
  | 'type'
  | 'unit'
  | 'mode'
  | 'value'
  | 'min'
  | 'max'
  | 'decimals'
  | 'timeRange'
  | 'interval'

interface ValidationIssue {
  path: ['columns', number, ColumnFieldKey] | ['rowCount'] | ['controlColumn']
  message: string
}

function createEmptyColumn(): ColumnFormValue {
  return {
    type: 'number',
    mode: 'random',
    unit: '',
    decimals: DEFAULT_DECIMALS,
    interval: DEFAULT_INTERVAL,
  }
}

function isValidRange(
  range: ColumnFormValue['timeRange'],
): range is [Dayjs, Dayjs] {
  return Array.isArray(range) && Boolean(range[0]) && Boolean(range[1])
}

function formatTimestamp(value: Dayjs, interval: TimeIntervalUnit): string {
  return SHOW_TIME_INTERVALS.includes(interval)
    ? value.format('YYYY-MM-DDTHH:mm:ss')
    : value.format('YYYY-MM-DDT00:00:00')
}

function countColumnTimeRows(column: ColumnFormValue): number {
  if (column.type !== 'time' || !isValidRange(column.timeRange)) {
    return 0
  }
  return countTimeRows(
    column.timeRange[0],
    column.timeRange[1],
    column.interval ?? DEFAULT_INTERVAL,
  )
}

export default function ExcelGeneratorPage({ onBack }: ExcelGeneratorPageProps) {
  const [form] = Form.useForm<ExcelFormValues>()
  const { message } = App.useApp()
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)

  const watchedColumns = Form.useWatch('columns', form)
  const columns = useMemo<ColumnFormValue[]>(
    () => (Array.isArray(watchedColumns) ? watchedColumns : []),
    [watchedColumns],
  )
  const watchedControlColumn = Form.useWatch('controlColumn', form)
  const controlColumnIndex =
    typeof watchedControlColumn === 'number' ? watchedControlColumn : null

  const controlColumnOptions = useMemo(
    () =>
      columns
        .map((column, index) => ({ column, index }))
        .filter(({ column }) => column?.type === 'time')
        .map(({ column, index }) => ({
          value: index,
          label: `第 ${index + 1} 列${
            column?.name?.trim() ? `（${column.name.trim()}）` : ''
          }`,
        })),
    [columns],
  )

  const hasControlColumn =
    controlColumnIndex !== null &&
    controlColumnIndex < columns.length &&
    columns[controlColumnIndex]?.type === 'time'
  const derivedRowCount = useMemo(
    () =>
      hasControlColumn
        ? countColumnTimeRows(columns[controlColumnIndex])
        : 0,
    [hasControlColumn, controlColumnIndex, columns],
  )
  const exceedsRowLimit = derivedRowCount > MAX_ROWS

  // 指定控制列的类型被切走（或该列被删除导致越界）时，自动取消指定
  useEffect(() => {
    if (controlColumnIndex === null) {
      return
    }
    const column = columns[controlColumnIndex]
    if (!column || column.type !== 'time') {
      form.setFieldValue('controlColumn', null)
    }
  }, [columns, controlColumnIndex, form])

  const validateValues = (values: ExcelFormValues): ValidationIssue[] => {
    const issues: ValidationIssue[] = []
    const nameSet = new Set<string>()

    values.columns.forEach((column, index) => {
      const name = column.name?.trim() ?? ''
      if (name) {
        if (nameSet.has(name)) {
          issues.push({
            path: ['columns', index, 'name'],
            message: `列名称“${name}”重复`,
          })
        }
        nameSet.add(name)
      }

      if (column.type === 'number') {
        const mode: NumberValueMode = column.mode === 'fixed' ? 'fixed' : 'random'
        if (mode === 'fixed') {
          if (
            column.value === undefined ||
            column.value === null ||
            !Number.isFinite(Number(column.value))
          ) {
            issues.push({
              path: ['columns', index, 'value'],
              message: '请填写固定值',
            })
          }
          return
        }

        const hasMin = column.min !== undefined && column.min !== null
        const hasMax = column.max !== undefined && column.max !== null
        if (hasMin !== hasMax) {
          issues.push({
            path: ['columns', index, 'min'],
            message: '随机数据最小值和随机数据最大值需同时填写或同时留空',
          })
        } else if (
          hasMin &&
          hasMax &&
          Number(column.min) > Number(column.max)
        ) {
          issues.push({
            path: ['columns', index, 'max'],
            message: '随机数据最大值不能小于随机数据最小值',
          })
        }
        return
      }

      const range = column.timeRange
      if (!isValidRange(range)) {
        return
      }
      if (range[1].isAfter(range[0].add(MAX_TIME_RANGE_YEARS, 'year'))) {
        issues.push({
          path: ['columns', index, 'timeRange'],
          message: `时间范围最大支持 ${MAX_TIME_RANGE_YEARS} 年`,
        })
      }
      const interval = column.interval ?? DEFAULT_INTERVAL
      const points = countTimeRows(range[0], range[1], interval)
      if (points > MAX_ROWS) {
        issues.push({
          path: ['columns', index, 'interval'],
          message: `按当前配置将生成 ${points} 行，超过单次上限 ${MAX_ROWS} 行`,
        })
      }
    })

    const controlIndex = values.controlColumn
    if (typeof controlIndex === 'number') {
      const controlColumn = values.columns[controlIndex]
      if (controlColumn?.type !== 'time') {
        issues.push({
          path: ['controlColumn'],
          message: '指定行数控制列只能选择时间类型的列',
        })
        return issues
      }

      if (!isValidRange(controlColumn.timeRange)) {
        issues.push({
          path: ['columns', controlIndex, 'timeRange'],
          message: '请先为指定行数控制列填写有效的时间范围',
        })
      }
      return issues
    }

    const rowCount = values.rowCount
    if (rowCount === undefined || rowCount === null) {
      issues.push({ path: ['rowCount'], message: '请填写数据行数' })
    } else if (
      !Number.isInteger(Number(rowCount)) ||
      Number(rowCount) < 1 ||
      Number(rowCount) > MAX_ROWS
    ) {
      issues.push({
        path: ['rowCount'],
        message: `数据行数需为 1~${MAX_ROWS} 的整数`,
      })
    }

    return issues
  }

  const handleFinish = async (values: ExcelFormValues) => {
    if (submittingRef.current) {
      return
    }

    const issues = validateValues(values)
    if (issues.length > 0) {
      form.setFields(
        issues.map((issue) => ({ name: issue.path, errors: [issue.message] })),
      )
      message.error(issues[0].message)
      return
    }

    // 清理上一次手动校验留下的行内错误，避免修复后仍显示旧提示
    const columnErrorKeys: ColumnFieldKey[] = [
      'name',
      'mode',
      'value',
      'min',
      'max',
      'timeRange',
      'interval',
    ]
    form.setFields([
      ...Array.from({ length: values.columns.length }, (_, index) =>
        columnErrorKeys.map((key) => ({
          name: ['columns', index, key] as [
            'columns',
            number,
            ColumnFieldKey,
          ],
          errors: [] as string[],
        })),
      ).flat(),
      { name: ['rowCount'], errors: [] },
      { name: ['controlColumn'], errors: [] },
    ])

    const payloadColumns: ColumnPayload[] = []
    let controlRowCount = 0
    const controlIndex = values.controlColumn
    const controlColumnRow =
      typeof controlIndex === 'number' ? values.columns[controlIndex] : undefined
    if (controlColumnRow) {
      controlRowCount = countColumnTimeRows(controlColumnRow)
    }

    for (const column of values.columns) {
      const name = column.name?.trim() ?? ''
      const unit = column.unit?.trim() || undefined

      if (column.type === 'time') {
        const range = column.timeRange
        if (!isValidRange(range)) {
          message.error('请选择有效的时间范围')
          return
        }
        const interval = column.interval ?? DEFAULT_INTERVAL
        payloadColumns.push({
          name,
          type: 'time',
          unit,
          startTime: formatTimestamp(range[0], interval),
          endTime: formatTimestamp(range[1], interval),
          interval,
        })
        continue
      }

      const mode: NumberValueMode = column.mode === 'fixed' ? 'fixed' : 'random'
      if (mode === 'fixed') {
        payloadColumns.push({
          name,
          type: 'number',
          unit,
          mode,
          value: Number(column.value),
        })
        continue
      }

      payloadColumns.push({
        name,
        type: 'number',
        unit,
        mode,
        min: column.min ?? undefined,
        max: column.max ?? undefined,
        decimals: column.decimals ?? DEFAULT_DECIMALS,
      })
    }

    const rowCount = controlColumnRow
      ? controlRowCount
      : Number(values.rowCount ?? DEFAULT_ROW_COUNT)

    if (rowCount * payloadColumns.length > MAX_CELLS) {
      message.error(
        `单次最多生成 ${MAX_CELLS} 个单元格，请减少行数或列数`,
      )
      return
    }

    const payload: GenerateExcelPayload = {
      columns: payloadColumns,
      rowCount,
    }
    const fileName = values.fileName?.trim()
    if (fileName) {
      payload.fileName = fileName
    }

    submittingRef.current = true
    setSubmitting(true)
    try {
      const result = await generateExcel(payload)
      downloadBlob(result.blob, result.fileName)
      message.success(
        `已生成 ${rowCount} 行 × ${payloadColumns.length} 列数据，开始下载 Excel`,
      )
    } catch (error) {
      message.error(await getExcelErrorMessage(error))
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const handleValuesChange = (changedValues: Partial<ExcelFormValues>) => {
    if (!('columns' in changedValues)) {
      return
    }
    const nextColumns = form.getFieldValue('columns') as
      | ColumnFormValue[]
      | undefined
    if (!Array.isArray(nextColumns)) {
      return
    }
    // 时间列切换为数字列时，数值方式默认回落到随机值
    nextColumns.forEach((column, index) => {
      if (column?.type === 'number' && !column.mode) {
        form.setFieldValue(['columns', index, 'mode'], 'random')
      }
    })
  }

  const handleRemoveColumn = (removedIndex: number, remove: (index: number) => void) => {
    if (controlColumnIndex !== null && controlColumnIndex >= removedIndex) {
      // 删除控制列本身，或删除了其前面的列导致下标前移
      form.setFieldValue(
        'controlColumn',
        controlColumnIndex === removedIndex ? null : controlColumnIndex - 1,
      )
    }
    remove(removedIndex)
  }

  const handleReset = () => {
    if (submitting) {
      return
    }
    form.resetFields()
  }

  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)

  const canDrag = (fieldCount: number) => fieldCount > 1 && !submitting

  const resetDragState = () => {
    setDragIndex(null)
    setDragOverIndex(null)
  }

  const handleDragStart = (index: number, event: ReactDragEvent<HTMLElement>) => {
    if (submitting) {
      event.preventDefault()
      return
    }
    setDragIndex(index)
    setDragOverIndex(index)
    event.dataTransfer.effectAllowed = 'move'
    // Firefox 需要设置 dataTransfer 数据后拖拽才会生效
    event.dataTransfer.setData('text/plain', String(index))
  }

  const handleDragOver = (index: number, event: ReactDragEvent<HTMLElement>) => {
    if (dragIndex === null) {
      return
    }
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    if (dragOverIndex !== index) {
      setDragOverIndex(index)
    }
  }

  const handleDragEnd = () => {
    resetDragState()
  }

  const handleDrop = (targetIndex: number, event: ReactDragEvent<HTMLElement>) => {
    event.preventDefault()
    const fromIndex = dragIndex
    resetDragState()
    if (fromIndex === null || fromIndex === targetIndex) {
      return
    }

    // 使用 rc-field-form 内部的排列表单值：原样字段保留，Form.Item 校验、时间选择器等非受控状态跟随移动
    const storeColumns = form.getFieldValue('columns') as
      | ColumnFormValue[]
      | undefined
    const nextColumns = Array.isArray(storeColumns)
      ? [...storeColumns]
      : [...columns]
    if (
      fromIndex < 0 ||
      fromIndex >= nextColumns.length ||
      targetIndex < 0 ||
      targetIndex >= nextColumns.length
    ) {
      return
    }
    const [moved] = nextColumns.splice(fromIndex, 1)
    nextColumns.splice(targetIndex, 0, moved)
    // 用 setFieldValue 整体替换，避免 setFieldsValue 对数组按下标深合并残留旧列字段
    form.setFieldValue('columns', nextColumns)

    // 同步「指定行数控制列」的下标，保证控制列仍指向同一列
    if (controlColumnIndex === null) {
      return
    }
    if (controlColumnIndex === fromIndex) {
      form.setFieldValue('controlColumn', targetIndex)
      return
    }
    const movedDown = fromIndex < targetIndex
    const inRange = movedDown
      ? controlColumnIndex > fromIndex && controlColumnIndex <= targetIndex
      : controlColumnIndex >= targetIndex && controlColumnIndex < fromIndex
    if (inRange) {
      form.setFieldValue(
        'controlColumn',
        movedDown ? controlColumnIndex - 1 : controlColumnIndex + 1,
      )
    }
  }

  return (
    <div className="tool-page">
      <Button
        type="link"
        icon={<ArrowLeftOutlined />}
        className="back-link"
        onClick={onBack}
      >
        返回工具合集
      </Button>

      <div className="page-heading">
        <div>
          <h1>Excel自定义生成工具</h1>
          <p>配置列名称、数据范围与单位，生成后自动下载 Excel 文件。</p>
        </div>
        <Tag color="green">Excel</Tag>
      </div>

      <Form
        form={form}
        layout="vertical"
        requiredMark
        initialValues={{
          rowCount: DEFAULT_ROW_COUNT,
          columns: [createEmptyColumn()],
        }}
        onFinish={handleFinish}
        onValuesChange={handleValuesChange}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') {
            return
          }
          const target = event.target as HTMLElement | null
          // 日期选择器内部用回车确认选择，避免同时触发表单提交造成重复下载
          if (target?.closest('.ant-picker')) {
            event.preventDefault()
          }
        }}
      >
        <Card className="config-card" title="数据配置">
          <Form.Item
            name="fileName"
            label="文件名称"
            className="file-name-item"
            extra="不填则自动命名为「当日日期_随机四位编号」，无需输入 .xlsx 后缀"
            rules={[
              {
                max: MAX_FILE_NAME_LENGTH,
                message: `文件名称不能超过 ${MAX_FILE_NAME_LENGTH} 个字符`,
              },
            ]}
          >
            <Input
              placeholder="如：功率数据"
              maxLength={MAX_FILE_NAME_LENGTH}
              allowClear
              disabled={submitting}
            />
          </Form.Item>

          <Row gutter={[16, 0]}>
            <Col xs={24} md={12}>
              <Form.Item
                name="rowCount"
                label="数据行数"
                className="row-count-item"
                extra={
                  hasControlColumn
                    ? '已选择指定行数控制列，行数按该时间列计算'
                    : '未指定控制列时，按该行数生成数据'
                }
                rules={
                  hasControlColumn
                    ? []
                    : [
                        { required: true, message: '请填写数据行数' },
                        {
                          type: 'number',
                          min: 1,
                          max: MAX_ROWS,
                          message: `数据行数需为 1~${MAX_ROWS} 的整数`,
                        },
                      ]
                }
              >
                <InputNumber
                  min={1}
                  max={MAX_ROWS}
                  precision={0}
                  suffix="行"
                  style={{ width: '100%' }}
                  disabled={submitting || hasControlColumn}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="controlColumn"
                label="指定行数控制列"
                className="control-column-item"
                extra={
                  controlColumnOptions.length === 0
                    ? '当前没有时间类型的列，添加时间列后可选择'
                    : '仅可选择时间类型列；选择后数据行数以该列计算为准'
                }
              >
                <Select
                  allowClear
                  placeholder="不指定，按数据行数生成"
                  options={controlColumnOptions}
                  disabled={submitting || controlColumnOptions.length === 0}
                />
              </Form.Item>
            </Col>
          </Row>

          {hasControlColumn ? (
            <Alert
              className="row-count-alert"
              type={exceedsRowLimit ? 'error' : 'info'}
              showIcon
              title={
                derivedRowCount > 0
                  ? `按指定列计算预计数据行数：${derivedRowCount} 行${
                      exceedsRowLimit
                        ? `，超过单次上限 ${MAX_ROWS} 行，请调整时间范围或间隔`
                        : ''
                    }`
                  : '已选择指定行数控制列，填写该列时间范围后显示预估数据行数'
              }
            />
          ) : null}

          <Form.List name="columns">
            {(fields, { add, remove }) => (
              <>
                {fields.map((field, index) => {
                  const column = columns[field.name] ?? {}
                  const isTime = column.type === 'time'
                  const mode: NumberValueMode =
                    column.mode === 'fixed' ? 'fixed' : 'random'
                  const interval = column.interval ?? DEFAULT_INTERVAL
                  const showTime = SHOW_TIME_INTERVALS.includes(interval)

                  const dragEnabled = canDrag(fields.length)
                  const isDragging = dragIndex === index
                  const isDragOver = dragOverIndex === index && dragIndex !== index

                  return (
                    <div
                      className={`column-block${isDragging ? ' is-dragging' : ''}${
                        isDragOver ? ' is-drag-over' : ''
                      }`}
                      key={field.key}
                      onDragOver={(event) => handleDragOver(index, event)}
                      onDrop={(event) => handleDrop(index, event)}
                    >
                      <div className="column-block-header">
                        <span className="column-block-title">
                          {dragEnabled ? (
                            <span
                              className="column-drag-handle"
                              title="按住拖动调整列顺序"
                              draggable
                              onDragStart={(event) =>
                                handleDragStart(index, event)
                              }
                              onDragEnd={handleDragEnd}
                            >
                              <HolderOutlined />
                            </span>
                          ) : null}
                          第 {index + 1} 列
                        </span>
                        <Space>
                          <Tag color={isTime ? 'blue' : 'geekblue'}>
                            {isTime ? '时间' : '数字'}
                          </Tag>
                          <Button
                            type="text"
                            danger
                            icon={<DeleteOutlined />}
                            disabled={fields.length <= 1 || submitting}
                            onClick={() =>
                              handleRemoveColumn(field.name, remove)
                            }
                          >
                            删除
                          </Button>
                        </Space>
                      </div>

                      <Row gutter={[16, 0]}>
                        <Col xs={24} md={8}>
                          <Form.Item
                            name={[field.name, 'name']}
                            label="列名称"
                            rules={[
                              {
                                required: true,
                                whitespace: true,
                                message: '请输入列名称',
                              },
                              {
                                max: 50,
                                message: '列名称不能超过 50 个字符',
                              },
                            ]}
                          >
                            <Input
                              placeholder="支持中英文，如：时间 / 功率"
                              maxLength={50}
                              disabled={submitting}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={12} md={5}>
                          <Form.Item
                            name={[field.name, 'type']}
                            label="列数据类型"
                            rules={[
                              { required: true, message: '请选择列数据类型' },
                            ]}
                          >
                            <Select
                              options={COLUMN_TYPE_OPTIONS}
                              disabled={submitting}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={12} md={5}>
                          <Form.Item
                            name={[field.name, 'unit']}
                            label="列数据单位"
                            rules={[
                              { max: 20, message: '单位不能超过 20 个字符' },
                            ]}
                          >
                            <Input
                              placeholder="如 kWh，不填则不带单位"
                              maxLength={20}
                              disabled={submitting}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={6}>
                          {isTime ? null : (
                            <Form.Item
                              name={[field.name, 'mode']}
                              label="数值方式"
                              rules={[
                                { required: true, message: '请选择数值方式' },
                              ]}
                            >
                              <Select
                                options={NUMBER_VALUE_MODE_OPTIONS}
                                disabled={submitting}
                              />
                            </Form.Item>
                          )}
                        </Col>
                      </Row>

                      {isTime ? (
                        <>
                          <Row gutter={[16, 0]}>
                            <Col xs={24} lg={16}>
                              <Form.Item
                                name={[field.name, 'timeRange']}
                                label="时间范围"
                                rules={[
                                  { required: true, message: '请选择时间范围' },
                                ]}
                              >
                                <DatePicker.RangePicker
                                  key={`time-range-${field.key}-${interval}`}
                                  style={{ width: '100%' }}
                                  showTime={
                                    showTime
                                      ? { format: 'HH:mm:ss' }
                                      : false
                                  }
                                  format={
                                    showTime
                                      ? 'YYYY-MM-DD HH:mm:ss'
                                      : 'YYYY-MM-DD'
                                  }
                                  disabled={submitting}
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={24} lg={8}>
                              <Form.Item
                                name={[field.name, 'interval']}
                                label="时间间隔"
                                rules={[
                                  { required: true, message: '请选择时间间隔' },
                                ]}
                              >
                                <Select
                                  options={TIME_INTERVAL_OPTIONS}
                                  disabled={submitting}
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                          <div className="field-hint">
                            时间范围最大支持 {MAX_TIME_RANGE_YEARS} 年；该列的生成行数由时间范围与间隔决定，实际数据行数以「指定行数控制列」或「数据行数」为准。
                          </div>
                        </>
                      ) : mode === 'fixed' ? (
                        <>
                          <Row gutter={[16, 0]}>
                            <Col xs={24} md={12}>
                              <Form.Item
                                name={[field.name, 'value']}
                                label="固定值"
                                rules={[
                                  { required: true, message: '请填写固定值' },
                                ]}
                              >
                                <InputNumber
                                  placeholder={`如：100，最多支持 ${MAX_FIXED_DECIMALS} 位小数`}
                                  step={undefined}
                                  style={{ width: '100%' }}
                                  disabled={submitting}
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                          <div className="field-hint">
                            每行数据均写入该固定值，最多支持 {MAX_FIXED_DECIMALS} 位小数，支持正负数。
                          </div>
                        </>
                      ) : (
                        <>
                          <Row gutter={[16, 0]}>
                            <Col xs={12} md={8}>
                              <Form.Item
                                name={[field.name, 'min']}
                                label="随机数据最小值"
                              >
                                <InputNumber
                                  placeholder="留空则随机"
                                  style={{ width: '100%' }}
                                  disabled={submitting}
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={12} md={8}>
                              <Form.Item
                                name={[field.name, 'max']}
                                label="随机数据最大值"
                              >
                                <InputNumber
                                  placeholder="留空则随机"
                                  style={{ width: '100%' }}
                                  disabled={submitting}
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={8}>
                              <Form.Item
                                name={[field.name, 'decimals']}
                                label="小数位数"
                                rules={[
                                  {
                                    required: true,
                                    message: '请填写小数位数',
                                  },
                                ]}
                              >
                                <InputNumber
                                  min={0}
                                  max={10}
                                  precision={0}
                                  style={{ width: '100%' }}
                                  disabled={submitting}
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                          <div className="field-hint">
                            随机数据范围留空则全部随机生成（默认{' '}
                            {DEFAULT_RANDOM_MIN} ~ {DEFAULT_RANDOM_MAX}），支持正负数。
                          </div>
                        </>
                      )}
                    </div>
                  )
                })}

                <div className="add-column-row">
                  <Button
                    type="dashed"
                    block
                    icon={<PlusOutlined />}
                    disabled={fields.length >= MAX_COLUMNS || submitting}
                    onClick={() => add(createEmptyColumn())}
                  >
                    {fields.length >= MAX_COLUMNS
                      ? `最多支持 ${MAX_COLUMNS} 列`
                      : '添加列'}
                  </Button>
                </div>
              </>
            )}
          </Form.List>
        </Card>

        <div className="form-actions">
          <Button onClick={handleReset} disabled={submitting}>
            重置
          </Button>
          <Button
            type="primary"
            htmlType="submit"
            loading={submitting}
            icon={<FileExcelOutlined />}
          >
            生成 Excel
          </Button>
        </div>
      </Form>
    </div>
  )
}
