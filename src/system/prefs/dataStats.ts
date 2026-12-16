import { db } from '@/data/db'

export interface TableStat {
  name: string
  count: number
}

export interface DataStats {
  tables: number
  rows: number
  /** JSON 序列化后的 UTF-8 字节数（估算占用的存储空间） */
  bytes: number
  byTable: TableStat[]
}

/** 遍历所有表统计记录数与大致体积；新增功能表会自动纳入 */
export async function dataStats(): Promise<DataStats> {
  const encoder = new TextEncoder()
  const byTable: TableStat[] = []
  let bytes = 0
  let rows = 0
  for (const table of db.tables) {
    // 墓碑属于同步元数据，不算进用户数据概览
    if (table.name === 'syncTombstones') continue
    const list = await table.toArray()
    bytes += encoder.encode(JSON.stringify(list)).length
    rows += list.length
    byTable.push({ name: table.name, count: list.length })
  }
  byTable.sort((a, b) => b.count - a.count)
  return { tables: byTable.length, rows, bytes, byTable }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}
