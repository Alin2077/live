import { create } from 'zustand'
import { db, dexieRepository, type LedgerRow } from '@/data/db'
import { newEntity, uid } from '@/data/repository'
import { dateKey } from '@/features/calendar/dateUtils'
import { usePrefs, type CategoryDef } from '@/system/prefs'

export { money } from '@/system/prefs'
export type { CategoryDef } from '@/system/prefs'

const repo = dexieRepository<LedgerRow>(db.ledger)

/** 内置分类：id 稳定，用于统计与展示 */

export const EXPENSE_CATEGORIES: CategoryDef[] = [
  { id: 'food', name: '餐饮', color: '#cf6a5c' },
  { id: 'transport', name: '交通', color: '#4fa8a0' },
  { id: 'shopping', name: '购物', color: '#9b7fd4' },
  { id: 'housing', name: '居住', color: '#6a9bd8' },
  { id: 'fun', name: '娱乐', color: '#d6a447' },
  { id: 'medical', name: '医疗', color: '#d6819b' },
  { id: 'study', name: '学习', color: '#5fa77c' },
  { id: 'other', name: '其他', color: '#7a869a' },
]

export const INCOME_CATEGORIES: CategoryDef[] = [
  { id: 'salary', name: '工资', color: '#5fa77c' },
  { id: 'bonus', name: '奖金', color: '#d6a447' },
  { id: 'invest', name: '理财', color: '#6a9bd8' },
  { id: 'parttime', name: '兼职', color: '#9b7fd4' },
  { id: 'other', name: '其他', color: '#7a869a' },
]

/** 内置分类 + 用户在「偏好」里追加的自定义分类 */
export function categoriesOf(type: LedgerRow['type']): CategoryDef[] {
  const base = type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES
  return [...base, ...usePrefs.getState().customCategories[type]]
}

/** 按 id 查分类定义；找不到时回退到「其他」 */
export function categoryDef(id: string, type: LedgerRow['type']): CategoryDef {
  const found = categoriesOf(type).find((c) => c.id === id)
  return found ?? { id: 'other', name: '其他', color: '#7a869a' }
}

/** 金额数值格式化：千分位，两位小数（不含货币符号，用 money 显示符号） */
export function formatMoney(n: number): string {
  return n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** 月份键 YYYY-MM */
export function monthKeyOf(dateKeyStr: string): string {
  return dateKeyStr.slice(0, 7)
}

/** 月份前后移动，返回新的 YYYY-MM */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** YYYY-MM → 「2026年12月」 */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${y}年${m}月`
}

export interface LedgerInput {
  amount: number
  type: LedgerRow['type']
  category: string
  date: string
  note?: string
}

interface LedgerState {
  entries: LedgerRow[]
  loaded: boolean
  load: () => Promise<void>
  add: (input: LedgerInput) => Promise<LedgerRow>
  update: (id: string, patch: Partial<LedgerInput>) => Promise<void>
  remove: (id: string) => Promise<void>
}

/** 排序：日期倒序，同日按创建时间倒序 */
export function sortEntries(entries: LedgerRow[]): LedgerRow[] {
  return [...entries].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    return b.createdAt - a.createdAt
  })
}

export interface MonthSummary {
  expense: number
  income: number
  /** 结余 = 收入 - 支出 */
  balance: number
  /** 按分类汇总的支出，降序 */
  byCategory: { id: string; amount: number }[]
}

export function summarize(entries: LedgerRow[]): MonthSummary {
  let expense = 0
  let income = 0
  const catMap = new Map<string, number>()
  for (const e of entries) {
    if (e.type === 'expense') {
      expense += e.amount
      catMap.set(e.category, (catMap.get(e.category) ?? 0) + e.amount)
    } else {
      income += e.amount
    }
  }
  const byCategory = [...catMap.entries()]
    .map(([id, amount]) => ({ id, amount }))
    .sort((a, b) => b.amount - a.amount)
  return { expense, income, balance: income - expense, byCategory }
}

export const useLedger = create<LedgerState>((set, get) => ({
  entries: [],
  loaded: false,
  load: async () => {
    if (get().loaded) return
    const entries = await repo.list()
    set({ entries, loaded: true })
  },
  add: async (input) => {
    if (!(input.amount > 0)) throw new Error('金额必须大于 0')
    const row: LedgerRow = {
      ...newEntity(uid()),
      amount: Math.round(input.amount * 100) / 100,
      type: input.type,
      category: input.category,
      date: input.date || dateKey(new Date()),
      note: input.note?.trim() || undefined,
    }
    await repo.add(row)
    set({ entries: [row, ...get().entries] })
    return row
  },
  update: async (id, patch) => {
    const clean: Partial<LedgerInput> = { ...patch }
    if (clean.amount !== undefined) clean.amount = Math.round(clean.amount * 100) / 100
    if (clean.note !== undefined) clean.note = clean.note.trim() || undefined
    await repo.update(id, clean)
    set({ entries: get().entries.map((e) => (e.id === id ? { ...e, ...clean } : e)) })
  },
  remove: async (id) => {
    await repo.remove(id)
    set({ entries: get().entries.filter((e) => e.id !== id) })
  },
}))

// 外部数据变更（回收站恢复、备份导入）时重载
if (typeof window !== 'undefined') {
  window.addEventListener('live:data-changed', (event) => {
    const table = (event as CustomEvent<{ table?: string }>).detail?.table
    if (table && table !== 'ledger') return
    useLedger.setState({ loaded: false })
    void useLedger.getState().load()
  })
}
