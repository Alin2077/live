import { Wallet } from 'lucide-react'
import { db } from '@/data/db'
import type { SearchProvider } from '@/core/types'
import { categoryDef, money } from './store'

/** 账目搜索源：检索备注与分类名，跳转到记账页 */
export const searchLedger: SearchProvider = {
  id: 'ledger-search',
  async search(query) {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const entries = await db.ledger.toArray()
    return entries
      .filter((e) => {
        if (e.note?.toLowerCase().includes(q)) return true
        return categoryDef(e.category, e.type).name.toLowerCase().includes(q)
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 20)
      .map((e) => ({
        id: `ledger:${e.id}`,
        title: `${e.type === 'income' ? '+' : '-'}${money(e.amount)} · ${categoryDef(e.category, e.type).name}`,
        subtitle: `${e.date}${e.note ? ' · ' + e.note : ''}`,
        group: '账目',
        keywords: `${e.note ?? ''} ${categoryDef(e.category, e.type).name} ${e.amount}`,
        icon: Wallet,
        run: ({ navigate }) => navigate('/ledger'),
      }))
  },
}
