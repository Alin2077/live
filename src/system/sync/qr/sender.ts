/**
 * 二维码发送端（电脑）：把增量变更打包成可以轮播的二维码帧序列。
 *
 * 单向通道：电脑 → 手机。手机端的改动不会回传，所以水位线只在用户
 * 明确点「手机已收好」时才推进——中途取消或没扫成功，下次仍会重发同一批。
 */
import { collectChanges, countRows } from '../engine'
import { useSync } from '../store'
import { SYNC_PROTOCOL, WATERMARK_GUARD_MS } from '../types'
import {
  DEFAULT_CHUNK, base45Encode, buildFrames, deflateRaw, newSessionId, type QrMeta,
} from './codec'

const STORAGE_KEY = 'live-sync-qr'

/** 上一次确认送达的时间点；0 表示从未发过 */
export function readQrWatermark(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return 0
    const saved = JSON.parse(raw) as { sentAt?: number }
    return Number(saved.sentAt) || 0
  } catch {
    return 0
  }
}

export function commitQrWatermark(at: number): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ sentAt: at }))
  } catch {
    /* 隐私模式下忽略：下次会退化成全量，不会丢数据 */
  }
}

export function resetQrWatermark(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* 同上 */
  }
}

export interface QrSession {
  session: string
  /** 数据帧序列；只有一帧时发送端当静态码显示，不需要轮播 */
  frames: string[]
  meta: QrMeta
  rows: number
  tombs: number
  full: boolean
  since: number
  /** 收集变更的时间点，也是用户确认送达后要写进水位线的值 */
  collectedAt: number
  /** 压缩前 JSON 字节数 */
  jsonBytes: number
  /** 压缩后 base45 字符数 */
  blobChars: number
  /** 载荷是否真的走了 deflate-raw 压缩 */
  compressed: boolean
  /** 轮播一整遍大约需要多少秒；只有一张码时为 0 */
  secondsPerLoop: number
}

export interface QrSessionOptions {
  /** 忽略水位线，发送全量 */
  full?: boolean
  chunk?: number
  intervalMs?: number
}

export async function createQrSession(options: QrSessionOptions = {}): Promise<QrSession> {
  const chunk = options.chunk ?? DEFAULT_CHUNK
  const intervalMs = options.intervalMs ?? 300

  const sentAt = readQrWatermark()
  const full = Boolean(options.full) || sentAt <= 0
  const since = full ? 0 : Math.max(0, sentAt - WATERMARK_GUARD_MS)

  const changes = await collectChanges(since, full)
  const rows = countRows(changes.rows)
  const tombs = changes.tombstones.length

  const device = useSync.getState().deviceInfo()
  const collectedAt = Date.now()
  const meta: QrMeta = {
    v: SYNC_PROTOCOL,
    id: device.id,
    dev: device.name,
    full,
    wm: collectedAt,
    rows,
    tombs,
  }

  // 元信息跟着数据一起进信封，这样每帧都不必再单独带来源，帧数就是数据片数
  const json = JSON.stringify({ v: SYNC_PROTOCOL, meta, rows: changes.rows, tombstones: changes.tombstones })
  const jsonBytes = new TextEncoder().encode(json).length

  const packed = await deflateRaw(json)
  const blob = packed
    ? base45Encode(packed)
    : base45Encode(new TextEncoder().encode(json))

  const session = newSessionId()
  const frames = buildFrames(blob, session, packed ? 1 : 0, chunk)

  return {
    session,
    frames,
    meta,
    rows,
    tombs,
    full,
    since,
    collectedAt,
    jsonBytes,
    blobChars: blob.length,
    compressed: Boolean(packed),
    secondsPerLoop: frames.length <= 1 ? 0 : Math.round((frames.length * intervalMs) / 100) / 10,
  }
}
