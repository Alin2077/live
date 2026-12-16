import { ListTodo } from 'lucide-react'
import { db } from '@/data/db'
import type { SearchProvider } from '@/core/types'

/** 任务搜索源：从 IndexedDB 直接检索，返回可跳转的命中项 */
export const searchTasks: SearchProvider = {
  id: 'tasks-search',
  async search(query) {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const tasks = await db.tasks.toArray()
    return tasks
      .filter((t) => t.title.toLowerCase().includes(q))
      .slice(0, 20)
      .map((t) => ({
        id: `tasks:${t.id}`,
        title: t.title,
        subtitle: t.done ? '已完成' : '待办',
        group: '任务',
        keywords: t.title,
        icon: ListTodo,
        run: ({ navigate }) => navigate(`/tasks?focus=${t.id}`),
      }))
  },
}
