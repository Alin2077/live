import { dateKey, fromDateKey, weekdays, weekdayIndex } from '@/features/calendar/dateUtils'

export type PeriodKind = 'week' | 'month'

export interface Period {
  kind: PeriodKind
  /** 周：周一的日期键；月：YYYY-MM */
  key: string
  /** 起止日期键，均为本地日期 */
  start: string
  end: string
  /** 周期内每一天的日期键 */
  days: string[]
}

const DAY = 24 * 60 * 60 * 1000

function enumerate(start: string, end: string): string[] {
  const out: string[] = []
  let cursor = fromDateKey(start).getTime()
  const stop = fromDateKey(end).getTime()
  while (cursor <= stop) {
    out.push(dateKey(new Date(cursor)))
    cursor += DAY
  }
  return out
}

/** 由类型与键得到完整周期 */
export function periodOf(kind: PeriodKind, key: string): Period {
  if (kind === 'month') {
    const [y, m] = [Number(key.slice(0, 4)), Number(key.slice(5, 7))]
    const start = dateKey(new Date(y, m - 1, 1))
    const end = dateKey(new Date(y, m, 0))
    return { kind, key, start, end, days: enumerate(start, end) }
  }
  const monday = fromDateKey(key)
  const start = dateKey(monday)
  const end = dateKey(new Date(monday.getTime() + 6 * DAY))
  return { kind, key, start, end, days: enumerate(start, end) }
}

/** 当前周期的键 */
export function currentKey(kind: PeriodKind): string {
  const now = new Date()
  if (kind === 'month') return dateKey(now).slice(0, 7)
  return dateKey(new Date(now.getTime() - weekdayIndex(now) * DAY))
}

/** 前后移动一期 */
export function shiftKey(kind: PeriodKind, key: string, delta: number): string {
  if (kind === 'month') {
    const [y, m] = [Number(key.slice(0, 4)), Number(key.slice(5, 7))]
    const d = new Date(y, m - 1 + delta, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  }
  return dateKey(new Date(fromDateKey(key).getTime() + delta * 7 * DAY))
}

function md(date: string): string {
  return `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`
}

/** 周期名称：「12月14日 – 12月20日」或「2026年12月」 */
export function periodLabel(p: Period): string {
  if (p.kind === 'month') return `${p.key.slice(0, 4)}年${Number(p.key.slice(5, 7))}月`
  return `${md(p.start)} – ${md(p.end)}`
}

/** 「第 3 周」「12月」这类短标签，用于图表 */
export function dayTick(date: string, kind: PeriodKind): string {
  return kind === 'week' ? weekdays()[weekdayIndex(fromDateKey(date))] : String(Number(date.slice(8, 10)))
}

/** 今天所在周所有习惯的满额目标 */
export function targetFor(targetPerWeek: number, dayCount: number): number {
  return Math.max(1, Math.round((targetPerWeek * dayCount) / 7))
}
