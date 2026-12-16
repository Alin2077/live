import Dexie, { type EntityTable } from 'dexie'
import type { Repository, Entity } from './repository'
import { uid } from './repository'

/**
 * 本地数据库：表名即功能模块名。
 * 新增功能模块时，在这里加一张表即可（类型 + stores 声明）。
 */
export interface TaskRow extends Entity {
  title: string
  done: boolean
  dueDate?: string
  priority: 'low' | 'medium' | 'high'
  /** 关联生成的日程事件 id（任务排入日程后写入） */
  eventId?: string
  /** 关联的目标 id，供目标的 KR 自动统计完成数 */
  goalId?: string
}

/** 回收站条目：保存被删数据的完整快照，来源表与删除时间 */
export interface TrashEntry {
  id: string
  table: string
  entityId: string
  payload: string
  deletedAt: number
}

/** 提醒/计划任务：到点触发通知，支持一次性与重复 */
export interface ScheduleRow extends Entity {
  title: string
  message?: string
  /** 触发时间戳（ms） */
  dueAt: number
  /** 重复规则；none 为一次性 */
  repeat: 'none' | 'daily' | 'weekly'
  enabled: boolean
  /** 最近一次触发时间，避免重复提醒 */
  lastFiredAt?: number
  /** 可选：来源模块与实体 id，便于点击提醒跳转 */
  source?: { module: string; entityId?: string }
}

/** 标签：跨模块统一打标 */
export interface TagRow extends Entity {
  name: string
  color: string
}

/** 实体-标签关联：table + entityId 指向任意功能模块的任意记录 */
export interface EntityTagRow extends Entity {
  table: string
  entityId: string
  tagId: string
}

/**
 * 日程事件：时间轴上的安排，与任务互补（任务管「做什么」，日程管「何时做」）。
 * startAt/endAt 用时间戳（ms）；allDay 为 true 时忽略具体时分。
 */
export interface EventRow extends Entity {
  title: string
  startAt: number
  endAt: number
  allDay: boolean
  location?: string
  note?: string
  /** 重复规则；none 为一次性 */
  repeat: 'none' | 'daily' | 'weekly' | 'monthly'
  done: boolean
  /** 由哪个任务排入日程而来，便于双向同步完成状态 */
  sourceTaskId?: string
}

/** 习惯定义：重复的行为，按周设定目标频次 */
export interface HabitRow extends Entity {
  name: string
  /** 主题色 */
  color: string
  /** 图标标识（lucide 名称） */
  icon: string
  /** 每周目标打卡天数 1-7 */
  targetPerWeek: number
  note?: string
  archived: boolean
}

/** 习惯打卡记录：habitId + 日期键，一天一条 */
export interface HabitLogRow extends Entity {
  habitId: string
  /** 本地日期键 YYYY-MM-DD */
  date: string
}

/** 笔记/日记：一条随手记录，可置顶、带心情，走 Repository 回收站 */
export interface NoteRow extends Entity {
  /** 标题（可为空，正文首行作兜底显示） */
  title: string
  /** 正文（纯文本） */
  content: string
  /** 本地日期键 YYYY-MM-DD */
  date: string
  /** 心情 emoji */
  mood?: string
  /** 是否置顶 */
  pinned: boolean
}

/** 账目流水：一笔收入或支出，按本地日期归属月份 */
export interface LedgerRow extends Entity {
  /** 金额（元），恒为正数，方向由 type 决定 */
  amount: number
  type: 'expense' | 'income'
  /** 内置分类 id，见 features/ledger/categories */
  category: string
  /** 本地日期键 YYYY-MM-DD */
  date: string
  note?: string
}

/** 纪念日 / 倒计时：一个值得记住的日子，可每年重复 */
export interface MilestoneRow extends Entity {
  title: string
  /** 本地日期键 YYYY-MM-DD */
  date: string
  /** 每年重复（生日、纪念日）；false 为一次性倒计时 */
  repeatYearly: boolean
  note?: string
  color: string
}

