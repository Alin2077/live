export type ConfirmTone = 'default' | 'danger' | 'warning'

export interface ConfirmOptions {
  title: string
  message: string
  detail?: string
  tone?: ConfirmTone
  confirmText?: string
  cancelText?: string
  /** 危险操作要求输入指定文字才能确认，为空则不要求 */
  requireText?: string
  /** 确认后是否避开全局异常捕获（默认 false） */
  scope?: string
}

export interface ConfirmRecord extends ConfirmOptions {
  id: string
  resolve: (value: boolean) => void
}
