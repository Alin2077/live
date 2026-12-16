import { NotebookPen } from 'lucide-react'
import { db } from '@/data/db'
import type { SearchProvider } from '@/core/types'

/** 笔记搜索源：检索标题与正文，跳转到对应笔记 */
export const searchNotes: SearchProvider = {
  id: 'notes-search',
  async search(query) {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const notes = await db.notes.toArray()
    return notes
      .filter((n) =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q),
      )
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 20)
      .map((n) => ({
        id: `notes:${n.id}`,
        title: n.title || n.content.split('\n')[0] || '空笔记',
        subtitle: `${n.date}${n.mood ? ' · ' + n.mood : ''}`,
        group: '笔记',
        keywords: `${n.title} ${n.content}`,
        icon: NotebookPen,
        run: ({ navigate }) => navigate(`/notes?focus=${n.id}`),
      }))
  },
}
