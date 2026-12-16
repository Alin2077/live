import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Info, ShieldAlert, X } from 'lucide-react'
import { useConfirmStore } from './store'
import { useSettings } from '../settings/store'
import type { ConfirmTone } from './types'

const TONE_ICON = { default: Info, danger: ShieldAlert, warning: AlertTriangle }

export function ConfirmHost() {
  const current = useConfirmStore((s) => s.current)
  const settle = useConfirmStore((s) => s.settle)
  const settings = useSettings()
  const [typed, setTyped] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setTyped('')
    if (current?.requireText) setTimeout(() => inputRef.current?.focus(), 0)
  }, [current?.id, current?.requireText])

  useEffect(() => {
    if (!current) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') settle(current.id, false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [current, settle])

  if (!current) return null

  const tone: ConfirmTone = current.tone ?? 'default'
  const Icon = TONE_ICON[tone]
  const needInput = Boolean(current.requireText)
  const canConfirm = !needInput || typed === current.requireText

  return (
    <div className="modal-backdrop" onMouseDown={() => settle(current.id, false)}>
      <div
        className={`confirm-dialog confirm-${tone}`}
        role="alertdialog"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button className="confirm-x" onClick={() => settle(current.id, false)} aria-label="关闭">
          <X size={16} />
        </button>
        <div className="confirm-icon"><Icon size={22} strokeWidth={1.9} /></div>
        <h2 className="confirm-title">{current.title}</h2>
        <p className="confirm-message">{current.message}</p>

        {settings.confirmShowDetail && current.detail && (
          <pre className="confirm-detail">{current.detail}</pre>
        )}

        {needInput && (
          <div className="confirm-input-wrap">
            <label>
              请输入 <code>{current.requireText}</code> 以确认此操作
            </label>
            <input
              ref={inputRef}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canConfirm) settle(current.id, true)
              }}
              placeholder={current.requireText}
            />
          </div>
        )}

        <div className="confirm-buttons">
          <button className="btn-ghost" onClick={() => settle(current.id, false)}>
            {current.cancelText ?? '取消'}
          </button>
          <button
            className={`btn-confirm ${tone === 'danger' ? 'danger' : ''}`}
            disabled={!canConfirm}
            onClick={() => settle(current.id, true)}
          >
            {current.confirmText ?? '确定'}
          </button>
        </div>
      </div>
    </div>
  )
}
