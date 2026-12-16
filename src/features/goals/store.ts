/**
 * 目标 / OKR 的数据层：
 * - goals 与 keyResults 都走通用 Repository（软删除 → 回收站）
 * - 关键结果可关联习惯，进度由周期内的打卡记录自动算出，与手动更新并存
 */
import { create } from 'zustand'
import {
  db, dexieRepository, removeWithTombstone,
  type GoalRow, type KeyResultRow, type HabitLogRow, type TaskRow,
} from '@/data/db'
import { newEntity, uid } from '@/data/repository'
import { doneTasksOf } from '@/system/links'
import { dateKey } from '@/features/calendar/dateUtils'
import { periodRange, type GoalPeriod } from './periodUtils'

const goalRepo = dexieRepository<GoalRow>(db.goals)
const krRepo = dexieRepository<KeyResultRow>(db.keyResults)

export const GOAL_COLORS = [
  '#6a9bd8', '#5fa77c', '#d6a447', '#cf6a5c', '#9b7fd4', '#4fa8a0', '#d6819b', '#7a869a',
]

export interface GoalInput {
  title: string
  description?: string
  period: GoalPeriod
  startDate?: string
  endDate?: string
  color?: string
}

export interface KRInput {
  goalId: string
  title: string
  target: number
  unit?: string
  source?: 'manual' | 'habit' | 'task'
  habitId?: string
  current?: number
}

/** 关键结果的实际当前值：关联习惯按打卡数、关联任务按该目标下已完成任务数覆盖手动值 */
export function currentOf(
  kr: KeyResultRow,
  goal: GoalRow,
  logs: HabitLogRow[],
  tasks: TaskRow[] = [],
): number {
  if (kr.source === 'habit' && kr.habitId) {
    return logs.filter(
      (l) => l.habitId === kr.habitId && l.date >= goal.startDate && l.date <= goal.endDate,
    ).length
  }
  if (kr.source === 'task') {
    return doneTasksOf(goal.id, tasks)
  }
  return kr.current
}

/** 单个关键结果的完成比例 0..1 */
export function percentOf(
  kr: KeyResultRow, goal: GoalRow, logs: HabitLogRow[], tasks: TaskRow[] = [],
): number {
  if (kr.target <= 0) return 0
  return Math.min(1, Math.max(0, currentOf(kr, goal, logs, tasks) / kr.target))
}

/** 目标整体进度 = 全部关键结果进度的平均 */
export function progressOf(
  goal: GoalRow, allKrs: KeyResultRow[], logs: HabitLogRow[], tasks: TaskRow[] = [],
) {
  const krs = allKrs.filter((k) => k.goalId === goal.id)
  if (krs.length === 0) return { percent: 0, done: 0, total: 0 }
  const sum = krs.reduce((acc, k) => acc + percentOf(k, goal, logs, tasks), 0)
  return {
    percent: sum / krs.length,
    done: krs.filter((k) => percentOf(k, goal, logs, tasks) >= 1).length,
    total: krs.length,
  }
}

interface GoalState {
  goals: GoalRow[]
  keyResults: KeyResultRow[]
  loaded: boolean
  load: () => Promise<void>
  add: (input: GoalInput) => Promise<GoalRow>
  update: (id: string, patch: Partial<GoalInput & { status: GoalRow['status'] }>) => Promise<void>
  remove: (id: string) => Promise<void>
  addKR: (input: KRInput) => Promise<KeyResultRow>
  updateKR: (id: string, patch: Partial<KRInput>) => Promise<void>
  removeKR: (id: string) => Promise<void>
  /** 手动关键结果 +/- 一步，关联习惯的不允许手动改 */
  bumpKR: (id: string, delta: number) => Promise<void>
}

export const useGoals = create<GoalState>((set, get) => ({
  goals: [],
  keyResults: [],
  loaded: false,
  load: async () => {
    if (get().loaded) return
    const [goals, keyResults] = await Promise.all([goalRepo.list(), krRepo.list()])
    set({ goals, keyResults, loaded: true })
  },
  add: async (input) => {
    const range = periodRange(input.period)
    const row: GoalRow = {
      ...newEntity(uid()),
      title: input.title.trim(),
      description: input.description?.trim() || undefined,
      period: input.period,
      startDate: input.startDate || range.start,
      endDate: input.endDate || range.end,
      color: input.color ?? GOAL_COLORS[get().goals.length % GOAL_COLORS.length],
      status: 'active',
    }
    await goalRepo.add(row)
    set({ goals: [row, ...get().goals] })
    return row
  },
  update: async (id, patch) => {
    await goalRepo.update(id, patch)
    set({ goals: get().goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) })
  },
  remove: async (id) => {
    // 关键结果是目标的子记录，随目标一起删除；目标本身进回收站可恢复
    const related = get().keyResults.filter((k) => k.goalId === id)
    await Promise.all(related.map((k) => removeWithTombstone('keyResults', k.id)))
    await goalRepo.remove(id)
    set({
      goals: get().goals.filter((g) => g.id !== id),
      keyResults: get().keyResults.filter((k) => k.goalId !== id),
    })
  },
  addKR: async (input) => {
    const row: KeyResultRow = {
      ...newEntity(uid()),
      goalId: input.goalId,
      title: input.title.trim(),
      target: Math.max(1, input.target),
      unit: input.unit?.trim() || '',
      source: input.source ?? 'manual',
      habitId: input.source === 'habit' ? input.habitId : undefined,
      current: input.current ?? 0,
    }
    await krRepo.add(row)
    set({ keyResults: [...get().keyResults, row] })
    return row
  },
  updateKR: async (id, patch) => {
    const clean = { ...patch }
    if (clean.source && clean.source !== 'habit') clean.habitId = undefined
    await krRepo.update(id, clean)
    set({ keyResults: get().keyResults.map((k) => (k.id === id ? { ...k, ...clean } : k)) })
  },
  removeKR: async (id) => {
    await removeWithTombstone('keyResults', id)
    set({ keyResults: get().keyResults.filter((k) => k.id !== id) })
  },
  bumpKR: async (id, delta) => {
    const target = get().keyResults.find((k) => k.id === id)
    if (!target || target.source !== 'manual') return
    const current = Math.max(0, target.current + delta)
    await get().updateKR(id, { current })
  },
}))

// 外部数据变更（回收站恢复、备份导入、习惯打卡）时重载
if (typeof window !== 'undefined') {
  window.addEventListener('live:data-changed', (event) => {
    const table = (event as CustomEvent<{ table?: string }>).detail?.table
    if (table && table !== 'goals' && table !== 'keyResults' && table !== 'habitLogs') return
    useGoals.setState({ loaded: false })
    void useGoals.getState().load()
  })
}

/** 今天日期键，供页面与表单使用 */
export const todayKey = () => dateKey(new Date())
