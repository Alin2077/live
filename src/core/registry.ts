import type {
  ModuleManifest, CommandDescriptor, WidgetDescriptor, SearchProvider, SearchContext,
} from './types'

/**
 * 模块注册表（单一事实来源）。
 * 通过 Vite 的 import.meta.glob 自动扫描 features 目录下各模块的 manifest.ts，
 * 新增功能只需建目录 + 清单文件，无需改动任何内核代码。
 */
const moduleFiles = import.meta.glob<{ default: ModuleManifest }>(
  '../features/*/manifest.ts',
  { eager: true },
)

export const modules: ModuleManifest[] = Object.values(moduleFiles)
  .map((mod) => mod.default)
  .filter((mod): mod is ModuleManifest => Boolean(mod?.id))
  .sort((a, b) => a.order - b.order)

/** 按侧边栏分组归类 */
export const modulesByGroup = (): Record<string, ModuleManifest[]> => {
  const result: Record<string, ModuleManifest[]> = {}
  for (const mod of modules) {
    ;(result[mod.group] ??= []).push(mod)
  }
  return result
}

/** 汇总所有模块贡献的首页卡片，按 order 排序 */
export const allWidgets = (): WidgetDescriptor[] =>
  modules
    .flatMap((mod) => mod.widgets ?? [])
    .sort((a, b) => a.order - b.order)

/** 汇总所有模块贡献的搜索源（注入搜索上下文） */
export const allSearchProviders = (ctx: SearchContext): SearchProvider[] =>
  modules.flatMap((mod) => mod.search?.(ctx) ?? [])

/** 汇总所有模块贡献的命令（注入导航上下文） */
export const allCommands = (ctx: {
  navigate: (path: string) => void
}): CommandDescriptor[] =>
  modules.flatMap((mod) => mod.commands?.(ctx) ?? [])