/** 月度预算：category='total' 为当月总预算，其余为支出分类 id */
export interface BudgetRow extends Entity {
  /** 月份键 YYYY-MM */
  month: string
  category: string
  amount: number
}

/** 目标（OKR 中的 O）：给任务、日程、习惯一个方向 */
export interface GoalRow extends Entity {
  title: string
  description?: string
  /** 周期类型，决定默认起止日期与展示文案 */
  period: 'year' | 'quarter' | 'month' | 'custom'
  /** 本地日期键 YYYY-MM-DD */
  startDate: string
  endDate: string
  color: string
  status: 'active' | 'completed' | 'archived'
}

/** 关键结果（OKR 中的 KR）：把目标量化成可衡量的结果 */
export interface KeyResultRow extends Entity {
  goalId: string
  title: string
  /** 目标值，恒为正数 */
  target: number
  /** 手动记录的当前值；source='habit' 时由打卡数覆盖 */
  current: number
  /** 单位，如「次」「页」「公里」 */
  unit: string
  /** 进度来源：手动更新、关联习惯自动计数，或关联任务自动计数 */
  source: 'manual' | 'habit' | 'task'
  /** source='habit' 时关联的习惯 id */
  habitId?: string
}

/**
 * 同步墓碑：记录「某条记录在什么时候被删除」。
 * 局域网同步只交换增量，没有墓碑的话另一端永远不知道你删过东西。
 * id 固定为 `${table}:${entityId}`，同一条记录重复删除只会覆盖时间戳。
 */
export interface SyncTombstone {
  id: string
  table: string
  entityId: string
  deletedAt: number
}

/** 参与局域网同步的业务表；回收站与同步自身的表属于设备本地状态，不同步 */
export const SYNC_TABLES = [
  'tasks', 'schedules', 'tags', 'entityTags', 'events', 'habits', 'habitLogs',
  'notes', 'ledger', 'goals', 'keyResults', 'budgets', 'milestones',
] as const

export type SyncTableName = (typeof SYNC_TABLES)[number]

class LiveDB extends Dexie {
  tasks!: EntityTable<TaskRow, 'id'>
  trash!: EntityTable<TrashEntry, 'id'>
  schedules!: EntityTable<ScheduleRow, 'id'>
  tags!: EntityTable<TagRow, 'id'>
  entityTags!: EntityTable<EntityTagRow, 'id'>
  events!: EntityTable<EventRow, 'id'>
  habits!: EntityTable<HabitRow, 'id'>
  habitLogs!: EntityTable<HabitLogRow, 'id'>
  notes!: EntityTable<NoteRow, 'id'>
  ledger!: EntityTable<LedgerRow, 'id'>
  goals!: EntityTable<GoalRow, 'id'>
  keyResults!: EntityTable<KeyResultRow, 'id'>
  budgets!: EntityTable<BudgetRow, 'id'>
  milestones!: EntityTable<MilestoneRow, 'id'>
  syncTombstones!: EntityTable<SyncTombstone, 'id'>

