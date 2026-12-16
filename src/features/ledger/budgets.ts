import { create } from 'zustand'
import { db, dexieRepository, type BudgetRow, type LedgerRow } from '@/data/db'
import { newEntity, uid } from '@/data/repository'
import { monthKeyOf, summarize, categoryDef } from './store'

const repo = dexieRepository<BudgetRow>(db.budgets)

/** 总预算使用的虚拟分类 id */
export const TOTAL_BUDGET = 'total'

interface BudgetState {
  rows: BudgetRow[]
  loaded: boolean
  load: () => Promise<void>
  /** 设置某月某分类的预算；amount <= 0 表示删除该预算 */
  set: (month: string, category: string, amount: number) => Promise<void>
  remove: (id: string) => Promise<void>
}

export const useBudgets = create<BudgetState>((set, get) => ({
  rows: [],
  loaded: false,
  load: async () => {
    if (get().loaded) return
    set({ rows: await repo.list(), loaded: true })
  },
  set: async (month, category, amount) => {
    const value = Math.round(amount * 100) / 100
    const existing = get().rows.find((r) => r.month === month && r.category === category)
    if (value <= 0) {
      if (existing) await get().remove(existing.id)
      return
    }
    if (existing) {
      await repo.update(existing.id, { amount: value })
      set({ rows: get().rows.map((r) => (r.id === existing.id ? { ...r, amount: value } : r)) })
    } else {
      const row: BudgetRow = { ...newEntity(uid()), month, category, amount: value }
      await repo.add(row)
      set({ rows: [row, ...get().rows] })
    }
  },
  remove: async (id) => {
    await repo.remove(id)
    set({ rows: get().rows.filter((r) => r.id !== id) })
  },
}))

if (typeof window !== 'undefined') {
  window.addEventListener('live:data-changed', (event) => {
    const table = (event as CustomEvent<{ table?: string }>).detail?.table
    if (table && table !== 'budgets') return
    useBudgets.setState({ loaded: false })
    void useBudgets.getState().load()
  })
}

export interface BudgetUsage {
  category: string
  name: string
  color: string
  limit: number
  spent: number
  /** 已用比例，0 起，可超过 1 */
  ratio: number
  over: boolean
}

export interface BudgetOverview {
  total: BudgetUsage | null
  categories: BudgetUsage[]
  /** 超支的预算条数（含总预算） */
  overCount: number
  /** 本月剩余可用额度（无总预算时为 null） */
  remaining: number | null
}

/** 汇总某月预算与实际支出 */
export function budgetOverview(
  month: string,
  entries: LedgerRow[],
  budgets: BudgetRow[],
): BudgetOverview {
  const monthEntries = entries.filter((e) => monthKeyOf(e.date) === month)
  const summary = summarize(monthEntries)
  const spentMap = new Map(summary.byCategory.map((c) => [c.id, c.amount]))
  const ofMonth = budgets.filter((b) => b.month === month)

  const make = (category: string, limit: number, spent: number): BudgetUsage => {
    const cat = category === TOTAL_BUDGET
      ? { name: '本月总预算', color: 'var(--accent)' }
      : categoryDef(category, 'expense')
    return {
      category,
      name: cat.name,
      color: cat.color,
      limit,
      spent,
      ratio: limit > 0 ? spent / limit : 0,
      over: spent > limit,
    }
  }

  const totalRow = ofMonth.find((b) => b.category === TOTAL_BUDGET)
  const total = totalRow ? make(TOTAL_BUDGET, totalRow.amount, summary.expense) : null
  const categories = ofMonth
    .filter((b) => b.category !== TOTAL_BUDGET)
    .map((b) => make(b.category, b.amount, spentMap.get(b.category) ?? 0))
    .sort((a, b) => b.spent - a.spent)

  const all = [...(total ? [total] : []), ...categories]
  return {
    total,
    categories,
    overCount: all.filter((u) => u.over).length,
    remaining: total ? total.limit - total.spent : null,
  }
}

/** 近 N 个月（含指定月）的收支序列，用于趋势图 */
export interface TrendPoint {
  month: string
  label: string
  income: number
  expense: number
}

export function monthlyTrend(
  entries: LedgerRow[],
  endMonth: string,
  count = 6,
): TrendPoint[] {
  const [y, m] = endMonth.split('-').map(Number)
  const points: TrendPoint[] = []
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1)
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const s = summarize(entries.filter((e) => monthKeyOf(e.date) === month))
    points.push({ month, label: `${d.getMonth() + 1}月`, income: s.income, expense: s.expense })
  }
  return points
}
