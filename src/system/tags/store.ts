import { create } from 'zustand'
import { db, notifyDataChanged, removeWithTombstone, type TagRow, type EntityTagRow } from '@/data/db'
import { newEntity, uid } from '@/data/repository'

export const TAG_COLORS = [
  '#6a9bd8', '#5fa77c', '#d6a447', '#cf6a5c', '#9b7fd4', '#4fa8a0', '#d6819b', '#7a869a',
]

export interface TagState {
  tags: TagRow[]
  loaded: boolean
  load: () => Promise<void>
  add: (name: string, color?: string) => Promise<TagRow | undefined>
  update: (id: string, patch: Partial<Pick<TagRow, 'name' | 'color'>>) => Promise<void>
  remove: (id: string) => Promise<void>
  /** 给任意模块的实体打标（table + entityId） */
  tagEntity: (table: string, entityId: string, tagId: string) => Promise<void>
  untagEntity: (table: string, entityId: string, tagId: string) => Promise<void>
  /** 取某实体的所有标签 */
  tagsOf: (table: string, entityId: string) => TagRow[]
  /** 取打过某标签的实体 id 列表 */
  entityIdsWithTag: (table: string, tagId: string) => Promise<string[]>
  /** 关联的原始行，便于按需加载 */
  links: EntityTagRow[]
}

export const useTags = create<TagState>((set, get) => ({
  tags: [],
  links: [],
  loaded: false,
  load: async () => {
    const [tags, links] = await Promise.all([db.tags.toArray(), db.entityTags.toArray()])
    set({ tags, links, loaded: true })
  },
  add: async (name, color) => {
    const clean = name.trim()
    if (!clean) return undefined
    // 同名去重（大小写不敏感）
    if (get().tags.some((t) => t.name.toLowerCase() === clean.toLowerCase())) return undefined
    const row: TagRow = {
      ...newEntity(uid()),
      name: clean,
      color: color ?? TAG_COLORS[get().tags.length % TAG_COLORS.length],
    }
    await db.tags.add(row)
    set({ tags: [...get().tags, row] })
    return row
  },
  update: async (id, patch) => {
    await db.tags.update(id, { ...patch, updatedAt: Date.now() } as never)
    set({ tags: get().tags.map((t) => (t.id === id ? { ...t, ...patch } : t)) })
  },
  remove: async (id) => {
    // 级联删除所有打标关联
    const links = get().links.filter((l) => l.tagId === id)
    await Promise.all(links.map((l) => removeWithTombstone('entityTags', l.id)))
    await removeWithTombstone('tags', id)
    set({
      tags: get().tags.filter((t) => t.id !== id),
      links: get().links.filter((l) => l.tagId !== id),
    })
    notifyDataChanged('tags')
  },
  tagEntity: async (table, entityId, tagId) => {
    if (get().links.some((l) => l.table === table && l.entityId === entityId && l.tagId === tagId)) {
      return
    }
    const row: EntityTagRow = { ...newEntity(uid()), table, entityId, tagId }
    await db.entityTags.add(row)
    set({ links: [...get().links, row] })
  },
  untagEntity: async (table, entityId, tagId) => {
    const link = get().links.find(
      (l) => l.table === table && l.entityId === entityId && l.tagId === tagId,
    )
    if (!link) return
    await removeWithTombstone('entityTags', link.id)
    set({ links: get().links.filter((l) => l.id !== link.id) })
  },
  tagsOf: (table, entityId) => {
    const tagIds = new Set(
      get().links
        .filter((l) => l.table === table && l.entityId === entityId)
        .map((l) => l.tagId),
    )
    return get().tags.filter((t) => tagIds.has(t.id))
  },
  entityIdsWithTag: async (table, tagId) => {
    return get().links
      .filter((l) => l.table === table && l.tagId === tagId)
      .map((l) => l.entityId)
  },
}))

// 外部数据变更（如备份恢复）时重载
if (typeof window !== 'undefined') {
  window.addEventListener('live:data-changed', (event) => {
    const table = (event as CustomEvent<{ table?: string }>).detail?.table
    if (table && table !== 'tags' && table !== 'entityTags') return
    useTags.setState({ loaded: false })
    void useTags.getState().load()
  })
}
