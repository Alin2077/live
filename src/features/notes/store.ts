import { create } from 'zustand'
import { db, dexieRepository, type NoteRow } from '@/data/db'
import { newEntity, uid } from '@/data/repository'
import { dateKey } from '@/features/calendar/dateUtils'

const repo = dexieRepository<NoteRow>(db.notes)

export interface NoteInput {
  title: string
  content: string
  date: string
  mood?: string
  pinned?: boolean
}

interface NoteState {
  notes: NoteRow[]
  loaded: boolean
  load: () => Promise<void>
  add: (input: NoteInput) => Promise<NoteRow>
  update: (id: string, patch: Partial<NoteInput>) => Promise<void>
  remove: (id: string) => Promise<void>
  /** 切换置顶状态 */
  togglePin: (id: string) => Promise<void>
}

/** 列表排序：置顶优先，其次按日期倒序，同日按创建时间倒序 */
export function sortNotes(notes: NoteRow[]): NoteRow[] {
  return [...notes].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    return b.createdAt - a.createdAt
  })
}

export const useNotes = create<NoteState>((set, get) => ({
  notes: [],
  loaded: false,
  load: async () => {
    if (get().loaded) return
    const notes = await repo.list()
    set({ notes, loaded: true })
  },
  add: async (input) => {
    const row: NoteRow = {
      ...newEntity(uid()),
      title: input.title.trim(),
      content: input.content,
      date: input.date || dateKey(new Date()),
      mood: input.mood,
      pinned: input.pinned ?? false,
    }
    await repo.add(row)
    set({ notes: [row, ...get().notes] })
    return row
  },
  update: async (id, patch) => {
    await repo.update(id, patch)
    set({ notes: get().notes.map((n) => (n.id === id ? { ...n, ...patch } : n)) })
  },
  remove: async (id) => {
    await repo.remove(id)
    set({ notes: get().notes.filter((n) => n.id !== id) })
  },
  togglePin: async (id) => {
    const target = get().notes.find((n) => n.id === id)
    if (!target) return
    const pinned = !target.pinned
    await repo.update(id, { pinned })
    set({ notes: get().notes.map((n) => (n.id === id ? { ...n, pinned } : n)) })
  },
}))

// 外部数据变更（回收站恢复、备份导入）时重载
if (typeof window !== 'undefined') {
  window.addEventListener('live:data-changed', (event) => {
    const table = (event as CustomEvent<{ table?: string }>).detail?.table
    if (table && table !== 'notes') return
    useNotes.setState({ loaded: false })
    void useNotes.getState().load()
  })
}
