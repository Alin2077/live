/** 局域网同步：桌面端当主机，手机端当客户端，同一 WiFi 下直接交换增量变更 */
import { db } from '@/data/db'
import { useSync } from './store'
import { installSyncHost, handleSyncRequest } from './host'
import { pingHost, pairHost, syncWithHost } from './client'
import { collectChanges, applyChanges, refreshAfterSync } from './engine'

export { useSync } from './store'
export type { SyncState } from './store'
export { installSyncHost, handleSyncRequest } from './host'
export { pingHost, pairHost, syncWithHost } from './client'
export { collectChanges, applyChanges, refreshAfterSync } from './engine'
export type { ChangeSet } from './engine'
export {
  SYNC_PROTOCOL, DEFAULT_SYNC_PORT, WATERMARK_GUARD_MS,
} from './types'
export type {
  DeviceInfo, Tombstone, SyncPayload, SyncReply, SyncResult, ApplyStats,
  PairedClient, PairedHost, SyncHttpRequest,
} from './types'

// 开发模式下把同步模块挂到 window，供自测脚本驱动两端做端到端验证；
// 生产构建会被条件编译摇掉。二维码模块按需加载，自测脚本要等 qr 字段出现。
if (import.meta.env.DEV && typeof window !== 'undefined') {
  const api = {
    db,
    useSync,
    installSyncHost,
    handleSyncRequest,
    pingHost,
    pairHost,
    syncWithHost,
    collectChanges,
    applyChanges,
    refreshAfterSync,
  }
  ;(window as unknown as Record<string, unknown>).__liveSync = api
  void import('./qr').then((qr) => {
    ;(api as Record<string, unknown>).qr = qr
  })
}
