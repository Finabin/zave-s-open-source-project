import { useCallback, useEffect, useState } from 'react'
import { Button } from 'antd'
import { HomeOutlined, ToolOutlined } from '@ant-design/icons'
import HomePage from './pages/HomePage'
import ExcelGeneratorPage from './pages/ExcelGeneratorPage'
import FetchMCPConnectorPage from './pages/FetchMCPConnectorPage'
import './App.css'

type Route = 'home' | 'excel-generator' | 'fetch-mcp-connector'

const ROUTE_HASH: Record<Route, string> = {
  home: '#/',
  'excel-generator': '#/excel-generator',
  'fetch-mcp-connector': '#/fetch-mcp-connector',
}

function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '')
  if (path === '/excel-generator') {
    return 'excel-generator'
  }
  if (path === '/fetch-mcp-connector') {
    return 'fetch-mcp-connector'
  }
  return 'home'
}

function App() {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash))

  useEffect(() => {
    const handleHashChange = () => setRoute(parseRoute(window.location.hash))
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [route])

  const navigate = useCallback((next: Route) => {
    window.location.hash = ROUTE_HASH[next]
  }, [])

  const isHome = route === 'home'

  return (
    <div className="app-shell">
      <header className="app-header">
        <button
          type="button"
          className="app-brand"
          onClick={() => navigate('home')}
        >
          <span className="app-brand-mark">
            <ToolOutlined />
          </span>
          <span>开发工具合集</span>
        </button>
        {isHome ? null : (
          <Button
            type="text"
            icon={<HomeOutlined />}
            onClick={() => navigate('home')}
          >
            返回首页
          </Button>
        )}
      </header>

      <main className="app-main">
        {route === 'home' ? (
          <HomePage
            onOpenExcelGenerator={() => navigate('excel-generator')}
            onOpenFetchMCPConnector={() => navigate('fetch-mcp-connector')}
          />
        ) : null}
        {route === 'excel-generator' ? (
          <ExcelGeneratorPage onBack={() => navigate('home')} />
        ) : null}
        {route === 'fetch-mcp-connector' ? (
          <FetchMCPConnectorPage onBack={() => navigate('home')} />
        ) : null}
      </main>

      <footer className="app-footer">开发工具合集 · 仅用于本地开发辅助</footer>
    </div>
  )
}

export default App
