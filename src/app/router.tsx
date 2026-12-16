import { Suspense } from 'react'
import { createBrowserRouter, createHashRouter } from 'react-router-dom'
import { Shell } from '@/core/shell/Shell'
import { HomePage } from '@/features/home/HomePage'
import { modules } from '@/core/registry'
import { LoadingFallback } from '@/core/shell/LoadingFallback'
import { isNative } from '@/core/platform'

/** 路由完全由模块清单自动生成，新增模块无需修改此处 */
const moduleRoutes = modules.map((mod) => {
  const Page = mod.page
  return {
    path: mod.id,
    element: (
      <Suspense key={mod.id} fallback={<LoadingFallback />}>
        <Page />
      </Suspense>
    ),
  }
})

const routes = [
  {
    path: '/',
    element: <Shell />,
    children: [
      { index: true, element: <HomePage /> },
      ...moduleRoutes,
    ],
  },
]

/**
 * 原生壳（Tauri 自定义协议 / Capacitor https://localhost）下 history 路由
 * 在刷新或深链时拿不到 index.html，因此统一用 hash 路由；
 * 浏览器版保持原来的路径式 URL。
 */
const createRouter = isNative() ? createHashRouter : createBrowserRouter
export const router = createRouter(routes)
