import { create } from 'zustand'
import { allSearchProviders } from '@/core/registry'
import type { SearchContext, SearchHit } from '@/core/types'

export interface SearchState {
  query: string
  results: SearchHit[]
  searching: boolean
  setQuery: (q: string, ctx: SearchContext) => void
  clear: () => void
}

/** 简单防抖 + 竞态序号：只让最后一次查询的结果落地 */
let debounceTimer: number | null = null
let requestSeq = 0

export const useSearch = create<SearchState>((set) => ({
  query: '',
  results: [],
  searching: false,
  setQuery: (query, ctx) => {
    set({ query })
    if (debounceTimer !== null) window.clearTimeout(debounceTimer)

    const q = query.trim()
    if (!q) {
      set({ results: [], searching: false })
      return
    }

    set({ searching: true })
    const seq = ++requestSeq
    debounceTimer = window.setTimeout(async () => {
      const providers = allSearchProviders(ctx)
      try {
        const batches = await Promise.all(
          providers.map(async (p) => {
            try {
              return await p.search(q)
            } catch {
              return [] // 单个搜索源失败不影响其他源
            }
          }),
        )
        const lower = q.toLowerCase()
        const merged = batches.flat().filter((hit) =>
          `${hit.title} ${hit.subtitle ?? ''} ${hit.keywords ?? ''} ${hit.group}`
            .toLowerCase()
            .includes(lower),
        )
        // 只接受最新一次查询的结果，避免竞态
        if (seq === requestSeq) set({ results: merged, searching: false })
      } catch {
        if (seq === requestSeq) set({ results: [], searching: false })
      }
    }, 120)
  },
  clear: () => {
    if (debounceTimer !== null) window.clearTimeout(debounceTimer)
    requestSeq++
    set({ query: '', results: [], searching: false })
  },
}))
