import {
  listTrash, restoreFromTrash, purgeTrash, clearTrash,
  type TrashEntry,
} from '@/data/db'
import { notify } from '../notify'

export { listTrash }
export type { TrashEntry }

const TABLE_LABELS: Record<string, string> = {
  tasks: '任务',
  events: '日程',
  habits: '习惯',
  habitLogs: '打卡记录',
  notes: '笔记',
  ledger: '账目',
  goals: '目标',
  keyResults: '关键结果',
  budgets: '预算',
  milestones: '纪念日',
  trash: '回收站',
}

/** 从快照里取一个可展示的名称，让回收站条目不是一串 id */
export function describeEntry(entry: TrashEntry): { title: string; tableLabel: string } {
  let title = entry.entityId
  try {
    const data = JSON.parse(entry.payload) as Record<string, unknown>
    title = (data.title as string) || (data.name as string)
      || (data.content as string)?.slice(0, 24) || entry.entityId
  } catch { /* 保留 id */ }
  return { title, tableLabel: TABLE_LABELS[entry.table] ?? entry.table }
}

/** 恢复条目并给出反馈 */
export async function restoreEntry(trashId: string): Promise<boolean> {
  const entry = await restoreFromTrash(trashId)
  if (!entry) return false
  const { title, tableLabel } = describeEntry(entry)
  notify.success('已恢复', `「${title}」已回到${tableLabel}`)
  return true
}

/** 彻底删除（不可恢复） */
export async function purgeEntry(trashId: string): Promise<void> {
  await purgeTrash(trashId)
  notify.success('已彻底删除', '该条目无法再恢复')
}

/** 清空回收站 */
export async function emptyTrash(): Promise<void> {
  await clearTrash()
  notify.success('回收站已清空')
}
