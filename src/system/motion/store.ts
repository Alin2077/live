import { create } from 'zustand'
import type { MotionSettings, MotionStyle } from './types'

const STORAGE_KEY = 'live-motion'

export const defaultMotion: MotionSettings = {
  style: 'slide',
  duration: 220,
  respectSystem: true,
  animatePanel: true,
  animatePage: true,
  animateSection: true,
}

function read(): MotionSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultMotion
    return { ...defaultMotion, ...(JSON.parse(raw) as Partial<MotionSettings>) }
  } catch {
    return defaultMotion
  }
}

/** 系统偏好减少动态时，实际生效的风格为 none */
export function effectiveStyle(settings: MotionSettings): MotionStyle {
  if (!settings.respectSystem) return settings.style
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'none'
  } catch { /* 忽略 */ }
  return settings.style
}

interface MotionState extends MotionSettings {
  setStyle: (style: MotionStyle) => void
  setDuration: (duration: number) => void
  setRespectSystem: (enabled: boolean) => void
  setAnchor: (key: 'animatePanel' | 'animatePage' | 'animateSection', enabled: boolean) => void
  /** 把当前配置写入根元素，供全局 CSS 读取 */
  apply: () => void
  reset: () => void
}

function persist(settings: MotionSettings) {
  try {
    const { style, duration, respectSystem, animatePanel, animatePage, animateSection } = settings
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ style, duration, respectSystem, animatePanel, animatePage, animateSection }),
    )
  } catch {
    /* 忽略存储失败 */
  }
}

/** 实际生效时长：无动画风格时为 1ms，避免退场等待 */
export function effectiveDuration(settings: MotionSettings): number {
  return effectiveStyle(settings) === 'none' ? 1 : Math.max(60, Math.min(800, settings.duration))
}

export const useMotion = create<MotionState>((set, get) => ({
  ...read(),
  setStyle: (style) => {
    set({ style })
    persist(get())
    get().apply()
  },
  setDuration: (duration) => {
    set({ duration: Math.max(60, Math.min(800, duration)) })
    persist(get())
    get().apply()
  },
  setRespectSystem: (respectSystem) => {
    set({ respectSystem })
    persist(get())
    get().apply()
  },
  setAnchor: (key, enabled) => {
    set({ [key]: enabled } as Pick<MotionState, typeof key>)
    persist(get())
    get().apply()
  },
  apply: () => {
    const settings = get()
    const style = effectiveStyle(settings)
    const root = document.documentElement
    root.dataset.motion = style
    root.style.setProperty('--motion-duration', `${effectiveDuration(settings)}ms`)
    // 各挂载点用 data 属性独立控制，便于局部关闭
    root.dataset.motionPanel = settings.animatePanel ? 'on' : 'off'
    root.dataset.motionPage = settings.animatePage ? 'on' : 'off'
    root.dataset.motionSection = settings.animateSection ? 'on' : 'off'
  },
  reset: () => {
    set(defaultMotion)
    persist(get())
    get().apply()
  },
}))
