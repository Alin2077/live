import type { BudgetRow, EventRow, HabitLogRow, HabitRow, LedgerRow, NoteRow, TaskRow } from '@/data/db'
import { summarize, categoryDef, money, type MonthSummary } from '@/features/ledger/store'
import { budgetOverview } from '@/features/ledger/budgets'
import { dateKey } from '@/features/calendar/dateUtils'
import { targetFor, type Period } from './periodUtils'

export interface DayPoint {
  date: string
  /** 当天完成的任务数 */
  tasks: number
  /** 当天打卡次数 */
  checkins: number
  /** 当天支出 */
  expense: number
}

export interface HabitStat {
  id: string
  name: string
  color: string
  count: number
  target: number
  archived: boolean
}

export interface ReviewData {
  period: Period
  /** 本期内新增的任务 */
  tasksCreated: TaskRow[]
  /** 本期内完成的任务 */
  tasksDone: TaskRow[]
  /** 截至期末仍未完成且已过期 */
  tasksOverdue: TaskRow[]
  eventsTotal: number
  eventsDone: number
  checkins: number
  habitStats: HabitStat[]
  ledger: MonthSummary
  notes: NoteRow[]
  /** 心情计数，降序 */
  moods: { mood: string; count: number }[]
  days: DayPoint[]
  highlights: string[]
  /** 周期内是否完全没有数据 */
  empty: boolean
}

function inPeriod(date: string, p: Period): boolean {
  return date >= p.start && date <= p.end
}

function tsInPeriod(ts: number, p: Period): boolean {
  return inPeriod(dateKey(new Date(ts)), p)
}

/** 把各模块数据按周期汇总，并生成几条亮点 */
export function buildReview(
  period: Period,
  tasks: TaskRow[],
  events: EventRow[],
  habits: HabitRow[],
  logs: HabitLogRow[],
  notes: NoteRow[],
  ledger: LedgerRow[],
  budgets: BudgetRow[] = [],
): ReviewData {
  const tasksCreated = tasks.filter((t) => tsInPeriod(t.createdAt, period))
  // 任务没有完成时间字段；勾选完成是唯一会改动 updatedAt 的操作，以此判断本期完成
  const tasksDone = tasks.filter((t) => t.done && tsInPeriod(t.updatedAt, period))
  const tasksOverdue = tasks.filter((t) => !t.done && t.dueDate && t.dueDate < period.end)

  const periodEvents = events.filter((e) => tsInPeriod(e.startAt, period))
  const eventsTotal = periodEvents.length
  const eventsDone = periodEvents.filter((e) => e.done).length

  const periodLogs = logs.filter((l) => inPeriod(l.date, period))
  const checkins = periodLogs.length
  // 目标按已过去的天数折算：进行中的周期周中不按整周算，否则周中永远达不到
  const todayIndex = period.days.indexOf(dateKey(new Date()))
  const elapsedDays = todayIndex >= 0 ? todayIndex + 1 : (dateKey(new Date()) > period.end ? period.days.length : 1)
  const habitStats: HabitStat[] = habits.map((h) => ({
    id: h.id,
    name: h.name,
    color: h.color,
    count: periodLogs.filter((l) => l.habitId === h.id).length,
    target: targetFor(h.targetPerWeek, elapsedDays),
    archived: h.archived,
  }))

  const ledgerSummary = summarize(ledger.filter((e) => inPeriod(e.date, period)))

  const periodNotes = notes.filter((n) => inPeriod(n.date, period))
  const moodMap = new Map<string, number>()
  for (const n of periodNotes) if (n.mood) moodMap.set(n.mood, (moodMap.get(n.mood) ?? 0) + 1)
  const moods = [...moodMap.entries()].map(([mood, count]) => ({ mood, count })).sort((a, b) => b.count - a.count)

  const dayMap = new Map<string, DayPoint>()
  for (const date of period.days) dayMap.set(date, { date, tasks: 0, checkins: 0, expense: 0 })
  for (const t of tasksDone) {
    const d = dayMap.get(dateKey(new Date(t.updatedAt)))
    if (d) d.tasks++
  }
  for (const l of periodLogs) {
    const d = dayMap.get(l.date)
    if (d) d.checkins++
  }
  for (const e of ledger) {
    if (e.type !== 'expense' || !inPeriod(e.date, period)) continue
    const d = dayMap.get(e.date)
    if (d) d.expense += e.amount
  }
  const days = period.days.map((date) => dayMap.get(date)!)

  const highlights: string[] = []
  if (tasksCreated.length > 0) {
    const createdDone = tasksCreated.filter((t) => t.done).length
    highlights.push(`新增 ${tasksCreated.length} 个任务，已完成 ${createdDone} 个`)
  }
  if (tasksDone.length > tasksCreated.filter((t) => t.done).length) highlights.push(`共完成 ${tasksDone.length} 个任务`)
  if (eventsTotal > 0) highlights.push(`${eventsTotal} 项日程，完成 ${eventsDone} 项`)
  if (checkins > 0) {
    const best = [...habitStats].sort((a, b) => b.count - a.count)[0]
    highlights.push(`打卡 ${checkins} 次，「${best.name}」最坚持（${best.count} 次）`)
    const met = habitStats.filter((h) => !h.archived && h.count >= h.target).length
    const active = habitStats.filter((h) => !h.archived).length
    if (active > 0) highlights.push(`${active} 个进行中的习惯里，${met} 个达到本期目标`)
  }
  if (ledgerSummary.expense > 0) {
    const top = ledgerSummary.byCategory[0]
    const share = Math.round((top.amount / ledgerSummary.expense) * 100)
    highlights.push(`支出 ${money(ledgerSummary.expense)}，「${categoryDef(top.id, 'expense').name}」占 ${share}%`)
  }
  if (ledgerSummary.income > 0) {
    highlights.push(ledgerSummary.balance >= 0
      ? `收入 ${money(ledgerSummary.income)}，结余 ${money(ledgerSummary.balance)}`
      : `收入 ${money(ledgerSummary.income)}，超支 ${money(-ledgerSummary.balance)}`)
  }
  // 月复盘才对照月度预算；周复盘不混入月度口径
  if (period.kind === 'month' && budgets.length > 0) {
    const bo = budgetOverview(period.key, ledger, budgets)
    if (bo.total) {
      highlights.push(bo.total.over
        ? `本月支出超出总预算 ${money(bo.total.spent - bo.total.limit)}`
        : `本月总预算还剩 ${money(bo.total.limit - bo.total.spent)}`)
    }
    const overCats = bo.categories.filter((c) => c.over)
    if (overCats.length > 0) {
      highlights.push(`${overCats.length} 个分类预算超支：${overCats.map((c) => c.name).join('、')}`)
    }
  }
  if (periodNotes.length > 0) {
    highlights.push(moods.length > 0
      ? `写下 ${periodNotes.length} 篇笔记，最常出现的心情是 ${moods[0].mood}`
      : `写下 ${periodNotes.length} 篇笔记`)
  }
  if (tasksOverdue.length > 0) highlights.push(`还有 ${tasksOverdue.length} 个过期未完成的任务`)

  const empty = highlights.length === 0
  return {
    period, tasksCreated, tasksDone, tasksOverdue,
    eventsTotal, eventsDone, checkins, habitStats, ledger: ledgerSummary,
    notes: periodNotes, moods, days, highlights, empty,
  }
}
