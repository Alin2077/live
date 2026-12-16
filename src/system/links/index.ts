/**
 * 跨模块联动：任务 ↔ 日程、目标 ↔ 任务、标签聚合、写笔记深链。
 * 集中放在系统层，避免功能模块之间互相 import。
 */
import { db, notifyDataChanged, type EventRow, type TaskRow } from '@/data/db'
import { newEntity, uid } from '@/data/repository'
import { dateKey, buildDateTime } from '@/features/calendar/dateUtils'
import { categoryDef, money } from '@/features/ledger/store'

/** 把任务排进日程：用 dueDate 或今天，默认 09:00–10:00 */
export async function scheduleTask(task: TaskRow): Promise<EventRow> {
  if (task.eventId) {
    const existing = await db.events.get(task.eventId as never)
    if (existing) return existing
  }
  const key = task.dueDate || dateKey(new Date())
  const startAt = buildDateTime(key, 9, 0)
  const row: EventRow = {
    ...newEntity(uid()),
    title: task.title,
    startAt,
    endAt: startAt + 60 * 60 * 1000,
    allDay: false,
    repeat: 'none',
    done: task.done,
    sourceTaskId: task.id,
  }
  await db.events.add(row)
  await db.tasks.update(task.id, { eventId: row.id, updatedAt: Date.now() } as never)
  notifyDataChanged('events')
  notifyDataChanged('tasks')
  return row
}

/** 任务完成状态变化时，同步它排入的日程 */
export async function syncTaskEvent(task: TaskRow, done: boolean): Promise<void> {
  if (!task.eventId) return
  const event = await db.events.get(task.eventId as never)
  if (!event || event.done === done) return
  await db.events.update(event.id as never, { done, updatedAt: Date.now() } as never)
  notifyDataChanged('events')
}

/** 日程完成状态变化时，同步回来源任务 */
export async function syncEventTask(event: EventRow, done: boolean): Promise<void> {
  if (!event.sourceTaskId) return
  const task = await db.tasks.get(event.sourceTaskId as never)
  if (!task || task.done === done) return
  await db.tasks.update(task.id as never, { done, updatedAt: Date.now() } as never)
  notifyDataChanged('tasks')
}

/** 跳到笔记页并预填草稿标题 */
export function noteDeepLink(title: string): string {
  return `/notes?new=1&title=${encodeURIComponent(title)}`
}

const TABLE_INFO: Record<string, { group: string; path: string }> = {
  tasks: { group: '任务', path: '/tasks' },
  events: { group: '日程', path: '/calendar' },
  habits: { group: '习惯', path: '/habits' },
  notes: { group: '笔记', path: '/notes' },
  ledger: { group: '账目', path: '/ledger' },
  goals: { group: '目标', path: '/goals' },
  milestones: { group: '纪念日', path: '/milestones' },
}

export interface LinkedItem {
  id: string
  table: string
  entityId: string
  group: string
  path: string
  title: string
}

function titleOf(table: string, row: Record<string, unknown>): string {
  switch (table) {
    case 'tasks':
    case 'events':
    case 'goals':
    case 'milestones':
      return String(row.title ?? '未命名')
    case 'habits':
      return String(row.name ?? '未命名习惯')
    case 'notes': {
      const t = String(row.title ?? '').trim()
      if (t) return t
      const content = String(row.content ?? '').trim().split('\n')[0]
      return content.slice(0, 30) || '未命名笔记'
    }
    case 'ledger': {
      const amount = Number(row.amount ?? 0)
      const sign = row.type === 'income' ? '+' : '-'
      const cat = categoryDef(String(row.category ?? 'other'), row.type === 'income' ? 'income' : 'expense')
      return `${String(row.note ?? '').trim() || cat.name} ${sign}${money(amount)}`
    }
    default:
      return String(row.title ?? row.name ?? row.id ?? '记录')
  }
}

/** 按标签聚合所有模块里打过标的记录 */
export async function itemsWithTag(tagId: string): Promise<LinkedItem[]> {
  const links = await db.entityTags.where('tagId').equals(tagId).toArray()
  const out: LinkedItem[] = []
  for (const link of links) {
    const info = TABLE_INFO[link.table]
    if (!info) continue
    const row = await db.table(link.table).get(link.entityId as never) as Record<string, unknown> | undefined
    if (!row) continue
    out.push({
      id: link.id,
      table: link.table,
      entityId: link.entityId,
      group: info.group,
      path: info.path,
      title: titleOf(link.table, row),
    })
  }
  return out.sort((a, b) => a.group.localeCompare(b.group, 'zh-CN'))
}

/** 「本周一」之类的复盘笔记标题 */
export function reviewNoteTitle(label: string): string {
  return `${label} 复盘`
}

/** 目标下已完成的任务数（供 KR 自动统计） */
export function doneTasksOf(goalId: string, tasks: TaskRow[]): number {
  return tasks.filter((t) => t.goalId === goalId && t.done).length
}
