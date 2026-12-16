/** 备份文件格式：带应用标识与版本号，便于未来演进和兼容性校验 */
export interface BackupFile {
  app: 'live-planner'
  version: number
  exportedAt: string
  /** 表名 -> 该表所有行；新增功能表会被自动遍历进来 */
  tables: Record<string, unknown[]>
  /** 系统设置快照，可选恢复 */
  settings?: Record<string, unknown>
  /** 业务偏好与主题，v1 新增的可选字段，旧备份不受影响 */
  preferences?: {
    prefs?: Record<string, unknown>
    theme?: string
  }
}

export type RestoreMode = 'merge' | 'replace'

export interface RestoreOptions {
  mode: RestoreMode
  restoreSettings: boolean
}

export interface RestoreResult {
  /** 各表恢复的行数 */
  counts: Record<string, number>
  settingsRestored: boolean
}
