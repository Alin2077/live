import { Flame } from 'lucide-react'
import { db } from '@/data/db'
import type { SearchProvider } from '@/core/types'

/** 习惯搜索源：检索名称与备注，跳转到习惯页 */
export const searchHabits: SearchProvider = {
  id: 'habits-search',
  async search(query) {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const habits = await db.habits.toArray()
    return habits
      .filter((h) =>
        h.name.toLowerCase().includes(q) ||
        h.note?.toLowerCase().includes(q),
      )
      .slice(0, 20)
      .map((h) => ({
        id: `habits:${h.id}`,
        title: h.name,
        subtitle: h.archived ? '已归档' : `每周 ${h.targetPerWeek} 次`,
        group: '习惯',
        keywords: `${h.name} ${h.note ?? ''}`,
        icon: Flame,
        run: ({ navigate }) => navigate('/habits'),
      }))
  },
}
