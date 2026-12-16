import { db, notifyDataChanged } from '@/data/db'
import { useSettings } from '../settings/store'
import { usePrefs } from '../prefs/store'
import { useTheme, type ThemeMode } from '@/core/theme'
import { saveTextFile, pickTextFile } from '@/core/platform'
import type { BackupFile, RestoreOptions, RestoreResult } from './types'

export type { BackupFile, RestoreMode, RestoreOptions, RestoreResult } from './types'

const BACKUP_APP = 'live-planner' as const
export const BACKUP_VERSION = 1
const SETTINGS_KEY = 'live-settings'
const PREFS_KEY = 'live-prefs'
const THEME_KEY = 'live-theme'
const LAST_BACKUP_KEY = 'live-last-backup'

/** 最近一次导出备份的时间戳；从未导出过返回 null */
export function lastBackupAt(): number | null {
  try {
    const raw = localStorage.getItem(LAST_BACKUP_KEY)
    if (!raw) return null
    const n = Number(raw)
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}

function readJson(key: string): Record<string, unknown> | undefined {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return undefined
    return JSON.parse(raw) as Record<string, unknown>
  } catch {
    return undefined
  }
}

/** 导出全量快照：遍历数据库所有表，无需为每个功能单独写导出逻辑 */
export async function createBackup(includeSettings = true): Promise<BackupFile> {
  const tables: Record<string, unknown[]> = {}
  for (const table of db.tables) {
    // 墓碑是设备本地状态，带到别的设备会误删数据
    if (table.name === 'syncTombstones') continue
    tables[table.name] = await table.toArray()
  }

  let settings: Record<string, unknown> | undefined
  let preferences: BackupFile['preferences']
  if (includeSettings) {
    settings = readJson(SETTINGS_KEY)
    preferences = {
      prefs: readJson(PREFS_KEY),
      theme: (() => {
        try { return localStorage.getItem(THEME_KEY) ?? undefined } catch { return undefined }
      })(),
    }
  }

  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    tables,
    settings,
    preferences,
  }
}

/**
 * 导出备份文件。浏览器走下载，桌面版走系统保存对话框；
 * 返回是否真正保存（用户在对话框中取消时为 false）。
 */
export async function downloadBackup(backup: BackupFile): Promise<boolean> {
  const text = JSON.stringify(backup, null, 2)
  const saved = await saveTextFile(
    `live-backup-${backup.exportedAt.slice(0, 10)}.json`,
    text,
    'application/json',
    [{ name: 'Live 备份文件', extensions: ['json'] }],
  )
  if (!saved) return false
  try {
    localStorage.setItem(LAST_BACKUP_KEY, String(Date.now()))
  } catch {
    /* 隐私模式下忽略 */
  }
  return true
}

/** 桌面版：通过系统打开对话框选择备份文件；取消返回 null */
export async function pickBackupFile(): Promise<BackupFile | null> {
  const text = await pickTextFile([{ name: 'Live 备份文件', extensions: ['json'] }])
  return text === null ? null : parseBackupText(text)
}

/** 读取并校验备份文件；格式不合法时抛出可读错误 */
export async function readBackupFile(file: File): Promise<BackupFile> {
  return parseBackupText(await file.text())
}

/** 校验备份文本；浏览器与桌面版共用的解析入口 */
export function parseBackupText(text: string): BackupFile {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('文件不是有效的 JSON，请选择正确的备份文件。')
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('备份文件内容为空或格式不正确。')
  }
  const backup = parsed as Partial<BackupFile>
  if (backup.app !== BACKUP_APP) {
    throw new Error('这不是 Live 应用的备份文件。')
  }
  if (typeof backup.version !== 'number' || backup.version > BACKUP_VERSION) {
    throw new Error(`备份版本不兼容（文件版本 ${backup.version}，当前支持 ${BACKUP_VERSION}）。`)
  }
  if (!backup.tables || typeof backup.tables !== 'object') {
    throw new Error('备份文件缺少数据表内容。')
  }
  for (const [name, rows] of Object.entries(backup.tables)) {
    if (!Array.isArray(rows)) {
      throw new Error(`备份中「${name}」表的数据格式不正确。`)
    }
  }
  return backup as BackupFile
}

/**
 * 恢复备份。
 * - merge：按主键写入，同 id 用备份覆盖，其他数据保留
 * - replace：先清空各表再写入，等于完全还原到备份时的状态
 */
export async function restoreBackup(
  backup: BackupFile,
  options: RestoreOptions,
): Promise<RestoreResult> {
  const counts: Record<string, number> = {}

  await db.transaction('rw', db.tables, async () => {
    for (const [name, rows] of Object.entries(backup.tables)) {
      // 旧版本备份里可能有当前不存在的表，跳过而不是报错
      if (!db.tables.some((t) => t.name === name)) continue
      // 墓碑不跨设备导入，否则会把本机数据删掉
      if (name === 'syncTombstones') continue
      const table = db.table(name)
      if (options.mode === 'replace') await table.clear()
      if (rows.length) await table.bulkPut(rows as never)
      counts[name] = rows.length
    }
  })

  // 导入是显式的用户动作：旧墓碑不再适用，并让局域网同步下次做一次全量交换
  await db.syncTombstones.clear()
  window.dispatchEvent(new CustomEvent('live:sync-full'))

  let settingsRestored = false
  if (options.restoreSettings && backup.settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(backup.settings))
      useSettings.getState().reloadFromStorage()
      settingsRestored = true
    } catch {
      /* 设置恢复失败不影响业务数据 */
    }
  }
  // 业务偏好与主题一并还原（v1 备份可能没有 preferences 字段）
  if (options.restoreSettings && backup.preferences) {
    try {
      if (backup.preferences.prefs) {
        localStorage.setItem(PREFS_KEY, JSON.stringify(backup.preferences.prefs))
        usePrefs.getState().reloadFromStorage()
      }
      if (backup.preferences.theme) {
        useTheme.getState().setMode(backup.preferences.theme as ThemeMode)
      }
    } catch {
      /* 偏好恢复失败不影响业务数据 */
    }
  }

  // 通知所有功能模块重新加载内存态
  notifyDataChanged()
  return { counts, settingsRestored }
}

/** 备份摘要，供导入前预览 */
export function backupSummary(backup: BackupFile): { rows: number; tables: number; date: string } {
  return {
    rows: Object.values(backup.tables).reduce((sum, rows) => sum + rows.length, 0),
    tables: Object.keys(backup.tables).length,
    date: new Date(backup.exportedAt).toLocaleString('zh-CN'),
  }
}
