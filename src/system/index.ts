/** 系统级服务统一入口：任意功能模块从 '@/system' 引入即可 */
export { notify, useNotifyStore, NotifyHost } from './notify'
export { confirmDialog, ConfirmHost } from './confirm'
export { logger, useLogStore, LEVEL_LABEL } from './logger'
export { ErrorBoundary, handleException, installErrorCapture } from './error'
export { useSettings, SettingsEntry } from './settings'
export {
  useMotion, defaultMotion, effectiveStyle, effectiveDuration, usePresence, MOTION_STYLES,
} from './motion'
export type { MotionStyle, MotionSettings } from './motion'
export { useSearch } from './search'
export { installScheduler, useScheduleStore, REPEAT_LABEL } from './scheduler'
export type { ScheduleInput, RepeatRule } from './scheduler'
export { useTags, TAG_COLORS } from './tags'
export {
  createBackup, downloadBackup, readBackupFile, restoreBackup, backupSummary, lastBackupAt,
} from './backup'
export { listTrash, restoreEntry, purgeEntry, emptyTrash, describeEntry } from './trash'
export {
  scheduleTask, syncTaskEvent, syncEventTask, noteDeepLink, itemsWithTag,
  reviewNoteTitle, doneTasksOf,
} from './links'
export {
  usePrefs, defaultPrefs, currencySymbol, money, CURRENCY_OPTIONS, CATEGORY_COLORS,
  dataStats, formatBytes,
} from './prefs'
export { useSync, installSyncHost, DEFAULT_SYNC_PORT } from './sync'
export type { SyncState, SyncResult, PairedHost, PairedClient } from './sync'
export type { Settings } from './settings/store'
export type { Prefs, CategoryDef, CategoryType } from './prefs'
export type { BackupFile, RestoreMode } from './backup'
