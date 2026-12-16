import { create } from 'zustand'
import { db, dexieRepository, type EventRow } from '@/data/db'
import { newEntity, uid } from '@/data/repository'
import { syncEventTask } from '@/system/links'
import type { RepeatRule } from './dateUtils'

const repo = dexieRepository<EventRow>(db.events)

export interface EventInput {
  title: string
  startAt: number
  endAt: number
  allDay: boolean
  location?: string
  note?: string
  repeat?: RepeatRule
}

interface EventState {
  events: EventRow[]
  loaded: boolean
  load: () => Promise<void>
  add: (input: EventInput) => Promise<EventRow>
  update: (id: string, patch: Partial<EventInput & { done: boolean }>) => Promise<void>
  remove: (id: string) => Promise<void>
  toggleDone: (id: string) => Promise<void>
}

export const useEvents = create<EventState>((set, get) => ({
  events: [],
  loaded: false,
  load: async () => {
    if (get().loaded) return
    const events = await repo.list()
    set({ events, loaded: true })
  },
  add: async (input) => {
    const clean = input.title.trim()
    if (!clean) throw new Error('标题不能为空')
    const row: EventRow = {
      ...newEntity(uid()),
      title: clean,
      startAt: input.startAt,
      endAt: input.endAt > input.startAt ? input.endAt : input.startAt + 3600000,
      allDay: input.allDay,
      location: input.location?.trim() || undefined,
      note: input.note?.trim() || undefined,
      repeat: input.repeat ?? 'none',
      done: false,
    }
    await repo.add(row)
    set({ events: [row, ...get().events] })
    return row
  },
  update: async (id, patch) => {
    await repo.update(id, patch)
    set({ events: get().events.map((e) => (e.id === id ? { ...e, ...patch } : e)) })
  },
  remove: async (id) => {
    await repo.remove(id)
    set({ events: get().events.filter((e) => e.id !== id) })
  },
  toggleDone: async (id) => {
    const event = get().events.find((e) => e.id === id)
    if (!event) return
    const done = !event.done
    await repo.update(id, { done })
    set({ events: get().events.map((e) => (e.id === id ? { ...e, done } : e)) })
    await syncEventTask({ ...event, done }, done)
  },
}))

// 回收站恢复、数据导入等外部变更会广播事件，这里重新加载内存态。
if (typeof window !== 'undefined') {
  window.addEventListener('live:data-changed', (event) => {
    const table = (event as CustomEvent<{ table?: string }>).detail?.table
    if (table && table !== 'events') return
    useEvents.setState({ loaded: false })
    void useEvents.getState().load()
  })
}
