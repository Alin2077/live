import { create } from 'zustand'
import { db, notifyDataChanged, removeWithTombstone, type ScheduleRow } from '@/data/db'
import { newEntity, uid } from '@/data/repository'
import { notify } from '../notify'
import { logger } from '../logger'
import { systemNotify, syncNativeNotifications } from '@/core/platform'
import type { ScheduleInput } from './types'

export type ScheduleState = {
  schedules: ScheduleRow[]
  loaded: boolean
  load: () => Promise<void>
  add: (input: ScheduleInput) => Promise<ScheduleRow>
  update: (id: string, patch: Partial<ScheduleRow>) => Promise<void>
  toggle: (id: string, enabled: boolean) => Promise<void>
  remove: (id: string) => Promise<void>
  /** 检查所有到点的任务并触发；返回本次触发数量 */
  tick: () => Promise<number>
}

function nextOccurrence(schedule: ScheduleRow, after: number): number | null {
  if (schedule.repeat === 'none') return null
  const base = new Date(schedule.dueAt)
  if (schedule.repeat === 'daily') {
    const next = new Date(after)
    next.setDate(next.getDate() + 1)
    return next.setHours(base.getHours(), base.getMinutes(), 0, 0)
  }
  // weekly
  const next = new Date(after)
  next.setDate(next.getDate() + 7)
  return next.setHours(base.getHours(), base.getMinutes(), 0, 0)
}

export const useScheduleStore = create<ScheduleState>((set, get) => ({
  schedules: [],
  loaded: false,
  load: async () => {
    const schedules = await db.schedules.orderBy('dueAt').toArray()
    set({ schedules, loaded: true })
    // 安卓：把提醒同步成系统级精确定时通知（锁屏/后台也能触发）
    void syncNativeNotifications(schedules)
  },
  add: async (input) => {
    const row: ScheduleRow = {
      ...newEntity(uid()),
      title: input.title,
      message: input.message,
      dueAt: input.dueAt,
      repeat: input.repeat ?? 'none',
      enabled: input.enabled ?? true,
      source: input.source,
    }
    await db.schedules.add(row)
    set({ schedules: [...get().schedules, row].sort((a, b) => a.dueAt - b.dueAt) })
    void syncNativeNotifications(get().schedules)
    logger.info(`创建提醒：${row.title}`, 'scheduler')
    return row
  },
  update: async (id, patch) => {
    await db.schedules.update(id, { ...patch, updatedAt: Date.now() } as never)
    set({
      schedules: get()
        .schedules.map((s) => (s.id === id ? { ...s, ...patch } : s))
        .sort((a, b) => a.dueAt - b.dueAt),
    })
    void syncNativeNotifications(get().schedules)
  },
  toggle: async (id, enabled) => {
    await get().update(id, { enabled })
  },
  remove: async (id) => {
    await removeWithTombstone('schedules', id)
    set({ schedules: get().schedules.filter((s) => s.id !== id) })
    void syncNativeNotifications(get().schedules)
  },
  tick: async () => {
    const now = Date.now()
    const due = await db.schedules.filter((s) => s.enabled && s.dueAt <= now).toArray()
    let fired = 0
    for (const s of due) {
      // 一次性任务：触发后自动禁用；重复任务：推进到下一次
      if (s.repeat === 'none') {
        await db.schedules.update(s.id as never, { enabled: false, lastFiredAt: now } as never)
      } else {
        const next = nextOccurrence(s, now)
        if (next === null) {
          await db.schedules.update(s.id as never, { enabled: false, lastFiredAt: now } as never)
        } else {
          await db.schedules.update(s.id as never, { dueAt: next, lastFiredAt: now } as never)
        }
      }
      fired++
      notify.success(s.title, s.message ?? '提醒时间到了', {
        tag: `schedule-${s.id}`,
        actions: s.source
          ? [{
              label: '查看',
              primary: true,
              onClick: () => window.dispatchEvent(new CustomEvent('live:navigate', {
                detail: `/${s.source!.module}${s.source!.entityId ? `?focus=${s.source!.entityId}` : ''}`,
              })),
            }]
          : undefined,
      })
      // 桌面版额外推一条系统通知，窗口失焦/最小化时也能看到
      void systemNotify(s.title, s.message ?? '提醒时间到了')
      logger.info(`提醒触发：${s.title}`, 'scheduler')
    }
    if (fired > 0) {
      await get().load()
      notifyDataChanged('schedules')
    }
    return fired
  },
}))
