import type { ComponentType, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/** 模块分组，决定侧边栏里的归类 */
export type ModuleGroup = 'plan' | 'record' | 'insight' | 'system'

/**
 * 首页卡片：每个模块可贡献零到多个卡片到首页仪表盘。
 * 首页本身不含任何业务代码，只按 order 渲染已注册卡片。
 */
export interface WidgetDescriptor {
  /** 模块内唯一，建议用 `${moduleId}-xxx` */
  id: string
  title: string
  icon?: LucideIcon
  order: number
  /** 桌面端占几列（1 或 2），移动端自动单列 */
  span?: 1 | 2
  component: ComponentType
}

/** 命令面板条目（Ctrl/Cmd + K 全局唤起） */
export interface CommandDescriptor {
  id: string
  label: string
  group: string
  keywords?: string
  icon?: LucideIcon
  run: () => void
}

/**
 * 模块清单：一个功能接入系统的唯一契约。
 * 只要实现这个对象并放进 features/<id>/manifest.ts，
 * 内核会自动完成：路由注册、侧边栏装配、首页卡片、命令面板。
 *
 * page 与 widgets[].component 应写成按需加载，避免页面在启动时进入主包：
 *   page: lazyNamed(() => import('./XxxPage'), 'XxxPage')
 * 详见 core/lazy.ts。
 */
export interface ModuleManifest {
  /** 稳定唯一 id，同时作为路由路径 /<id> */
  id: string
  name: string
  description: string
  icon: LucideIcon
  group: ModuleGroup
  /** 在分组内的排序，越小越靠前 */
  order: number
  /** 该功能的主页面组件 */
  page: ComponentType
  /** 贡献到首页的卡片 */
  widgets?: WidgetDescriptor[]
  /** 贡献到全局命令面板的命令（可读取导航上下文） */
  commands?: (ctx: CommandContext) => CommandDescriptor[]
  /** 贡献到全局搜索的内容检索源 */
  search?: (ctx: SearchContext) => SearchProvider[]
}

/** 传给模块命令工厂的上下文，避免模块直接依赖路由实现 */
export interface CommandContext {
  navigate: (path: string) => void
}

/**
 * 全局搜索命中项：各功能模块贡献的内容检索结果。
 * 与 CommandDescriptor（动作）不同，SearchHit 代表一条"内容"。
 */
export interface SearchHit {
  /** 全局唯一，建议 `${moduleId}:${entityId}` */
  id: string
  title: string
  /** 摘要/副标题，可带上所属分类 */
  subtitle?: string
  icon?: LucideIcon
  /** 命中来源分组名，如「任务」 */
  group: string
  /** 匹配的关键词，便于搜索命中 */
  keywords?: string
  /** 点击后执行，通常是跳转到对应内容 */
  run: (ctx: SearchContext) => void
}

/** 传给搜索源的上下文 */
export interface SearchContext {
  navigate: (path: string) => void
}

/**
 * 搜索源：模块声明后，全局搜索会自动检索它的内容。
 * search 可以是同步或异步（返回 Promise）。
 */
export interface SearchProvider {
  id: string
  search: (query: string) => SearchHit[] | Promise<SearchHit[]>
}

/** 应用外壳提供给内容区的插槽 */
export interface ShellSlots {
  topbarExtra?: ReactNode
}
