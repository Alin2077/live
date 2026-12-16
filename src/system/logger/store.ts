import { create } from 'zustand'
import { uid } from '@/data/repository'
import type { LogEntry, LogLevel } from './types'

const STORAGE_KEY = 'live-logs'
const DEFAULT_LIMIT = 500

interface LogInput {
  scope?: string
  message: string
  detail?: string
}

interface LogState {
  entries: LogEntry[]
  minLevel: LogLevel
  limit: number
  paused: boolean
  log: (level: LogLevel, input: LogInput) => void
  setMinLevel: (level: LogLevel) => void
  setLimit: (limit: number) => void
  setPaused: (paused: boolean) => void
  clear: () => void
  exportText: () => string
}

function readPersisted(): LogEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as LogEntry[]) : []
  } catch {
    return []
  }
}

function persist(entries: LogEntry[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, DEFAULT_LIMIT)))
  } catch {
    /* 存储失败时忽略，日志仍保留在内存 */
  }
}

export const useLogStore = create<LogState>((set, get) => ({
  entries: readPersisted(),
  minLevel: 'debug',
  limit: DEFAULT_LIMIT,
  paused: false,

  log: (level, input) => {
    const state = get()
    if (state.paused) return
    const entry: LogEntry = {
      id: uid(),
      level,
      scope: input.scope ?? 'app',
      message: input.message,
      detail: input.detail,
      timestamp: Date.now(),
    }
    const entries = [entry, ...state.entries].slice(0, state.limit)
    set({ entries })
    persist(entries)
  },

  setMinLevel: (minLevel) => set({ minLevel }),
  setLimit: (limit) => {
    const entries = get().entries.slice(0, limit)
    set({ limit, entries })
    persist(entries)
  },
  setPaused: (paused) => set({ paused }),
  clear: () => {
    set({ entries: [] })
    persist([])
  },
  exportText: () =>
    get()
      .entries.slice()
      .reverse()
      .map((e) => {
        const time = new Date(e.timestamp).toLocaleString('zh-CN')
        const head = `[${time}] [${e.level.toUpperCase()}] [${e.scope}] ${e.message}`
        return e.detail ? `${head}\n${e.detail}` : head
      })
      .join('\n\n'),
}))

/** 命令式日志 API，任何模块可直接调用 */
export const logger = {
  debug: (message: string, scopeOrDetail?: string, detail?: string) =>
    resolveArgs('debug', message, scopeOrDetail, detail),
  info: (message: string, scopeOrDetail?: string, detail?: string) =>
    resolveArgs('info', message, scopeOrDetail, detail),
  warn: (message: string, scopeOrDetail?: string, detail?: string) =>
    resolveArgs('warn', message, scopeOrDetail, detail),
  error: (message: string, scopeOrDetail?: string, detail?: string) =>
    resolveArgs('error', message, scopeOrDetail, detail),
  clear: () => useLogStore.getState().clear(),
  export: () => useLogStore.getState().exportText(),
}

/** 兼容两种调用：logger.info('msg','detail') 或 logger.info('msg','scope','detail') */
function resolveArgs(level: LogLevel, message: string, a?: string, b?: string) {
  const input: LogInput = b !== undefined
    ? { scope: a, message, detail: b }
    : { message, detail: a }
  useLogStore.getState().log(level, input)
}
