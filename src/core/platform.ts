/**
 * 平台适配层：浏览器版 / Tauri 桌面版 / Capacitor 安卓版共用同一套业务代码。
 *
 * 原生依赖一律动态 import，浏览器既不会执行也不会把它们打进主包
 * （Vite 会拆成独立 chunk）。原生端只补浏览器做不到的几件事：
 * 系统文件对话框或分享、用户显式选中路径的读写、系统级通知、返回键、状态栏。
 */
import { Capacitor } from '@capacitor/core'

/** 是否运行在 Tauri WebView 中（dev 与打包后均成立） */
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

/** 是否运行在 Capacitor 原生 WebView（Android / iOS）中 */
export function isCapacitor(): boolean {
  return Capacitor.isNativePlatform()
}

/** 任意原生壳（桌面或移动） */
export function isNative(): boolean {
  return isTauri() || isCapacitor()
}

/**
 * 是否手持设备。原生安卓一定是；浏览器版只能看 UA。
 * 用来决定「只有手机才该有的功能」（比如扫码接收——电脑端没有摄像头或根本不需要）。
 */
export function isHandheld(): boolean {
  if (isCapacitor()) return true
  if (isTauri()) return false
  if (typeof navigator === 'undefined') return false
  return /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent)
}

export interface FileFilter {
  name: string
  extensions: string[]
}

/**
 * 保存文本文件。
 * 浏览器走 <a download>；桌面版走系统保存对话框 + Rust command；
 * 安卓版写入应用缓存后调起系统分享面板（可「保存到文件」）。
 * 返回是否真正保存成功（用户取消时返回 false）。
 */
export async function saveTextFile(
  filename: string,
  text: string,
  mime = 'application/json',
  filters: FileFilter[] = [{ name: 'JSON 文件', extensions: ['json'] }],
): Promise<boolean> {
  if (isCapacitor()) {
    try {
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
      const { Share } = await import('@capacitor/share')
      const written = await Filesystem.writeFile({
        path: filename,
        data: text,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      })
      await Share.share({
        title: '导出数据',
        text: filename,
        url: written.uri,
        dialogTitle: '保存或分享文件',
      })
      return true
    } catch {
      // 用户取消分享或分享不可用时视为取消，不弹错误
      return false
    }
  }

  if (!isTauri()) {
    const blob = new Blob([text], { type: `${mime};charset=utf-8` })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
    return true
  }

  const { save } = await import('@tauri-apps/plugin-dialog')
  const { invoke } = await import('@tauri-apps/api/core')
  const path = await save({ defaultPath: filename, filters })
  if (!path) return false
  await invoke('save_text_file', { path, content: text })
  return true
}

/** 选择并读取一个文本文件；桌面版走系统对话框，其余返回 null 由调用方回退到 <input type=file> */
export async function pickTextFile(
  filters: FileFilter[] = [{ name: '文本文件', extensions: ['json', 'txt', 'log'] }],
): Promise<string | null> {
  if (!isTauri()) return null
  const { open } = await import('@tauri-apps/plugin-dialog')
  const { invoke } = await import('@tauri-apps/api/core')
  const path = await open({ multiple: false, directory: false, filters })
  if (typeof path !== 'string') return null
  return await invoke<string>('read_text_file', { path })
}

/** 系统级通知：窗口未聚焦、最小化时也能看到；浏览器版静默跳过 */
export async function systemNotify(title: string, body: string): Promise<void> {
  // 安卓版的提醒已由 syncNativeNotifications 注册为精确定时通知，这里再推会重复
  if (!isTauri()) return
  try {
    const {
      isPermissionGranted, requestPermission, sendNotification,
    } = await import('@tauri-apps/plugin-notification')
    let granted = await isPermissionGranted()
    if (!granted) granted = (await requestPermission()) === 'granted'
    if (!granted) return
    sendNotification({ title, body })
  } catch {
    // 系统通知不可用（如无通知服务）时不影响应用内提醒
  }
}

/** 需要同步到系统级定时通知的提醒形状（与 ScheduleRow 兼容，避免平台层依赖数据层） */
export interface NativeSchedule {
  id: string
  title: string
  message?: string
  dueAt: number
  repeat: 'none' | 'daily' | 'weekly'
  enabled: boolean
}

/** 字符串 id 稳定映射成 32 位正整数，作为本地通知 id */
function notificationId(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return (Math.abs(h) % 2_147_483_646) + 1
}

/**
 * 把应用内提醒同步成系统级精确定时通知。
 * 只在 Capacitor 下生效：锁屏、后台、进程被回收后仍能由系统 AlarmManager 触发。
 * 每次全量取消再重建，保证与 IndexedDB 里的提醒状态一致。
 */
export async function syncNativeNotifications(schedules: NativeSchedule[]): Promise<void> {
  if (!isCapacitor()) return
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    const current = await LocalNotifications.checkPermissions()
    if (current.display !== 'granted') {
      const requested = await LocalNotifications.requestPermissions()
      if (requested.display !== 'granted') return
    }
    const pending = await LocalNotifications.getPending()
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      })
    }
    const now = Date.now()
    const horizon = 366 * 24 * 60 * 60 * 1000
    const valid = schedules.filter((s) => s.enabled && s.dueAt > now && s.dueAt - now < horizon)
    if (valid.length === 0) return
    await LocalNotifications.schedule({
      notifications: valid.map((s) => ({
        id: notificationId(s.id),
        title: s.title,
        body: s.message ?? '提醒时间到了',
        smallIcon: 'ic_stat_live',
        schedule: s.repeat === 'none'
          ? { at: new Date(s.dueAt), allowWhileIdle: true }
          : {
              at: new Date(s.dueAt),
              repeats: true,
              every: s.repeat === 'daily' ? 'day' as const : 'week' as const,
              allowWhileIdle: true,
            },
        extra: { scheduleId: s.id },
      })),
    })
  } catch {
    // 权限被拒绝或插件不可用时，仍保留应用内 30 秒轮询提醒
  }
}

/** 跟随明暗主题刷新状态栏颜色与图标明暗 */
export function syncStatusBar(isDark: boolean): void {
  if (!isCapacitor()) return
  void (async () => {
    try {
      const { StatusBar, Style } = await import('@capacitor/status-bar')
      await StatusBar.setStyle({ style: isDark ? Style.Light : Style.Dark })
      await StatusBar.setBackgroundColor({ color: isDark ? '#1c1b1a' : '#faf9f7' })
    } catch { /* 状态栏不可用时忽略 */ }
  })()
}

/**
 * 原生端一次性初始化：通知权限、返回键、状态栏。
 * 返回清理函数（供 HMR / 卸载使用）。
 */
export async function setupNativePlatform(): Promise<() => void> {
  if (!isCapacitor()) return () => {}
  const cleanups: Array<() => void> = []
  try {
    const [{ App }, { LocalNotifications }] = await Promise.all([
      import('@capacitor/app'),
      import('@capacitor/local-notifications'),
    ])
    const perm = await LocalNotifications.checkPermissions()
    if (perm.display !== 'granted') await LocalNotifications.requestPermissions()

    // 返回键：能回退就回退，回到首页则切到后台而不是直接杀掉应用
    const handle = await App.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) window.history.back()
      else void App.minimizeApp()
    })
    cleanups.push(() => void handle.remove())
    syncStatusBar(document.documentElement.dataset.theme === 'dark')
  } catch { /* 原生插件不可用时忽略 */ }
  return () => cleanups.forEach((fn) => fn())
}
