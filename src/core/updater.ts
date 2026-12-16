/**
 * 应用更新层：三种运行形态共用一套调用入口。
 *
 * - Tauri 桌面：走签名校验的 updater，能真正下载并静默安装（Windows 装完自动重启）。
 * - 浏览器 / Capacitor 安卓：查询 GitHub Releases 只做版本提示，给出下载页入口（手动更新）。
 *
 * 原生依赖全部动态 import，浏览器主包不会被 Tauri 插件撑大。
 */
import { isTauri } from './platform'

export const RELEASES_URL = 'https://github.com/Alin2077/live/releases'
export const RELEASE_API = 'https://api.github.com/repos/Alin2077/live/releases/latest'

/** 由 vite.config.ts 从 package.json 注入，保证前端展示的版本与打包版本一致 */
declare const __APP_VERSION__: string

export type UpdateMode = 'tauri' | 'external'

export interface UpdateAvailability {
  available: boolean
  version: string
  notes: string
  date?: string
  mode: UpdateMode
  /** 检查失败时给出可读原因，不抛到 UI 之外 */
  error?: string
}

export interface InstallProgress {
  downloaded: number
  total?: number
}

type TauriUpdate = import('@tauri-apps/plugin-updater').Update
let pendingUpdate: TauriUpdate | null = null

/** 当前运行版本：桌面版以 tauri.conf.json 为准，其余用 package.json 注入值 */
export async function currentVersion(): Promise<string> {
  if (isTauri()) {
    try {
      const { getVersion } = await import('@tauri-apps/api/app')
      return await getVersion()
    } catch { /* 回退到注入值 */ }
  }
  return __APP_VERSION__
}

/** 简单语义化版本比较：a > b 返回 1，相等 0，小于 -1 */
function compareVersion(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map((n) => Number(n) || 0)
  const pb = b.replace(/^v/, '').split('.').map((n) => Number(n) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d > 0 ? 1 : -1
  }
  return 0
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

/** 检查更新；无论哪种平台都返回统一结构 */
export async function checkForUpdate(): Promise<UpdateAvailability> {
  const current = await currentVersion()

  if (isTauri()) {
    try {
      const { check } = await import('@tauri-apps/plugin-updater')
      if (pendingUpdate) await pendingUpdate.close().catch(() => {})
      pendingUpdate = await check()
      if (!pendingUpdate) {
        return { available: false, version: current, notes: '', mode: 'tauri' }
      }
      return {
        available: true,
        version: pendingUpdate.version,
        notes: pendingUpdate.body ?? '',
        date: pendingUpdate.date,
        mode: 'tauri',
      }
    } catch (e) {
      return { available: false, version: current, notes: '', mode: 'tauri', error: errorMessage(e) }
    }
  }

  try {
    const res = await fetch(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } })
    // 还没有任何发布时返回 404，视为「无更新」而不是报错
    if (res.status === 404) {
      return { available: false, version: current, notes: '', mode: 'external' }
    }
    if (!res.ok) throw new Error(`GitHub 返回 ${res.status}`)
    const data = await res.json() as {
      tag_name?: string
      name?: string
      body?: string
      published_at?: string
      html_url?: string
    }
    const latest = data.tag_name ?? ''
    return {
      available: latest !== '' && compareVersion(latest, current) > 0,
      version: latest || current,
      notes: data.body ?? data.name ?? '',
      date: data.published_at,
      mode: 'external',
    }
  } catch (e) {
    return { available: false, version: current, notes: '', mode: 'external', error: errorMessage(e) }
  }
}

/** 下载并安装（仅 Tauri 可用）；Windows 安装启动后应用会自行退出 */
export async function installUpdate(onProgress?: (p: InstallProgress) => void): Promise<void> {
  if (!pendingUpdate) throw new Error('没有可安装的更新，请先检查更新')
  let downloaded = 0
  let total: number | undefined
  await pendingUpdate.downloadAndInstall((event) => {
    if (event.event === 'Started') total = event.data.contentLength
    else if (event.event === 'Progress') {
      downloaded += event.data.chunkLength
      onProgress?.({ downloaded, total })
    } else if (event.event === 'Finished') {
      onProgress?.({ downloaded: total ?? downloaded, total })
    }
  })
  pendingUpdate = null
}

/** 打开下载页（浏览器 / 安卓手动更新） */
export function openReleasePage(url = RELEASES_URL): void {
  window.open(url, '_blank', 'noopener,noreferrer')
}
