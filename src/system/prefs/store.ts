import { create } from 'zustand'

/**
 * 业务偏好：与系统设置（通知/日志/快捷键等）分开存放。
 * 系统设置管「应用怎么表现」，业务偏好管「你的生活怎么被记录」。
 * 非 React 代码可用 usePrefs.getState() 直接读取。
 */

export interface CategoryDef {
  id: string
  name: string
  color: string
}

export type CategoryType = 'expense' | 'income'

/** 启动时的自动更新策略 */
export type AutoUpdateMode = 'off' | 'notify' | 'auto'

export interface CustomCategories {
  expense: CategoryDef[]
  income: CategoryDef[]
}

export interface Prefs {
  /** 金额前缀符号，空字符串表示不显示 */
  currency: string
  /** 一周的第一天：0=周日，1=周一 */
  weekStart: 0 | 1
  /** 日程默认提前提醒分钟数，0 为不自动提醒 */
  defaultRemindMinutes: number
  /** 距上次备份超过 N 天时提示，0 为关闭 */
  backupReminderDays: number
  /** 用户自定义记账分类，追加在内置分类之后 */
  customCategories: CustomCategories
  /** 启动时检查更新：关闭 / 提示后由用户确认 / 自动下载安装 */
  autoUpdate: AutoUpdateMode
}

export const defaultPrefs: Prefs = {
  currency: '¥',
  weekStart: 1,
  defaultRemindMinutes: 0,
  backupReminderDays: 0,
  customCategories: { expense: [], income: [] },
  autoUpdate: 'notify',
}

export const CURRENCY_OPTIONS = [
  { value: '¥', label: '人民币 ¥' },
  { value: '$', label: '美元 $' },
  { value: '€', label: '欧元 €' },
  { value: '£', label: '英镑 £' },
  { value: '', label: '不显示符号' },
]

export const CATEGORY_COLORS = [
  '#cf6a5c', '#4fa8a0', '#9b7fd4', '#6a9bd8', '#d6a447',
  '#d6819b', '#5fa77c', '#7a869a', '#b07b4f', '#7f8fb5',
]

const STORAGE_KEY = 'live-prefs'

function read(): Prefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultPrefs
    const parsed = JSON.parse(raw) as Partial<Prefs>
    return {
      ...defaultPrefs,
      ...parsed,
      customCategories: {
        expense: Array.isArray(parsed.customCategories?.expense) ? parsed.customCategories.expense : [],
        income: Array.isArray(parsed.customCategories?.income) ? parsed.customCategories.income : [],
      },
    }
  } catch {
    return defaultPrefs
  }
}

interface PrefsState extends Prefs {
  update: (patch: Partial<Prefs>) => void
  addCategory: (type: CategoryType, name: string, color: string) => CategoryDef | null
  updateCategory: (type: CategoryType, id: string, patch: Partial<CategoryDef>) => void
  removeCategory: (type: CategoryType, id: string) => void
  /** 外部（备份恢复）改写 localStorage 后重新载入 */
  reloadFromStorage: () => void
  reset: () => void
}

function persist(state: PrefsState): Prefs {
  const prefs: Prefs = {
    currency: state.currency,
    weekStart: state.weekStart,
    defaultRemindMinutes: state.defaultRemindMinutes,
    backupReminderDays: state.backupReminderDays,
    customCategories: state.customCategories,
    autoUpdate: state.autoUpdate,
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    /* 忽略存储失败 */
  }
  return prefs
}

function newId(): string {
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export const usePrefs = create<PrefsState>((set, get) => ({
  ...read(),
  update: (patch) => {
    set(patch)
    persist(get())
  },
  addCategory: (type, name, color) => {
    const trimmed = name.trim()
    if (!trimmed) return null
    const list = get().customCategories[type]
    if (list.some((c) => c.name === trimmed)) return null
    const item: CategoryDef = { id: newId(), name: trimmed, color }
    const customCategories = { ...get().customCategories, [type]: [...list, item] }
    set({ customCategories })
    persist(get())
    return item
  },
  updateCategory: (type, id, patch) => {
    const customCategories = {
      ...get().customCategories,
      [type]: get().customCategories[type].map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }
    set({ customCategories })
    persist(get())
  },
  removeCategory: (type, id) => {
    const customCategories = {
      ...get().customCategories,
      [type]: get().customCategories[type].filter((c) => c.id !== id),
    }
    set({ customCategories })
    persist(get())
  },
  reloadFromStorage: () => set(read()),
  reset: () => {
    set(defaultPrefs)
    persist(get())
  },
}))

/** 金额符号；空符号时返回空串 */
export function currencySymbol(): string {
  return usePrefs.getState().currency
}

/** 带货币符号的金额文本 */
export function money(n: number): string {
  const digits = n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${currencySymbol()}${digits}`
}
