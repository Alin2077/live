import { create } from 'zustand'
import { uid } from '@/data/repository'
import { logger } from '../logger'
import type { ConfirmOptions, ConfirmRecord } from './types'

interface ConfirmState {
  current: ConfirmRecord | null
  ask: (options: ConfirmOptions) => Promise<boolean>
  settle: (id: string, value: boolean) => void
}

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  current: null,
  ask: (options) =>
    new Promise<boolean>((resolve) => {
      const record: ConfirmRecord = { ...options, id: uid(), resolve }
      set({ current: record })
      logger.debug(`确认框：${options.title}`, options.scope ?? 'confirm')
    }),
  settle: (id, value) => {
    const current = get().current
    if (!current || current.id !== id) return
    current.resolve(value)
    logger.info(`确认框结果：${current.title} → ${value ? '确认' : '取消'}`, 'confirm')
    set({ current: null })
  },
}))

/** 命令式确认 API：await confirm({...}) 得到 boolean */
export const confirmDialog = (options: ConfirmOptions): Promise<boolean> =>
  useConfirmStore.getState().ask(options)