  constructor() {
    super('live-planner')
    this.version(1).stores({
      tasks: 'id, createdAt, done, dueDate',
    })
    // v2：新增回收站表。已有用户的旧数据会保留。
    this.version(2).stores({
      tasks: 'id, createdAt, done, dueDate',
      trash: 'id, table, entityId, deletedAt',
    })
    // v3：新增提醒调度与跨模块标签
    this.version(3).stores({
      tasks: 'id, createdAt, done, dueDate',
      trash: 'id, table, entityId, deletedAt',
      schedules: 'id, dueAt, enabled, repeat, createdAt',
      tags: 'id, name, createdAt',
      entityTags: 'id, table, entityId, tagId, [table+entityId], [table+tagId]',
    })
    // v4：新增日程表。任务数据、提醒、标签等全部保留。
    this.version(4).stores({
      tasks: 'id, createdAt, done, dueDate',
      trash: 'id, table, entityId, deletedAt',
      schedules: 'id, dueAt, enabled, repeat, createdAt',
      tags: 'id, name, createdAt',
      entityTags: 'id, table, entityId, tagId, [table+entityId], [table+tagId]',
      events: 'id, startAt, done, repeat, createdAt',
    })
    // v5：新增习惯与打卡记录
    this.version(5).stores({
      tasks: 'id, createdAt, done, dueDate',
      trash: 'id, table, entityId, deletedAt',
      schedules: 'id, dueAt, enabled, repeat, createdAt',
      tags: 'id, name, createdAt',
      entityTags: 'id, table, entityId, tagId, [table+entityId], [table+tagId]',
      events: 'id, startAt, done, repeat, createdAt',
      habits: 'id, archived, createdAt',
      habitLogs: 'id, habitId, date, [habitId+date]',
    })
    // v6：新增笔记表。历史数据全部保留。
    this.version(6).stores({
      tasks: 'id, createdAt, done, dueDate',
      trash: 'id, table, entityId, deletedAt',
      schedules: 'id, dueAt, enabled, repeat, createdAt',
      tags: 'id, name, createdAt',
      entityTags: 'id, table, entityId, tagId, [table+entityId], [table+tagId]',
      events: 'id, startAt, done, repeat, createdAt',
      habits: 'id, archived, createdAt',
      habitLogs: 'id, habitId, date, [habitId+date]',
      notes: 'id, date, pinned, createdAt',
    })
    // v7：新增账目表。历史数据全部保留。
    this.version(7).stores({
      tasks: 'id, createdAt, done, dueDate',
      trash: 'id, table, entityId, deletedAt',
      schedules: 'id, dueAt, enabled, repeat, createdAt',
      tags: 'id, name, createdAt',
      entityTags: 'id, table, entityId, tagId, [table+entityId], [table+tagId]',
      events: 'id, startAt, done, repeat, createdAt',
      habits: 'id, archived, createdAt',
      habitLogs: 'id, habitId, date, [habitId+date]',
      notes: 'id, date, pinned, createdAt',
      ledger: 'id, date, type, category, createdAt',
    })
    // v8：新增目标（OKR 的 O）与关键结果（KR）。历史数据全部保留。
    this.version(8).stores({
      tasks: 'id, createdAt, done, dueDate',
      trash: 'id, table, entityId, deletedAt',
      schedules: 'id, dueAt, enabled, repeat, createdAt',
      tags: 'id, name, createdAt',
      entityTags: 'id, table, entityId, tagId, [table+entityId], [table+tagId]',
      events: 'id, startAt, done, repeat, createdAt',
      habits: 'id, archived, createdAt',
      habitLogs: 'id, habitId, date, [habitId+date]',
      notes: 'id, date, pinned, createdAt',
      ledger: 'id, date, type, category, createdAt',
      goals: 'id, status, endDate, createdAt',
      keyResults: 'id, goalId, createdAt',
    })
    // v9：新增月度预算表。历史数据全部保留。
    this.version(9).stores({
      tasks: 'id, createdAt, done, dueDate',
      trash: 'id, table, entityId, deletedAt',
      schedules: 'id, dueAt, enabled, repeat, createdAt',
      tags: 'id, name, createdAt',
      entityTags: 'id, table, entityId, tagId, [table+entityId], [table+tagId]',
      events: 'id, startAt, done, repeat, createdAt',
      habits: 'id, archived, createdAt',
      habitLogs: 'id, habitId, date, [habitId+date]',
      notes: 'id, date, pinned, createdAt',
      ledger: 'id, date, type, category, createdAt',
      goals: 'id, status, endDate, createdAt',
      keyResults: 'id, goalId, createdAt',
      budgets: 'id, month, category, [month+category], createdAt',
    })
    // v10：新增纪念日 / 倒计时。历史数据全部保留。
    this.version(10).stores({
      tasks: 'id, createdAt, done, dueDate',
      trash: 'id, table, entityId, deletedAt',
      schedules: 'id, dueAt, enabled, repeat, createdAt',
      tags: 'id, name, createdAt',
      entityTags: 'id, table, entityId, tagId, [table+entityId], [table+tagId]',
      events: 'id, startAt, done, repeat, createdAt',
      habits: 'id, archived, createdAt',
      habitLogs: 'id, habitId, date, [habitId+date]',
      notes: 'id, date, pinned, createdAt',
      ledger: 'id, date, type, category, createdAt',
      goals: 'id, status, endDate, createdAt',
      keyResults: 'id, goalId, createdAt',
      budgets: 'id, month, category, [month+category], createdAt',
      milestones: 'id, date, repeatYearly, createdAt',
    })
    // v11：局域网同步。为每张业务表补 updatedAt 索引（增量同步按它取变更），
    // 并新增墓碑表记录删除。历史数据全部保留。
    this.version(11).stores({
      tasks: 'id, createdAt, updatedAt, done, dueDate',
      trash: 'id, table, entityId, deletedAt',
      schedules: 'id, dueAt, enabled, repeat, createdAt, updatedAt',
      tags: 'id, name, createdAt, updatedAt',
      entityTags: 'id, table, entityId, tagId, [table+entityId], [table+tagId], createdAt, updatedAt',
      events: 'id, startAt, done, repeat, createdAt, updatedAt',
      habits: 'id, archived, createdAt, updatedAt',
      habitLogs: 'id, habitId, date, [habitId+date], createdAt, updatedAt',
      notes: 'id, date, pinned, createdAt, updatedAt',
      ledger: 'id, date, type, category, createdAt, updatedAt',
      goals: 'id, status, endDate, createdAt, updatedAt',
      keyResults: 'id, goalId, createdAt, updatedAt',
      budgets: 'id, month, category, [month+category], createdAt, updatedAt',
      milestones: 'id, date, repeatYearly, createdAt, updatedAt',
      syncTombstones: 'id, table, entityId, [table+entityId], deletedAt',
    }).upgrade(async (tx) => {
      // 极少数历史行可能缺 updatedAt，补成 createdAt，避免增量同步漏掉它们
      for (const name of SYNC_TABLES) {
        const table = tx.table(name)
        const rows = await table.toArray()
        const missing = rows.filter((r) => typeof r.updatedAt !== 'number')
        if (missing.length === 0) continue
        await table.bulkPut(
          missing.map((r) => ({ ...r, updatedAt: typeof r.createdAt === 'number' ? r.createdAt : Date.now() })),
        )
      }
    })
  }
}

