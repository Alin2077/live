/**
 * 目标周期工具：把「年度 / 季度 / 月度 / 自定义」换算成本地日期键区间。
 * 统一用 dateKey，避免时区导致的跨日错位。
 */
import { dateKey, fromDateKey } from '@/features/calendar/dateUtils'
import type { GoalRow } from '@/data/db'

export type GoalPeriod = GoalRow['period']

export const PERIOD_LABELS: Record<GoalPeriod, string> = {
  year: '年度',
  quarter: '季度',
  month: '月度',
  custom: '自定义',
}

const DAY_MS = 24 * 60 * 60 * 1000

/** 按周期类型算出默认起止日期键 */
export function periodRange(period: GoalPeriod, base = new Date()): { start: string; end: string } {
  const y = base.getFullYear()
  const m = base.getMonth()
  switch (period) {
    case 'year':
      return { start: dateKey(new Date(y, 0, 1)), end: dateKey(new Date(y, 11, 31)) }
    case 'quarter': {
      const q = Math.floor(m / 3)
      return { start: dateKey(new Date(y, q * 3, 1)), end: dateKey(new Date(y, q * 3 + 3, 0)) }
    }
    case 'month':
      return { start: dateKey(new Date(y, m, 1)), end: dateKey(new Date(y, m + 1, 0)) }
    default:
      return { start: dateKey(base), end: dateKey(new Date(base.getTime() + 90 * DAY_MS)) }
  }
}

/** 周期展示文案，例如「2026 年度」或「12月1日 – 12月31日」 */
export function periodText(goal: GoalRow): string {
  if (goal.period === 'year') return `${goal.startDate.slice(0, 4)} 年度`
  if (goal.period === 'quarter') {
    const q = Math.floor(Number(goal.startDate.slice(5, 7)) / 3) + 1
    return `${goal.startDate.slice(0, 4)} 第 ${Math.min(q, 4)} 季度`
  }
  if (goal.period === 'month') return `${goal.startDate.slice(0, 4)} 年 ${Number(goal.startDate.slice(5, 7))} 月`
  return `${shortDate(goal.startDate)} – ${shortDate(goal.endDate)}`
}

function shortDate(key: string): string {
  const [, m, d] = key.split('-')
  return `${Number(m)}月${Number(d)}日`
}

/** 距结束日剩余天数；已过期返回负数，周期无效返回 null */
export function daysLeft(goal: GoalRow): number | null {
  const end = fromDateKey(goal.endDate).getTime()
  const today = fromDateKey(dateKey(new Date())).getTime()
  if (Number.isNaN(end)) return null
  return Math.round((end - today) / DAY_MS)
}

/** 周期总天数（含首尾） */
export function daysTotal(goal: GoalRow): number {
  const start = fromDateKey(goal.startDate).getTime()
  const end = fromDateKey(goal.endDate).getTime()
  return Math.max(1, Math.round((end - start) / DAY_MS) + 1)
}

/** 剩余天数的人话描述 */
export function deadlineText(goal: GoalRow): string {
  const left = daysLeft(goal)
  if (left === null) return ''
  if (left < 0) return `已结束 ${-left} 天`
  if (left === 0) return '今天截止'
  return `剩余 ${left} 天`
}
