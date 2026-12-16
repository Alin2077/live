import { lazy, type ComponentType } from 'react'

/**
 * 把「具名导出」的组件改为按需加载。
 *
 * 模块清单里直接写 `page: TaskPage` 会让页面在启动时就进入主包；
 * 改成 `page: lazyNamed(() => import('./TaskPage'), 'TaskPage')` 后，
 * 页面只在第一次访问时才下载。首页卡片同理。
 *
 * 修饰过的组件必须渲染在 <Suspense> 内，路由与首页已统一包裹。
 */
export function lazyNamed<T extends ComponentType<any>>(
  load: () => Promise<Record<string, unknown>>,
  name: string,
): T {
  return lazy(async () => {
    const mod = await load()
    const component = mod[name]
    if (!component) throw new Error(`按需加载失败：模块没有导出 ${name}`)
    return { default: component as T }
  }) as unknown as T
}

/** 兼容默认导出的写法 */
export function lazyDefault<T extends ComponentType<any>>(
  load: () => Promise<{ default: T }>,
): T {
  return lazy(load) as unknown as T
}