export const db = new LiveDB()

/**
 * 兜底：任何绕过 Repository 的直接写入也要带 updatedAt，否则同步会漏掉这次修改。
 * 只补缺失字段，已经显式带上的时间戳（比如同步写入的远端数据）原样保留。
 */
const STAMP_EXEMPT = new Set(['trash', 'syncTombstones'])
for (const table of db.tables) {
  if (STAMP_EXEMPT.has(table.name)) continue
  table.hook('creating', (_primKey, obj) => {
    const row = obj as Partial<Entity>
    if (typeof row.createdAt !== 'number') row.createdAt = Date.now()
    if (typeof row.updatedAt !== 'number') row.updatedAt = Date.now()
  })
  table.hook('updating', (modifications) => {
    const mods = modifications as Partial<Entity>
    if (typeof mods.updatedAt !== 'number') mods.updatedAt = Date.now()
  })
}

/** 数据变更事件：功能模块的 store 监听它来刷新内存态 */
export function notifyDataChanged(table?: string) {
  window.dispatchEvent(new CustomEvent('live:data-changed', { detail: { table } }))
}

/* ---------------- 同步墓碑 ---------------- */

export function tombstoneId(table: string, entityId: string): string {
  return `${table}:${entityId}`
}

/** 记录一条删除；重复调用只会把删除时间刷新为最新 */
export async function recordTombstone(
  table: string,
  entityId: string,
  deletedAt = Date.now(),
): Promise<void> {
  await db.syncTombstones.put({ id: tombstoneId(table, entityId), table, entityId, deletedAt })
}

/** 记录被恢复或重新写入时，清掉它的墓碑 */
export async function clearTombstone(table: string, entityId: string): Promise<void> {
  await db.syncTombstones.delete(tombstoneId(table, entityId) as never)
}

