/**
 * 同步引擎：收集本机增量、把远端变更合并进本机。
 *
 * 合并规则（两端一致）：
 * - 同 id 的记录比较 updatedAt，晚的胜出
 * - 删除以墓碑为准：墓碑时间不早于本地记录的 updatedAt 时才真的删
 * - 远端数据只写业务表，表名白名单来自 SYNC_TABLES，避免被写入未知结构
 */
import {
  db, SYNC_TABLES, clearTombstone, notifyDataChanged, pruneTombstones, recordTombstone,
  tombstoneId,
} from '@/data/db'
import type { Entity } from '@/data/repository'
import type { ApplyStats, Tombstone } from './types'

const SYNC_TABLE_SET = new Set<string>(SYNC_TABLES)

export interface ChangeSet {
  rows: Record<string, unknown[]>
  tombstones: Tombstone[]
}

/**
 * 收集 since 之后的变更。
 * since <= 0 或 full 为真时取全量——首次配对、备份导入后都走这条路。
 */
export async function collectChanges(since: number, full = false): Promise<ChangeSet> {
  const everything = full || since <= 0
  const rows: Record<string, unknown[]> = {}

  for (const name of SYNC_TABLES) {
    const table = db.table(name)
    const list = everything
      ? await table.toArray()
      : await table.where('updatedAt').above(since).toArray()
    if (list.length > 0) rows[name] = list
  }

  const tombstones = everything
    ? await db.syncTombstones.toArray()
    : await db.syncTombstones.where('deletedAt').above(since).toArray()

  return {
    rows,
    tombstones: tombstones.map(({ table, entityId, deletedAt }) => ({ table, entityId, deletedAt })),
  }
}

export function countRows(rows: Record<string, unknown[]>): number {
  return Object.values(rows).reduce((sum, list) => sum + list.length, 0)
}

/** 把远端变更合并进本机；返回各类操作的数量 */
export async function applyChanges(input: ChangeSet): Promise<ApplyStats> {
  const stats: ApplyStats = { inserted: 0, updated: 0, deleted: 0, skipped: 0 }

  await db.transaction('rw', db.tables, async () => {
    // 先写记录，再处理墓碑：同一条既被更新又被删时，墓碑时间更晚才会生效
    for (const [name, rows] of Object.entries(input.rows)) {
      if (!SYNC_TABLE_SET.has(name)) {
        stats.skipped += rows.length
        continue
      }
      const table = db.table(name)
      for (const raw of rows) {
        const remote = raw as Partial<Entity> | null
        const id = typeof remote?.id === 'string' ? remote.id : ''
        if (!id || typeof remote?.updatedAt !== 'number') {
          stats.skipped++
          continue
        }
        const local = (await table.get(id)) as Entity | undefined
        // 本机删过它，且删除时间不早于这条远端记录：不能被旧数据复活
        const localTomb = await db.syncTombstones.get(tombstoneId(name, id) as never)
        if (localTomb && localTomb.deletedAt >= remote.updatedAt) {
          stats.skipped++
          continue
        }
        if (!local) {
          await table.put(remote as never)
          await clearTombstone(name, id)
          stats.inserted++
        } else if (remote.updatedAt > local.updatedAt) {
          await table.put(remote as never)
          await clearTombstone(name, id)
          stats.updated++
        } else {
          stats.skipped++
        }
      }
    }

    for (const tomb of input.tombstones) {
      if (!SYNC_TABLE_SET.has(tomb.table)) {
        stats.skipped++
        continue
      }
      const table = db.table(tomb.table)
      const local = (await table.get(tomb.entityId)) as Entity | undefined
      if (!local) {
        // 本机没有这条：记下墓碑，防止以后被旧数据复活
        await recordTombstone(tomb.table, tomb.entityId, tomb.deletedAt)
        continue
      }
      if (local.updatedAt <= tomb.deletedAt) {
        await table.delete(tomb.entityId)
        await recordTombstone(tomb.table, tomb.entityId, tomb.deletedAt)
        stats.deleted++
      } else {
        // 本机改得更晚：保留本地版本，墓碑作废
        await clearTombstone(tomb.table, tomb.entityId)
        stats.skipped++
      }
    }
  })

  const changed = stats.inserted + stats.updated + stats.deleted
  if (changed > 0) notifyDataChanged()
  void pruneTombstones()
  return stats
}

/** 同步完成后刷新依赖数据库的内存态（提醒需要重新注册系统通知） */
export function refreshAfterSync(): void {
  void import('../scheduler').then(({ useScheduleStore }) => useScheduleStore.getState().load())
}

export { tombstoneId }
