import { create } from 'zustand'
import type { NotifyType } from '../notify/types'

const STORAGE_KEY = 'live-settings'

export interface Settings {
  /** 通知默认停留毫秒，0 为常驻 */
  notifyDuration: number
  notifyMax: number
  notifyPosition: 'top-right' | 'bottom-right' | 'top-center'
  /** 是否允许各类通知自动消失 */
  notifyAutoDismiss: boolean
  /** 是否显示通知中的复制按钮（可被单条通知的 copyable 覆盖） */
  notifyShowCopy: boolean
  /** 各类型通知是否弹出 */
  notifyEnabled: Record<NotifyType, boolean>
  /** 确认框是否显示详情区 */
  confirmShowDetail: boolean
  /** 全局异常是否自动弹错误通知 */
  errorNotify: boolean
  /** 全局异常是否写入日志 */
  errorLog: boolean
  /** 日志级别过滤 */
  logMinLevel: 'debug' | 'info' | 'warn' | 'error'
  /** 日志保留条数 */
  logLimit: number
  /** 系统面板是否显示"开发者工具"分区 */
  showDevTools: boolean
}

export const defaultSettings: Settings = {
  notifyDuration: 5000,
  notifyMax: 5,
  notifyPosition: 'top-right',
  notifyAutoDismiss: true,
  notifyShowCopy: true,
  notifyEnabled: { success: true, error: true, warning: true },
  confirmShowDetail: true,
  errorNotify: true,
  errorLog: true,
  logMinLevel: 'debug',
  logLimit: 500,
  showDevTools: true,
}

function read(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultSettings
    const parsed = JSON.parse(raw) as Partial<Settings>
    return {
      ...defaultSettings,
      ...parsed,
      notifyEnabled: { ...defaultSettings.notifyEnabled, ...(parsed.notifyEnabled ?? {}) },
    }
  } catch {
    return defaultSettings
  }
}

interface SettingsState extends Settings {
  panelOpen: boolean
  setPanelOpen: (open: boolean) => void
  update: (patch: Partial<Settings>) => void
  setNotifyEnabled: (type: NotifyType, enabled: boolean) => void
  /** 外部（如备份恢复）改写 localStorage 后，重新载入配置 */
  reloadFromStorage: () => void
  reset: () => void
}

function persist(settings: Settings) {
  try {
    const { panelOpen: _ignored, ...rest } = settings as SettingsState
    void _ignored
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rest))
  } catch {
    /* 忽略存储失败 */
  }
}

export const useSettings = create<SettingsState>((set, get) => ({
  ...read(),
  panelOpen: false,
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  update: (patch) => {
    set(patch)
    persist(get())
  },
  setNotifyEnabled: (type, enabled) => {
    const current = get().notifyEnabled
    const update = { notifyEnabled: { ...current, [type]: enabled } }
    set(update)
    persist(get())
  },
  reloadFromStorage: () => set(read()),
  reset: () => {
    set(defaultSettings)
    persist(get())
  },
}))