/**
 * 删除一行并留下墓碑，供同步传播。
 * 用于不进回收站的删除：级联删除的子记录、打卡取消、标签关联等。
 */
export async function removeWithTombstone(tableName: string, id: string): Promise<void> {
  await db.table(tableName).delete(id as never)
  await recordTombstone(tableName, id)
}

/** 清理过期墓碑，避免表无限增长 */
export async function pruneTombstones(maxAgeMs = 90 * 24 * 60 * 60 * 1000): Promise<number> {
  const cutoff = Date.now() - maxAgeMs
  const stale = await db.syncTombstones.where('deletedAt').below(cutoff).primaryKeys()
  if (stale.length === 0) return 0
  await db.syncTombstones.bulkDelete(stale as never[])
  return stale.length
}

/* ---------------- 回收站与撤销 ---------------- */

/** 撤销栈只记录删除操作；撤销 = 从回收站恢复最近一条 */
interface UndoEntry {
  trashId: string
  at: number
}
const undoStack: UndoEntry[] = []

export function canUndo(): boolean {
  return undoStack.length > 0
}

/** 写入回收站并压入撤销栈；由 Repository.remove 调用 */
export async function recordDeletion<T extends Entity>(tableName: string, item: T): Promise<TrashEntry> {
  const entry: TrashEntry = {
    id: uid(),
    table: tableName,
    entityId: item.id,
    payload: JSON.stringify(item),
    deletedAt: Date.now(),
  }
  await db.trash.add(entry)
  undoStack.push({ trashId: entry.id, at: Date.now() })
  return entry
}

export function listTrash(): Promise<TrashEntry[]> {
  return db.trash.orderBy('deletedAt').reverse().toArray()
}

function removeFromUndoStack(trashId: string) {
  const index = undoStack.findIndex((item) => item.trashId === trashId)
  if (index >= 0) undoStack.splice(index, 1)
}

/** 恢复到原表；返回被恢复的回收站条目 */
export async function restoreFromTrash(trashId: string): Promise<TrashEntry | undefined> {
  const entry = await db.trash.get(trashId as never)
  if (!entry) return undefined
  const entity = JSON.parse(entry.payload)
  await db.table(entry.table).put(entity)
  await clearTombstone(entry.table, entry.entityId)
  await db.trash.delete(trashId as never)
  removeFromUndoStack(trashId)
  notifyDataChanged(entry.table)
  return entry
}

/** 撤销最近一次删除 */
export async function undoLast(): Promise<TrashEntry | undefined> {
  const last = undoStack.pop()
  if (!last) return undefined
  // 回收站可能已被清空，此时撤销无效
  return restoreFromTrash(last.trashId)
}

export function purgeTrash(trashId: string): Promise<void> {
  removeFromUndoStack(trashId)
  return db.trash.delete(trashId as never)
}

export function clearTrash(): Promise<void> {
  undoStack.length = 0
  return db.trash.clear()
}

/**
 * 工厂函数：把 Dexie 表适配成通用 Repository。
 * remove 采用软删除——先写回收站快照，再从原表移除。
 * 主键 id 恒为 string，Dexie 的 InsertType 对自增键允许 undefined，
 * 这里用类型断言收敛到稳定的 string，业务层无需感知。
 */
export function dexieRepository<T extends Entity>(table: EntityTable<T, 'id'>): Repository<T> {
  const key = (id: string): never => id as never
  return {
    list: () => table.orderBy('createdAt').reverse().toArray(),
    get: (id) => table.get(key(id)),
    add: async (item) => {
      await table.add(item)
    },
    update: async (id, patch) => {
      const spec = { ...patch, updatedAt: Date.now() } as never
      await table.update(key(id), spec)
    },
    remove: async (id) => {
      const item = await table.get(key(id))
      if (!item) return
      await recordDeletion(table.name, item)
      await table.delete(key(id))
      // 墓碑让另一台设备知道这条被删了，而不是下次同步又把它拉回来
      await recordTombstone(table.name, id)
    },
  }
}
