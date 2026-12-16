import { CalendarHeart } from 'lucide-react'
import { db } from '@/data/db'
import type { SearchProvider } from '@/core/types'
import { occurrence, dayText } from './store'
import { dateKey } from '@/features/calendar/dateUtils'

/** 纪念日搜索源：检索名称与备注，跳转到纪念日页 */
export const searchMilestones: SearchProvider = {
  id: 'milestones-search',
  async search(query) {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const today = dateKey(new Date())
    const rows = await db.milestones.toArray()
    return rows
      .filter((r) => r.title.toLowerCase().includes(q) || r.note?.toLowerCase().includes(q))
      .slice(0, 20)
      .map((r) => ({
        id: `milestones:${r.id}`,
        title: r.title,
        subtitle: `${r.date}${r.repeatYearly ? ' · 每年' : ''} · ${dayText(occurrence(r, today))}`,
        group: '纪念日',
        keywords: `${r.note ?? ''} ${r.date}`,
        icon: CalendarHeart,
        run: ({ navigate }) => navigate('/milestones'),
      }))
  },
}
