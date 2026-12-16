import { create } from 'zustand'

/**
 * 全局快捷键注册中心。
 * 任何功能模块只要调用 registerShortcut() 声明自己的快捷键，
 * 就会自动出现在全局监听与设置面板的快捷键列表中，无需改内核代码。
 */
export interface ShortcutDescriptor {
  /** 稳定唯一 id，建议用 `${moduleId}-xxx` */
  id: string
  label: string
  group: string
  /** 默认组合键，如 'mod+k'；mod 在 Windows 为 Ctrl，macOS 为 Cmd */
  defaultCombo: string
  run: () => void
  description?: string
}

const BINDINGS_KEY = 'live-shortcut-bindings'
const registry = new Map<string, ShortcutDescriptor>()

function readBindings(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(BINDINGS_KEY) ?? '{}') as Record<string, string>
  } catch {
    return {}
  }
}

function saveBindings(bindings: Record<string, string>) {
  try {
    localStorage.setItem(BINDINGS_KEY, JSON.stringify(bindings))
  } catch {
    /* 忽略存储失败 */
  }
}

interface ShortcutState {
  /** 用户自定义绑定：shortcutId -> combo */
  bindings: Record<string, string>
  /** 注册表变化时自增，驱动 UI 刷新 */
  version: number
  rebind: (id: string, combo: string) => void
  resetBinding: (id: string) => void
  resetAll: () => void
}

export const useShortcuts = create<ShortcutState>((set, get) => ({
  bindings: readBindings(),
  version: 0,
  rebind: (id, combo) => {
    const bindings = { ...get().bindings, [id]: combo }
    set({ bindings })
    saveBindings(bindings)
  },
  resetBinding: (id) => {
    const bindings = { ...get().bindings }
    delete bindings[id]
    set({ bindings })
    saveBindings(bindings)
  },
  resetAll: () => {
    set({ bindings: {} })
    saveBindings({})
  },
}))

/** 注册快捷键，返回注销函数（组件卸载时调用） */
export function registerShortcut(descriptor: ShortcutDescriptor): () => void {
  registry.set(descriptor.id, descriptor)
  useShortcuts.setState((s) => ({ version: s.version + 1 }))
  return () => {
    if (registry.get(descriptor.id) === descriptor) registry.delete(descriptor.id)
    useShortcuts.setState((s) => ({ version: s.version + 1 }))
  }
}

const MODIFIER_KEYS = ['mod', 'ctrl', 'cmd', 'meta', 'alt', 'shift']

/** 把各种写法归一化成 'mod+alt+shift+key' 顺序 */
export function normalizeCombo(combo: string): string {
  const parts = combo.toLowerCase().split('+').map((p) => p.trim()).filter(Boolean)
  const hasMod = parts.some((p) => MODIFIER_KEYS.slice(0, 4).includes(p))
  const hasAlt = parts.includes('alt')
  const hasShift = parts.includes('shift')
  const key = parts.find((p) => !MODIFIER_KEYS.includes(p))
  if (!key) return ''
  const result: string[] = []
  if (hasMod) result.push('mod')
  if (hasAlt) result.push('alt')
  if (hasShift) result.push('shift')
  result.push(key)
  return result.join('+')
}

/** 当前生效的组合键（用户自定义优先） */
export function effectiveCombo(id: string): string {
  const descriptor = registry.get(id)
  if (!descriptor) return ''
  const custom = useShortcuts.getState().bindings[id]
  return normalizeCombo(custom || descriptor.defaultCombo)
}

export function listShortcuts(): ShortcutDescriptor[] {
  return [...registry.values()].sort(
    (a, b) => a.group.localeCompare(b.group, 'zh-CN') || a.label.localeCompare(b.label, 'zh-CN'),
  )
}

/** 找出绑定到同一组合键的快捷键，用于设置面板提示冲突 */
export function findConflicts(): { combo: string; ids: string[] }[] {
  const byCombo = new Map<string, string[]>()
  for (const descriptor of registry.values()) {
    const combo = effectiveCombo(descriptor.id)
    if (!combo) continue
    byCombo.set(combo, [...(byCombo.get(combo) ?? []), descriptor.id])
  }
  return [...byCombo.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([combo, ids]) => ({ combo, ids }))
}

/** 展示用的友好格式，如 Ctrl + Shift + Z */
export function formatCombo(combo: string): string {
  return normalizeCombo(combo)
    .split('+')
    .filter(Boolean)
    .map((part) => {
      if (part === 'mod') return 'Ctrl / ⌘'
      if (part === 'shift') return 'Shift'
      if (part === 'alt') return 'Alt'
      if (part === 'space') return 'Space'
      return part.length === 1 ? part.toUpperCase() : part
    })
    .join(' + ')
}

/** 把键盘事件转成规范化的组合键字符串；单独的方向键等无修饰键不触发 */
export function comboFromEvent(event: KeyboardEvent): string {
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return ''
  const parts: string[] = []
  if (event.ctrlKey || event.metaKey) parts.push('mod')
  if (event.altKey) parts.push('alt')
  if (event.shiftKey) parts.push('shift')
  let key = event.key.toLowerCase()
  if (key === ' ') key = 'space'
  parts.push(key)
  return normalizeCombo(parts.join('+'))
}

/** 全局键盘分发；返回是否命中了某个快捷键 */
export function dispatchShortcut(event: KeyboardEvent): boolean {
  const combo = comboFromEvent(event)
  if (!combo) return false
  for (const descriptor of registry.values()) {
    if (effectiveCombo(descriptor.id) !== combo) continue
    event.preventDefault()
    descriptor.run()
    return true
  }
  return false
}

let installed = false

/** 安装一次全局监听，在应用入口调用 */
export function installShortcuts(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('keydown', (event) => {
    dispatchShortcut(event)
  })
}
