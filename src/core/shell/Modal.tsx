import { type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * 统一弹层。
 *
 * 必须通过 Portal 挂到 document.body：页面切换容器带 `will-change: transform`
 * 与进场动画的 transform，会成为 position:fixed 后代的包含块。若弹窗渲染在
 * 页面组件内部，fixed 的 inset:0 会相对整段页面内容（而非视口），导致弹窗
 * 被居中到长内容的中间，滚动后上半部分跑出视口看不到。
 */
export function Modal({ children, onClose, className = 'event-form-dialog' }: {
  children: ReactNode
  onClose: () => void
  className?: string
}) {
  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className={className}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}
