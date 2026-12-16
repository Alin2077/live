export type RepeatRule = 'none' | 'daily' | 'weekly'

export interface ScheduleInput {
  title: string
  message?: string
  /** 触发时间戳（ms） */
  dueAt: number
  repeat?: RepeatRule
  enabled?: boolean
  source?: { module: string; entityId?: string }
}

export const REPEAT_LABEL: Record<RepeatRule, string> = {
  none: '仅一次',
  daily: '每天',
  weekly: '每周',
}
