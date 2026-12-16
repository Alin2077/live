import { CalendarDays } from 'lucide-react'
import { db } from '@/data/db'
import type { SearchProvider } from '@/core/types'
import { dateKey } from './dateUtils'

/** 日程搜索源：检索标题、地点、备注，跳转到对应日期 */
export const searchEvents: SearchProvider = {
  id: 'calendar-search',
  async search(query) {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const events = await db.events.toArray()
    return events
      .filter((e) =>
        e.title.toLowerCase().includes(q) ||
        e.location?.toLowerCase().includes(q) ||
        e.note?.toLowerCase().includes(q),
      )
      .slice(0, 20)
      .map((e) => ({
        id: `calendar:${e.id}`,
        title: e.title,
        subtitle: `${dateKey(new Date(e.startAt))}${e.location ? ` · ${e.location}` : ''}`,
        group: '日程',
        keywords: `${e.title} ${e.location ?? ''} ${e.note ?? ''}`,
        icon: CalendarDays,
        run: ({ navigate }) => navigate(`/calendar?date=${dateKey(new Date(e.startAt))}&focus=${e.id}`),
      }))
  },
}
