import { Target } from 'lucide-react'
import { db } from '@/data/db'
import type { SearchProvider, SearchHit } from '@/core/types'

/** 目标搜索源：检索目标与关键结果标题，命中后定位到所属目标 */
export const searchGoals: SearchProvider = {
  id: 'goals-search',
  async search(query) {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const [goals, krs] = await Promise.all([db.goals.toArray(), db.keyResults.toArray()])
    const goalHits: SearchHit[] = goals
      .filter((g) => g.title.toLowerCase().includes(q) || g.description?.toLowerCase().includes(q))
      .map((g) => ({
        id: `goals:${g.id}`,
        title: g.title,
        subtitle: `目标 · ${g.status === 'completed' ? '已完成' : g.status === 'archived' ? '已归档' : '进行中'}`,
        group: '目标',
        keywords: `${g.title} ${g.description ?? ''}`,
        icon: Target,
        run: ({ navigate }) => navigate(`/goals?focus=${g.id}`),
      }))
    const krHits: SearchHit[] = krs
      .filter((k) => k.title.toLowerCase().includes(q))
      .map((k) => ({
        id: `goals:kr:${k.id}`,
        title: k.title,
        subtitle: `关键结果 · ${k.current}/${k.target} ${k.unit}`,
        group: '目标',
        keywords: k.title,
        icon: Target,
        run: ({ navigate }) => navigate(`/goals?focus=${k.goalId}`),
      }))
    return [...goalHits, ...krHits].slice(0, 20)
  },
}
