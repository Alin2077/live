import { create } from 'zustand'
import { db, dexieRepository, type TaskRow } from '@/data/db'
import { newEntity, uid } from '@/data/repository'
import { syncTaskEvent } from '@/system/links'

const repo = dexieRepository<TaskRow>(db.tasks)

interface TaskState {
  tasks: TaskRow[]
  loaded: boolean
  load: () => Promise<void>
  add: (title: string) => Promise<void>
  /** 写入关联字段（排入日程、挂到目标） */
  update: (id: string, patch: Partial<Pick<TaskRow, 'eventId' | 'goalId' | 'dueDate'>>) => Promise<void>
  toggle: (id: string) => Promise<void>
  remove: (id: string) => Promise<void>
}

export const useTasks = create<TaskState>((set, get) => ({
  tasks: [],
  loaded: false,
  load: async () => {
    if (get().loaded) return
    const tasks = await repo.list()
    set({ tasks, loaded: true })
  },
  add: async (title) => {
    const clean = title.trim()
    if (!clean) return
    const row: TaskRow = {
      ...newEntity(uid()),
      title: clean,
      done: false,
      priority: 'medium',
    }
    await repo.add(row)
    set({ tasks: [row, ...get().tasks] })
  },
  update: async (id, patch) => {
    await repo.update(id, patch)
    set({ tasks: get().tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) })
  },
  toggle: async (id) => {
    const task = get().tasks.find((t) => t.id === id)
    if (!task) return
    const done = !task.done
    await repo.update(id, { done })
    set({ tasks: get().tasks.map((t) => (t.id === id ? { ...t, done } : t)) })
    await syncTaskEvent({ ...task, done }, done)
  },
  remove: async (id) => {
    await repo.remove(id)
    set({ tasks: get().tasks.filter((t) => t.id !== id) })
  },
}))

// 回收站恢复、数据导入等外部变更会广播事件，这里重新加载内存态。
if (typeof window !== 'undefined') {
  window.addEventListener('live:data-changed', (event) => {
    const table = (event as CustomEvent<{ table?: string }>).detail?.table
    if (table && table !== 'tasks') return
    useTasks.setState({ loaded: false })
    void useTasks.getState().load()
  })
}
