/**
 * 局域网同步协议（v1）。
 *
 * 桌面端当主机，手机端当客户端，一次请求完成「推 + 拉」：
 * 客户端把自己的增量发过去，主机合并后回一份它的增量。
 * 合并规则固定为逐行「后写胜出」（比较 updatedAt），删除通过墓碑传播。
 */

export const SYNC_PROTOCOL = 1

export interface DeviceInfo {
  id: string
  name: string
  platform: 'desktop' | 'android' | 'web'
}

export interface Tombstone {
  table: string
  entityId: string
  deletedAt: number
}

/** 一方发出去的变更集 */
export interface SyncPayload {
  protocol: number
  device: DeviceInfo
  /** 对方已经拿到本机哪个时间点之前的变更；0 表示要全量 */
  since: number
  /** 强制全量交换（首次配对、备份导入后、手动触发） */
  full?: boolean
  /** 本机当前时间，用于对方校正水位线与判断时钟偏差 */
  now: number
  rows: Record<string, unknown[]>
  tombstones: Tombstone[]
}

export interface ApplyStats {
  inserted: number
  updated: number
  deleted: number
  skipped: number
}

/** 主机的应答：合并统计 + 主机自己的变更集 */
export interface SyncReply extends SyncPayload {
  ok: true
  applied: ApplyStats
}

export interface SyncResult extends ApplyStats {
  sent: number
  received: number
  at: number
  /** 两端时钟偏差（毫秒），过大时界面会提示校准时间 */
  skewMs: number
  full: boolean
}

/** 主机侧收到的原始 HTTP 请求（由 Rust 服务转交） */
export interface SyncHttpRequest {
  id: string
  method: string
  path: string
  auth: string
  body: string
}

/** 主机已配对的客户端 */
export interface PairedClient {
  token: string
  id: string
  name: string
  pairedAt: number
  lastSyncAt: number
}

/** 客户端已配对的主机 */
export interface PairedHost {
  id: string
  name: string
  host: string
  port: number
  token: string
  pairedAt: number
  lastSyncAt: number
}

/** 默认端口：避开常见服务，局域网内固定用同一个 */
export const DEFAULT_SYNC_PORT = 51880

/** 水位线安全余量：两端时钟有偏差时宁可多传一次，也不漏数据 */
export const WATERMARK_GUARD_MS = 5000
