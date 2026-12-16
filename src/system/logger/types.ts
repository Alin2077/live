export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface LogEntry {
  id: string
  level: LogLevel
  /** 来源模块，如 notify / confirm / app / 功能 id */
  scope: string
  message: string
  /** 附加结构化数据或错误堆栈 */
  detail?: string
  timestamp: number
}

export const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
}

export const LEVEL_LABEL: Record<LogLevel, string> = {
  debug: '调试',
  info: '信息',
  warn: '警告',
  error: '错误',
}
