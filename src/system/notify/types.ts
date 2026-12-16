export type NotifyType = 'success' | 'error' | 'warning'

/**
 * 内容风格：同一条通知可以用不同视觉形态呈现。
 * - standard：标题 + 正文（最常用）
 * - compact：单行简短提示
 * - detailed：标题 + 正文 + 详情区块（错误堆栈等长文本）
 * - progress：带进度条的进行中任务
 */
export type NotifyVariant = 'standard' | 'compact' | 'detailed' | 'progress'

export interface NotifyAction {
  label: string
  onClick: () => void
  /** 主操作按钮用强调色 */
  primary?: boolean
}

export interface NotifyOptions {
  type?: NotifyType
  variant?: NotifyVariant
  title: string
  message?: string
  /** detailed 风格下的详情文本，如错误堆栈 */
  detail?: string
  /** 是否显示复制按钮 */
  copyable?: boolean
  /** 自定义复制内容，默认复制 message + detail */
  copyText?: string
  /** 毫秒；0 表示常驻不自动关闭。不传则读取配置 */
  duration?: number
  /** 0-100，仅 progress 风格使用 */
  progress?: number
  actions?: NotifyAction[]
  /** 来源模块，用于日志与设置过滤 */
  scope?: string
  /** 相同 tag 的新通知会替换旧通知，避免刷屏 */
  tag?: string
}

export interface NotifyRecord extends NotifyOptions {
  id: string
  type: NotifyType
  variant: NotifyVariant
  createdAt: number
  /** 剩余生命周期，暂停时冻结 */
  remaining: number
  paused: boolean
}
