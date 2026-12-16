import { logger } from '../logger'
import { notify } from '../notify'
import { useSettings } from '../settings/store'

/** 统一处理异常：写日志 + 按配置弹通知，返回是否已被处理 */
export function handleException(
  message: string,
  detail?: string,
  scope = 'runtime',
) {
  const settings = useSettings.getState()

  if (settings.errorLog) {
    logger.error(message, scope, detail)
  } else {
    logger.debug(`异常记录已按配置跳过：${message}`, scope)
  }

  if (settings.errorNotify) {
    notify.error('发生了一个错误', message, {
      detail,
      scope,
      variant: detail ? 'detailed' : 'standard',
      copyable: true,
      tag: `error-${message}`,
    })
  }
  return true
}

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  try {
    return JSON.stringify(error)
  } catch {
    return String(error)
  }
}

/** 安装全局异常监听，返回卸载函数 */
export function installErrorCapture(): () => void {
  const onError = (event: ErrorEvent) => {
    event.preventDefault()
    handleException(
      describeError(event.error ?? event.message),
      [event.filename, event.lineno && event.colno ? `${event.lineno}:${event.colno}` : '', event.error?.stack]
        .filter(Boolean)
        .join('\n'),
      'window.error',
    )
  }
  const onRejection = (event: PromiseRejectionEvent) => {
    event.preventDefault()
    handleException(
      describeError(event.reason),
      event.reason instanceof Error ? event.reason.stack : undefined,
      'unhandledrejection',
    )
  }

  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
  }
}
