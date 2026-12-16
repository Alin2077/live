import { create } from 'zustand'
import { uid } from '@/data/repository'
import { logger } from '../logger'
import { useSettings } from '../settings/store'
import type { NotifyOptions, NotifyRecord, NotifyType, NotifyVariant } from './types'

interface NotifyState {
  items: NotifyRecord[]
  push: (options: NotifyOptions) => string
  dismiss: (id: string) => void
  clear: () => void
  pause: (id: string) => void
  resume: (id: string) => void
  setProgress: (id: string, progress: number) => void
}

/** 根据是否有正文/详情/进度，自动推断内容风格 */
function inferVariant(o: NotifyOptions): NotifyVariant {
  if (o.variant) return o.variant
  if (o.progress !== undefined) return 'progress'
  if (o.detail) return 'detailed'
  if (!o.message) return 'compact'
  return 'standard'
}

export const useNotifyStore = create<NotifyState>((set) => ({
  items: [],

  push: (options) => {
    const settings = useSettings.getState()
    const type: NotifyType = options.type ?? 'success'
    if (!settings.notifyEnabled[type]) {
      logger.debug(`通知被配置过滤：${type} / ${options.title}`, 'notify')
      return ''
    }

    const duration = options.duration ?? settings.notifyDuration
    const finalDuration = settings.notifyAutoDismiss ? duration : 0
    const variant = inferVariant(options)
    const id = uid()

    const record: NotifyRecord = {
      ...options,
      id,
      type,
      variant,
      createdAt: Date.now(),
      remaining: finalDuration,
      paused: false,
    }

    set((state) => {
      let items = [record, ...state.items]
      // 相同 tag 去重：保留最新一条
      if (options.tag) {
        const seen = new Set<string>()
        items = items.filter((item) => {
          if (!item.tag) return true
          if (seen.has(item.tag)) return false
          seen.add(item.tag)
          return true
        })
      }
      return { items: items.slice(0, settings.notifyMax) }
    })

    logger.info(`通知：${options.title}`, 'notify', options.detail)
    return id
  },

  dismiss: (id) => set((state) => ({ items: state.items.filter((i) => i.id !== id) })),
  clear: () => set({ items: [] }),
  pause: (id) =>
    set((state) => ({
      items: state.items.map((i) => (i.id === id ? { ...i, paused: true } : i)),
    })),
  resume: (id) =>
    set((state) => ({
      items: state.items.map((i) => (i.id === id ? { ...i, paused: false } : i)),
    })),
  setProgress: (id, progress) =>
    set((state) => ({
      items: state.items.map((i) => (i.id === id ? { ...i, progress, remaining: 0 } : i)),
    })),
}))

/** 命令式通知 API */
export const notify = {
  show: (options: NotifyOptions) => useNotifyStore.getState().push(options),
  success: (title: string, message?: string, options?: Partial<NotifyOptions>) =>
    useNotifyStore.getState().push({ ...options, type: 'success', title, message }),
  error: (title: string, message?: string, options?: Partial<NotifyOptions>) =>
    useNotifyStore.getState().push({
      type: 'error',
      copyable: true,
      ...options,
      title,
      message,
    }),
  warning: (title: string, message?: string, options?: Partial<NotifyOptions>) =>
    useNotifyStore.getState().push({ ...options, type: 'warning', title, message }),
  progress: (title: string, progress = 0, options?: Partial<NotifyOptions>) =>
    useNotifyStore.getState().push({
      ...options,
      type: 'success',
      variant: 'progress',
      title,
      progress,
      duration: 0,
      tag: options?.tag ?? 'progress',
    }),
  dismiss: (id: string) => useNotifyStore.getState().dismiss(id),
  clear: () => useNotifyStore.getState().clear(),
}
