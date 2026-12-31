import { useRef, useState } from 'react'
import { App, Button, Card, Input, Tag } from 'antd'
import { ArrowLeftOutlined, GlobalOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { fetchAsMarkdown, getFetchMcpErrorMessage } from '../api/fetchMcp'
import { downloadBlob } from '../utils/download'

const MAX_URL_LENGTH = 2048

function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function buildMarkdownFileName(url: string): string {
  const fallback = `fetch-result_${dayjs().format('YYYYMMDD_HHmmss')}.md`
  try {
    const pathname = new URL(url).pathname
    const segment = pathname.split('/').filter(Boolean).pop()
    if (!segment) {
      return fallback
    }
    const safe = decodeURIComponent(segment).replace(/[\\/:*?"<>|]/g, '_')
    return safe ? `${safe}.md` : fallback
  } catch {
    return fallback
  }
}

export default function FetchMCPConnectorPage({ onBack }: { onBack: () => void }) {
  const { message } = App.useApp()
  const submittingRef = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const [targetUrl, setTargetUrl] = useState('')

  const handleFetch = async () => {
    if (submittingRef.current) {
      return
    }

    const url = targetUrl.trim()
    if (!url) {
      message.error('请输入网页URL')
      return
    }
    if (!isValidHttpUrl(url)) {
      message.error('请输入合法的 http/https 网页地址')
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    try {
      const markdown = await fetchAsMarkdown({ url })
      downloadBlob(
        new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
        buildMarkdownFileName(url),
      )
      message.success('抓取成功，开始下载 Markdown 文件')
    } catch (error) {
      message.error(getFetchMcpErrorMessage(error))
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const handleReset = () => {
    if (submitting) {
      return
    }
    setTargetUrl('')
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
          <h1>Fetch MCP Connector</h1>
          <p>网页抓取并转换为 Markdown 格式</p>
        </div>
        <Tag color="blue">MCP Server</Tag>
      </div>

      <Card className="config-card" title="数据配置">
        <Input
          placeholder="请输入网页URL"
          maxLength={MAX_URL_LENGTH}
          value={targetUrl}
          onChange={(event) => setTargetUrl(event.target.value)}
          onPressEnter={handleFetch}
          allowClear
          disabled={submitting}
        />
      </Card>

      <div className="form-actions">
        <Button onClick={handleReset} disabled={submitting}>
          重置
        </Button>
        <Button
          type="primary"
          loading={submitting}
          icon={<GlobalOutlined />}
          onClick={handleFetch}
        >
          开始抓取
        </Button>
      </div>
    </div>
  )
}
