/**
 * 启动后的自动更新检查。
 * 策略由「偏好 → 自动更新」控制：off / notify（默认）/ auto。
 * 只做一次，避免 StrictMode 下重复弹提示。
 */
import { notify, useNotifyStore } from '@/system/notify'
import { logger } from '@/system/logger'
import { usePrefs } from '@/system/prefs/store'
import { checkForUpdate, installUpdate, openReleasePage } from './updater'

let started = false

function progressId(): string {
  return notify.progress('正在下载更新', 0, { tag: 'app-update' })
}

async function doInstall(): Promise<void> {
  const id = progressId()
  try {
    await installUpdate(({ downloaded, total }) => {
      const percent = total ? Math.min(100, Math.round((downloaded / total) * 100)) : 0
      useNotifyStore.getState().setProgress(id, percent)
    })
    notify.show({
      type: 'success',
      title: '更新已安装',
      message: 'Windows 安装程序启动后应用会自动重启。',
      tag: 'app-update',
      duration: 0,
    })
  } catch (e) {
    notify.error('更新失败', e instanceof Error ? e.message : String(e), { tag: 'app-update' })
  }
}

export async function runAutoUpdateCheck(): Promise<void> {
  if (started) return
  started = true
  if (usePrefs.getState().autoUpdate === 'off') return

  try {
    const info = await checkForUpdate()
    if (info.error) {
      logger.warn(`更新检查失败：${info.error}`, 'updater')
      return
    }
    if (!info.available) return

    // 浏览器 / 安卓：没有应用内安装能力，只提示并给出下载页
    if (info.mode === 'external') {
      const id = notify.show({
        type: 'success',
        title: `发现新版本 ${info.version}`,
        message: '当前平台需要手动下载安装，点击前往发布页。',
        tag: 'app-update',
        duration: 0,
        actions: [
          { label: '前往下载', primary: true, onClick: () => openReleasePage() },
          { label: '稍后', onClick: () => notify.dismiss(id) },
        ],
      })
      return
    }

    if (usePrefs.getState().autoUpdate === 'auto') {
      await doInstall()
      return
    }

    const id = notify.show({
      type: 'success',
      title: `发现新版本 ${info.version}`,
      message: info.notes ? info.notes.slice(0, 120) : '已发布新版本，可一键下载安装。',
      tag: 'app-update',
      duration: 0,
      actions: [
        { label: '立即更新', primary: true, onClick: () => void doInstall() },
        { label: '稍后', onClick: () => notify.dismiss(id) },
      ],
    })
  } catch (e) {
    logger.warn(`自动更新检查异常：${e instanceof Error ? e.message : String(e)}`, 'updater')
  }
}
