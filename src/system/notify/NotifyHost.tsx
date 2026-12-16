import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2, XCircle, AlertTriangle, X, Copy, Check, ChevronDown, Loader2,
} from 'lucide-react'
import { useNotifyStore } from './store'
import { useSettings } from '../settings/store'
import type { NotifyRecord, NotifyType } from './types'

const TYPE_ICON: Record<NotifyType, typeof CheckCircle2> = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
}

const TYPE_LABEL: Record<NotifyType, string> = {
  success: '成功',
  error: '失败',
  warning: '警告',
}

function Toast({ item }: { item: NotifyRecord }) {
  const { dismiss, pause, resume } = useNotifyStore()
  const settings = useSettings()
  const [copied, setCopied] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const startRef = useRef<number>(Date.now())
  const remainingRef = useRef<number>(item.remaining)
  const rafRef = useRef<number>(0)
  const isProgress = item.variant === 'progress'
  const Icon = isProgress ? Loader2 : TYPE_ICON[item.type]

  // 生命周期倒计时：暂停时冻结，卸载时清理
  useEffect(() => {
    if (item.remaining <= 0 || item.paused) {
      startRef.current = Date.now()
      return
    }
    startRef.current = Date.now()
    const tick = () => {
      if (remainingRef.current <= 0) return
      const now = Date.now()
      remainingRef.current -= now - startRef.current
      startRef.current = now
      if (remainingRef.current <= 0) {
        dismiss(item.id)
        return
      }
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [item.id, item.remaining, item.paused, dismiss])

  useEffect(() => {
    if (item.paused) {
      remainingRef.current = item.remaining
      cancelAnimationFrame(rafRef.current)
    } else {
      startRef.current = Date.now()
    }
  }, [item.paused, item.remaining])

  // 外部进度更新（progress 风格由业务推送）
  useEffect(() => {
    if (item.progress !== undefined && item.progress >= 100) {
      const timer = setTimeout(() => dismiss(item.id), 600)
      return () => clearTimeout(timer)
    }
  }, [item.progress, item.id, dismiss])

  const copyContent = async () => {
    const text = item.copyText ?? [item.message, item.detail].filter(Boolean).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  const showCopy = item.copyable ?? settings.notifyShowCopy
  const hasDetail = Boolean(item.detail)
  const isCompact = item.variant === 'compact'
  const isDetailed = item.variant === 'detailed'

  return (
    <div
      className={`toast toast-${item.type} ${isCompact ? 'toast-compact' : ''} ${isProgress ? 'toast-progress-variant' : ''}`}
      onMouseEnter={() => pause(item.id)}
      onMouseLeave={() => resume(item.id)}
      role="status"
    >
      <div className="toast-icon"><Icon size={18} strokeWidth={2} /></div>
      <div className="toast-main">
        <div className="toast-top">
          <span className="toast-title">{item.title}</span>
          <span className="toast-type">{isProgress ? '进行中' : TYPE_LABEL[item.type]}</span>
        </div>
        {!isCompact && item.message && <div className="toast-message">{item.message}</div>}

        {isProgress && (
          <div className="toast-progress">
            <div className="toast-progress-label">
              {item.progress !== undefined && item.progress >= 100
                ? <><Check size={12} /> 完成</>
                : <><Loader2 size={12} className="spin" /> {item.progress ?? 0}%</>}
            </div>
            <div className="toast-progress-track">
              <div className="toast-progress-fill" style={{ width: `${item.progress ?? 0}%` }} />
            </div>
          </div>
        )}

        {isDetailed && hasDetail && (
          <div className="toast-detail-wrap">
            <button className="toast-detail-toggle" onClick={() => setExpanded((v) => !v)}>
              <ChevronDown size={13} className={expanded ? 'rotated' : ''} />
              {expanded ? '收起详情' : '查看详情'}
            </button>
            {expanded && <pre className="toast-detail">{item.detail}</pre>}
          </div>
        )}

        {(showCopy || item.actions?.length) && (
          <div className="toast-actions">
            {showCopy && (
              <button className="toast-action" onClick={() => void copyContent()}>
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? '已复制' : '复制内容'}
              </button>
            )}
            {item.actions?.map((action, i) => (
              <button
                key={i}
                className={`toast-action ${action.primary ? 'primary' : ''}`}
                onClick={() => { action.onClick(); dismiss(item.id) }}
              >
                {action.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <button className="toast-close" onClick={() => dismiss(item.id)} aria-label="关闭通知">
        <X size={15} strokeWidth={1.8} />
      </button>
      {item.remaining > 0 && !item.paused && (
        <div className="toast-timer" style={{ animationDuration: `${item.remaining}ms` }} />
      )}
    </div>
  )
}

export function NotifyHost() {
  const items = useNotifyStore((s) => s.items)
  const position = useSettings((s) => s.notifyPosition)
  if (items.length === 0) return null
  return (
    <div className={`notify-host notify-${position}`} aria-live="polite">
      {items.map((item) => <Toast key={item.id} item={item} />)}
    </div>
  )
}
