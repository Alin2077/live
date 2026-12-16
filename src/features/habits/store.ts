import { create } from 'zustand'
import { db, dexieRepository, removeWithTombstone, type HabitRow, type HabitLogRow } from '@/data/db'
import { newEntity, uid } from '@/data/repository'
import { dateKey, fromDateKey } from '@/features/calendar/dateUtils'

const repo = dexieRepository<HabitRow>(db.habits)

export interface HabitInput {
  name: string
  color?: string
  icon?: string
  targetPerWeek?: number
  note?: string
}

/** 连续打卡天数统计结果 */
export interface StreakInfo {
  /** 当前连续天数（从今天或昨天往前数） */
  current: number
  /** 历史最长连续天数 */
  best: number
}

interface HabitState {
  habits: HabitRow[]
  logs: HabitLogRow[]
  loaded: boolean
  load: () => Promise<void>
  add: (input: HabitInput) => Promise<HabitRow>
  update: (id: string, patch: Partial<HabitInput & { archived: boolean }>) => Promise<void>
  remove: (id: string) => Promise<void>
  /** 切换某习惯在某日期的打卡状态 */
  toggle: (habitId: string, date: string) => Promise<void>
  /** 某习惯某日期是否已打卡 */
  isDone: (habitId: string, date: string) => boolean
  /** 连续天数统计 */
  streak: (habitId: string) => StreakInfo
  /** 某日期已打卡的数量（针对活跃习惯） */
  doneCountOn: (date: string) => number
}

export const HABIT_COLORS = [
  '#6a9bd8', '#5fa77c', '#d6a447', '#cf6a5c', '#9b7fd4', '#4fa8a0', '#d6819b', '#7a869a',
]

/** 计算连续天数：从今天（未打卡则从昨天）往前，遇到未打卡日中断 */
function computeStreak(doneSet: Set<string>): StreakInfo {
  const dayMs = 24 * 60 * 60 * 1000
  const today = fromDateKey(dateKey(new Date())).getTime()
  let cursor = today
  // 今天还没打卡，从昨天开始算，避免"今天还没到"就断签
  if (!doneSet.has(dateKey(new Date(cursor)))) cursor -= dayMs

  let current = 0
  while (doneSet.has(dateKey(new Date(cursor)))) {
    current++
    cursor -= dayMs
  }

  // 历史最长：按时间排序，遍历所有打卡记录找连续段
  const dates = [...doneSet]
    .map((k) => fromDateKey(k).getTime())
    .sort((a, b) => a - b)
  let best = 0
  let run = 0
  let prev: number | null = null
  for (const t of dates) {
    if (prev !== null && t - prev === dayMs) run++
    else run = 1
    if (run > best) best = run
    prev = t
  }
  return { current, best }
}

export const useHabits = create<HabitState>((set, get) => ({
  habits: [],
  logs: [],
  loaded: false,
  load: async () => {
    if (get().loaded) return
    const [habits, logs] = await Promise.all([
      repo.list(),
      db.habitLogs.toArray(),
    ])
    set({ habits, logs, loaded: true })
  },
  add: async (input) => {
    const clean = input.name.trim()
    if (!clean) throw new Error('名称不能为空')
    const row: HabitRow = {
      ...newEntity(uid()),
      name: clean,
      color: input.color ?? HABIT_COLORS[get().habits.length % HABIT_COLORS.length],
      icon: input.icon ?? 'Sparkles',
      targetPerWeek: input.targetPerWeek ?? 7,
      note: input.note?.trim() || undefined,
      archived: false,
    }
    await repo.add(row)
    set({ habits: [row, ...get().habits] })
    return row
  },
  update: async (id, patch) => {
    await repo.update(id, patch)
    set({ habits: get().habits.map((h) => (h.id === id ? { ...h, ...patch } : h)) })
  },
  remove: async (id) => {
    // 习惯本身走 Repository（进回收站）；打卡记录级联删除
    const related = get().logs.filter((l) => l.habitId === id)
    await Promise.all(related.map((l) => removeWithTombstone('habitLogs', l.id)))
    await repo.remove(id)
    set({
      habits: get().habits.filter((h) => h.id !== id),
      logs: get().logs.filter((l) => l.habitId !== id),
    })
  },
  toggle: async (habitId, date) => {
    const existing = get().logs.find((l) => l.habitId === habitId && l.date === date)
    if (existing) {
      await removeWithTombstone('habitLogs', existing.id)
      set({ logs: get().logs.filter((l) => l.id !== existing.id) })
    } else {
      const row: HabitLogRow = { ...newEntity(uid()), habitId, date }
      await db.habitLogs.add(row)
      set({ logs: [...get().logs, row] })
    }
  },
  isDone: (habitId, date) =>
    get().logs.some((l) => l.habitId === habitId && l.date === date),
  streak: (habitId) => {
    const doneSet = new Set(
      get().logs.filter((l) => l.habitId === habitId).map((l) => l.date),
    )
    return computeStreak(doneSet)
  },
  doneCountOn: (date) => {
    const activeIds = new Set(get().habits.filter((h) => !h.archived).map((h) => h.id))
    return new Set(
      get().logs.filter((l) => l.date === date && activeIds.has(l.habitId)).map((l) => l.habitId),
    ).size
  },
}))

// 外部数据变更（回收站恢复、备份导入）时重载
if (typeof window !== 'undefined') {
  window.addEventListener('live:data-changed', (event) => {
    const table = (event as CustomEvent<{ table?: string }>).detail?.table
    if (table && table !== 'habits' && table !== 'habitLogs') return
    useHabits.setState({ loaded: false })
    void useHabits.getState().load()
  })
}
