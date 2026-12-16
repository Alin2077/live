import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import { router } from './app/router'
import { useTheme } from './core/theme'
import { installShortcuts } from './core/shortcuts'
import { isCapacitor, setupNativePlatform } from './core/platform'
import { runAutoUpdateCheck } from './core/autoUpdate'
import {
  ErrorBoundary, installErrorCapture, installScheduler, logger, useMotion,
} from './system'
import { installSyncHost } from './system/sync'
import './styles.css'

// 原生壳启用移动端布局（底部导航 + 安全区），浏览器/桌面版完全不受影响
if (isCapacitor()) document.documentElement.classList.add('platform-native')
useTheme.getState().apply()
useMotion.getState().apply()
installShortcuts()
installErrorCapture()
installScheduler()
// 桌面端常驻监听局域网同步请求；手机 / 网页端不会执行
void installSyncHost()
void setupNativePlatform()
logger.info('应用已启动', 'app')

// 启动稍后再检查更新，不阻塞首屏；策略由「偏好 → 自动更新」控制
setTimeout(() => void runAutoUpdateCheck(), 8000)

// 用户在系统层面切换「减少动态效果」时，若配置了跟随则即时生效
try {
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
    useMotion.getState().apply()
  })
} catch { /* 忽略不支持的环境 */ }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary title="应用遇到了问题">
      <RouterProvider router={router} />
    </ErrorBoundary>
  </StrictMode>,
)
