import { create } from 'zustand'
import { db, dexieRepository, type MilestoneRow } from '@/data/db'
import { newEntity, uid } from '@/data/repository'
import { dateKey, fromDateKey } from '@/features/calendar/dateUtils'

const repo = dexieRepository<MilestoneRow>(db.milestones)
const DAY = 24 * 60 * 60 * 1000

export const MILESTONE_COLORS = [
  '#cf6a5c', '#6a9bd8', '#5fa77c', '#d6a447', '#9b7fd4', '#4fa8a0', '#d6819b', '#7a869a',
]

export interface MilestoneInput {
  title: string
  date: string
  repeatYearly: boolean
  note?: string
  color?: string
}

export interface Occurrence {
  date: string
  /** 距今天数，负数表示已过去 */
  days: number
  /** 一次性日子已经过去 */
  past: boolean
}

/** 下一次发生的日期与距今天数；每年重复的日子自动滚到下一次 */
export function occurrence(row: MilestoneRow, today: string = dateKey(new Date())): Occurrence {
  const diff = (a: string) => Math.round((fromDateKey(a).getTime() - fromDateKey(today).getTime()) / DAY)
  if (!row.repeatYearly) {
    const days = diff(row.date)
    return { date: row.date, days, past: days < 0 }
  }
  const [, m, d] = row.date.split('-').map(Number)
  const year = Number(today.slice(0, 4))
  const dateInYear = (y: number) => {
    const dt = new Date(y, m - 1, d)
    // 2 月 29 日在平年没有这一天，回退到当月最后一天
    if (dt.getMonth() !== m - 1) dt.setDate(0)
    return dateKey(dt)
  }
  let next = dateInYear(year)
  if (next < today) next = dateInYear(year + 1)
  return { date: next, days: diff(next), past: false }
}

export function dayText(o: Occurrence): string {
  if (o.past) return `已过去 ${-o.days} 天`
  if (o.days === 0) return '就是今天'
  return `还有 ${o.days} 天`
}

interface MilestoneState {
  rows: MilestoneRow[]
  loaded: boolean
  load: () => Promise<void>
  add: (input: MilestoneInput) => Promise<MilestoneRow>
  update: (id: string, patch: Partial<MilestoneInput>) => Promise<void>
  remove: (id: string) => Promise<void>
}

export const useMilestones = create<MilestoneState>((set, get) => ({
  rows: [],
  loaded: false,
  load: async () => {
    if (get().loaded) return
    set({ rows: await repo.list(), loaded: true })
  },
  add: async (input) => {
    const row: MilestoneRow = {
      ...newEntity(uid()),
      title: input.title.trim(),
      date: input.date,
      repeatYearly: input.repeatYearly,
      note: input.note?.trim() || undefined,
      color: input.color ?? MILESTONE_COLORS[get().rows.length % MILESTONE_COLORS.length],
    }
    await repo.add(row)
    set({ rows: [row, ...get().rows] })
    return row
  },
  update: async (id, patch) => {
    const clean = { ...patch }
    if (clean.note !== undefined) clean.note = clean.note.trim() || undefined
    await repo.update(id, clean)
    set({ rows: get().rows.map((r) => (r.id === id ? { ...r, ...clean } : r)) })
  },
  remove: async (id) => {
    await repo.remove(id)
    set({ rows: get().rows.filter((r) => r.id !== id) })
  },
}))

if (typeof window !== 'undefined') {
  window.addEventListener('live:data-changed', (event) => {
    const table = (event as CustomEvent<{ table?: string }>).detail?.table
    if (table && table !== 'milestones') return
    useMilestones.setState({ loaded: false })
    void useMilestones.getState().load()
  })
}
