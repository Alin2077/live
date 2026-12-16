import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertOctagon, RotateCcw, Copy, Check } from 'lucide-react'
import { handleException } from './capture'

interface Props {
  children: ReactNode
  /** 覆盖标题，如「页面异常」或「全局异常」 */
  title?: string
}

interface State {
  error: Error | null
  info: ErrorInfo | null
  copied: boolean
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, info: null, copied: false }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.setState({ info })
    handleException(error.message, info.componentStack ?? error.stack, 'react')
  }

  private copyDetail = async () => {
    const { error, info } = this.state
    const text = [error?.stack, info?.componentStack].filter(Boolean).join('\n\n')
    try {
      await navigator.clipboard.writeText(text)
      this.setState({ copied: true })
      setTimeout(() => this.setState({ copied: false }), 1800)
    } catch {
      /* 剪贴板不可用时忽略 */
    }
  }

  render() {
    const { error, copied } = this.state
    if (!error) return this.props.children

    return (
      <div className="error-fallback">
        <div className="error-fallback-card">
          <div className="error-fallback-icon"><AlertOctagon size={28} strokeWidth={1.7} /></div>
          <h1>{this.props.title ?? '出了点问题'}</h1>
          <p>界面遇到了一个未预期的错误。你可以重试，或复制详细信息反馈。</p>
          <pre className="error-fallback-detail">
            {error.message}
            {this.state.info?.componentStack ? `\n\n${this.state.info.componentStack}` : ''}
          </pre>
          <div className="error-fallback-actions">
            <button className="btn-ghost" onClick={() => void this.copyDetail()}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? '已复制' : '复制详情'}
            </button>
            <button
              className="btn-primary"
              onClick={() => this.setState({ error: null, info: null })}
            >
              <RotateCcw size={15} /> 重试
            </button>
          </div>
        </div>
      </div>
    )
  }
}
