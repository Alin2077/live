import { create } from 'zustand'

export type ThemeMode = 'light' | 'dark' | 'system'

interface ThemeState {
  mode: ThemeMode
  setMode: (mode: ThemeMode) => void
  apply: () => void
}

const STORAGE_KEY = 'live-theme'

const stored = (() => {
  try {
    return (localStorage.getItem(STORAGE_KEY) as ThemeMode) || 'system'
  } catch {
    return 'system' as ThemeMode
  }
})()

function resolve(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return mode
}

export const useTheme = create<ThemeState>((set, get) => ({
  mode: stored,
  setMode: (mode) => {
    try {
      localStorage.setItem(STORAGE_KEY, mode)
    } catch {
      /* 隐私模式下忽略 */
    }
    set({ mode })
    get().apply()
  },
  apply: () => {
    const resolved = resolve(get().mode)
    document.documentElement.dataset.theme = resolved
  },
}))

// 跟随系统主题变化
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (useTheme.getState().mode === 'system') useTheme.getState().apply()
})
