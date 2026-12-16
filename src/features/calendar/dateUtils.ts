/**
 * 日程日期工具：月视图网格、日期键、重复规则展开。
 * 统一用「本地日期键 YYYY-MM-DD」做匹配，避免时区导致的跨日错位。
 */
import { usePrefs } from '@/system/prefs'

export interface MonthCell {
  date: Date
  key: string
  day: number
  inMonth: boolean
  isToday: boolean
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 取本地日期键 YYYY-MM-DD */
export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 解析日期键为本地零点的 Date；非法返回当天 */
export function fromDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  if (!y || !m || !d) return new Date()
  return new Date(y, m - 1, d)
}

/** 判断时间戳是否落在某本地日期键上 */
export function matchesDay(timestamp: number, key: string): boolean {
  return dateKey(new Date(timestamp)) === key
}

/** 一周的第一天：0=周日，1=周一，由「偏好」设置决定 */
export function weekStart(): 0 | 1 {
  return usePrefs.getState().weekStart
}

/** 某天在当前周内的序号，0 = 一周的第一天 */
export function weekdayIndex(date: Date): number {
  const d = date.getDay()
  return weekStart() === 1 ? (d + 6) % 7 : d
}

/** 星期表头，按「一周起始日」偏好排序 */
export function weekdays(): string[] {
  const base = ['日', '一', '二', '三', '四', '五', '六']
  return weekStart() === 1 ? [...base.slice(1), base[0]] : base
}

/**
 * 生成月视图网格：从所在周的第一天开始，补足到完整周（6 行 × 7 列 = 42 格）。
 * 一周起始日跟随「偏好」设置。
 */
export function monthGrid(year: number, month: number): MonthCell[] {
  const first = new Date(year, month, 1)
  const weekday = weekdayIndex(first)
  const start = new Date(year, month, 1 - weekday)
  const today = dateKey(new Date())
  const cells: MonthCell[] = []
  for (let i = 0; i < 42; i++) {
    const date = new Date(start)
    date.setDate(start.getDate() + i)
    const key = dateKey(date)
    cells.push({
      date,
      key,
      day: date.getDate(),
      inMonth: date.getMonth() === month,
      isToday: key === today,
    })
  }
  return cells
}

/** 星期表头（周一起） */
export const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

/** 格式化日期为中文：12月15日 周一 */
const WEEK_LABEL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
export function formatDate(date: Date): string {
  return `${date.getMonth() + 1}月${date.getDate()}日 ${WEEK_LABEL[date.getDay()]}`
}

/** 格式化时间：HH:mm */
export function formatTime(timestamp: number): string {
  const d = new Date(timestamp)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 时间区间文本；全天事件显示「全天」 */
export function timeRange(startAt: number, endAt: number, allDay: boolean): string {
  if (allDay) return '全天'
  const sameDay = dateKey(new Date(startAt)) === dateKey(new Date(endAt))
  return sameDay
    ? `${formatTime(startAt)} – ${formatTime(endAt)}`
    : `${formatDate(new Date(startAt))} ${formatTime(startAt)} → ${formatDate(new Date(endAt))} ${formatTime(endAt)}`
}

/** 创建「某天某时」的时间戳，默认 09:00 起、持续 1 小时 */
export function buildDateTime(key: string, hour = 9, minute = 0): number {
  const d = fromDateKey(key)
  d.setHours(hour, minute, 0, 0)
  return d.getTime()
}

/** 由日期键 + 起止时间输入构造事件时间；全天用当天 00:00–23:59 */
export function buildEventTimes(
  key: string,
  allDay: boolean,
  startInput: string,
  endInput: string,
): { startAt: number; endAt: number } {
  const d = fromDateKey(key)
  if (allDay) {
    const start = new Date(d)
    start.setHours(0, 0, 0, 0)
    const end = new Date(d)
    end.setHours(23, 59, 0, 0)
    return { startAt: start.getTime(), endAt: end.getTime() }
  }
  const [sh, sm] = startInput.split(':').map(Number)
  const [eh, em] = endInput.split(':').map(Number)
  const start = new Date(d)
  start.setHours(sh || 0, sm || 0, 0, 0)
  const end = new Date(d)
  end.setHours(eh || sh || 1, em || sm || 0, 0, 0)
  // 结束早于开始时，视为跨天，结束日 +1
  if (end.getTime() <= start.getTime()) end.setDate(end.getDate() + 1)
  return { startAt: start.getTime(), endAt: end.getTime() }
}

/** 把时间戳转成 datetime-local 输入所需的本地字符串 */
export function toTimeInput(timestamp: number): string {
  const d = new Date(timestamp)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 把时间戳转成 datetime-local 输入所需的完整日期时间字符串 */
export function toDateTimeLocal(timestamp: number): string {
  return `${dateKey(new Date(timestamp))}T${toTimeInput(timestamp)}`
}

export type RepeatRule = 'none' | 'daily' | 'weekly' | 'monthly'

/**
 * 判断一条重复日程是否「发生」在指定日期键上。
 * 一次性事件按 startAt 当天匹配；重复事件从首次日期起，按规则循环。
 */
export function repeatsOn(
  startAt: number,
  repeat: RepeatRule,
  key: string,
  until?: number,
): boolean {
  const target = fromDateKey(key).getTime()
  if (until !== undefined && target > until) return false
  const first = fromDateKey(dateKey(new Date(startAt))).getTime()
  if (target < first) return false
  const dayMs = 24 * 60 * 60 * 1000
  const diffDays = Math.round((target - first) / dayMs)
  if (repeat === 'none') return diffDays === 0
  if (repeat === 'daily') return true
  if (repeat === 'weekly') return diffDays % 7 === 0
  // monthly：按「日号」匹配，忽略月份天数差异（31 号在小月不显示）
  const firstDate = new Date(startAt)
  const targetDate = fromDateKey(key)
  return targetDate.getDate() === firstDate.getDate()
}
