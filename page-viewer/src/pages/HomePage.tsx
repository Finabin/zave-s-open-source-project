import { useEffect, useState } from 'react'
import { ArrowRightOutlined, FileExcelOutlined, GlobalOutlined, ToolOutlined } from '@ant-design/icons'
import { Card, Col, Row, Tag } from 'antd'
import { checkExcelService } from '../api/excel'
import type { ExcelServiceStatus } from '../api/excel'
import { checkFetchMcpService } from '../api/fetchMcp'
import type { FetchMcpServiceStatus } from '../api/fetchMcp'

interface HomePageProps {
  onOpenExcelGenerator: () => void,
  onOpenFetchMCPConnector: () => void,
}

type ServiceStatus = ExcelServiceStatus | 'checking'

const STATUS_TAG: Record<
  ServiceStatus,
  { color: string; text: string }
> = {
  checking: { color: 'processing', text: '检测中' },
  available: { color: 'green', text: '可用' },
  unavailable: { color: 'red', text: '不可用' },
}

type FetchMcpStatus = FetchMcpServiceStatus | 'checking'

const FETCH_MCP_STATUS_TAG: Record<
  FetchMcpStatus,
  { color: string; text: string }
> = {
  checking: { color: 'processing', text: '检测中' },
  available: { color: 'green', text: '可用' },
  unavailable: { color: 'red', text: '不可用' },
}

export default function HomePage({ onOpenExcelGenerator, onOpenFetchMCPConnector }: HomePageProps) {
  const [serviceStatus, setServiceStatus] = useState<ServiceStatus>('checking')
  const [fetchMcpStatus, setFetchMcpStatus] = useState<FetchMcpStatus>('checking')

  useEffect(() => {
    let cancelled = false
    checkExcelService().then((status) => {
      if (!cancelled) {
        setServiceStatus(status)
      }
    })
    checkFetchMcpService().then((status) => {
      if (!cancelled) {
        setFetchMcpStatus(status)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  const statusTag = STATUS_TAG[serviceStatus]
  const unavailable = serviceStatus === 'unavailable'
  const fetchMcpTag = FETCH_MCP_STATUS_TAG[fetchMcpStatus]
  const fetchMcpUnavailable = fetchMcpStatus === 'unavailable'

  return (
    <div className="home-page">
      <section className="home-hero">
        <span className="home-hero-badge">
          <ToolOutlined /> 开发效率
        </span>
        <h1>开发工具合集</h1>
        <p>把日常开发中零散的小工具集中在这里，随取随用。</p>
        <div className="home-hero-meta">共 2 个工具</div>
      </section>

      <Row gutter={[24, 24]}>
        <Col xs={24} sm={12} lg={8}>
          <Card
            hoverable
            className="tool-card"
            role="button"
            tabIndex={0}
            onClick={onOpenExcelGenerator}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onOpenExcelGenerator()
              }
            }}
          >
            <div className="tool-card-icon">
              <FileExcelOutlined />
            </div>
            <div className="tool-card-title">Excel自定义生成工具</div>
            <p className="tool-card-desc">
              按列配置数字或时间数据，支持数据范围、小数位数、时间间隔与单位，一键生成并下载
              Excel 文件。
            </p>
            <div className="tool-card-footer">
              <Tag color={statusTag.color}>
                {serviceStatus === 'checking' ? (
                  <span className="status-tag-loading" />
                ) : null}
                {statusTag.text}
              </Tag>
              <span>
                立即使用 <ArrowRightOutlined />
              </span>
            </div>
            {unavailable ? (
              <div className="tool-card-warning">
                后端服务当前不可用，进入后可能无法生成 Excel，请确认服务已启动
              </div>
            ) : null}
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={8}>
          <Card
            hoverable
            className="tool-card"
            role="button"
            tabIndex={1}
            onClick={onOpenFetchMCPConnector}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onOpenFetchMCPConnector()
              }
            }}
          >
            <div className="tool-card-icon">
              <GlobalOutlined />
            </div>
            <div className="tool-card-title">Fetch MCP Connector</div>
            <p className="tool-card-desc">
              输入网页地址，抓取页面并转换为 Markdown 格式。
            </p>
            <div className="tool-card-footer">
              <Tag color={fetchMcpTag.color}>
                {fetchMcpStatus === 'checking' ? (
                  <span className="status-tag-loading" />
                ) : null}
                {fetchMcpTag.text}
              </Tag>
              <span>
                立即使用 <ArrowRightOutlined />
              </span>
            </div>
            {fetchMcpUnavailable ? (
              <div className="tool-card-warning">
                后端服务当前不可用，进入后可能无法抓取网页，请确认服务已启动
              </div>
            ) : null}
          </Card>
        </Col>
      </Row>
    </div>
  )
}
