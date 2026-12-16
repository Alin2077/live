import type { CapacitorConfig } from '@capacitor/cli'

/**
 * Capacitor 配置：webDir 直接指向 Vite 构建产物，与 Tauri 共用同一份 dist。
 * appId 与桌面版 identifier 保持一致（com.live.planner），方便日后统一签名与数据迁移。
 */
const config: CapacitorConfig = {
  appId: 'com.live.planner',
  appName: 'Live',
  webDir: 'dist',
  loggingBehavior: 'none',
  android: {
    // 让状态栏与内容同色，避免顶部出现一条割裂的黑边
    backgroundColor: '#FAF9F7',
    // 允许 http://127.0.0.1 开发服务器（capacitor.config 中 liveReload 时才用）
    // 局域网同步要直连 http://<桌面端 IP>:51880，关闭混合内容拦截
    allowMixedContent: true,
  },
  plugins: {
    LocalNotifications: {
      // 通知栏小图标使用 android 工程里生成的白色单色图标
      smallIcon: 'ic_stat_live',
    },
    Keyboard: {
      resize: 'body',
    },
  },
}

export default config
