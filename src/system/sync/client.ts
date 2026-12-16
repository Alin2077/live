/**
 * 同步客户端：手机 / 网页端主动连桌面端。
 *
 * 桌面端只监听局域网，不主动外联；这里的请求都走普通 fetch，
 * 主机侧已放开 CORS，浏览器与安卓 WebView 都能直接调用。
 */
import { applyChanges, collectChanges, countRows, refreshAfterSync } from './engine'
import {
  SYNC_PROTOCOL, WATERMARK_GUARD_MS,
  type DeviceInfo, type SyncPayload, type SyncReply, type SyncResult,
} from './types'

export interface PingInfo {
  app: string
  protocol: number
}

async function request(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: 'no-store' })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new Error('连接超时，请确认地址正确且两台设备在同一 WiFi')
    }
    throw e
  } finally {
    clearTimeout(timer)
  }
}

/** 探测目标是否是 Live 桌面端；不是或不可达返回 null */
export async function pingHost(host: string, port: number, timeoutMs = 4000): Promise<PingInfo | null> {
  try {
    const res = await request(`http://${host}:${port}/ping`, { method: 'GET' }, timeoutMs)
    if (!res.ok) return null
    const data = (await res.json()) as Partial<PingInfo>
    if (data.app !== 'live-planner') return null
    return { app: data.app, protocol: Number(data.protocol ?? 0) }
  } catch {
    return null
  }
}

/** 用配对码换取长期 token */
export async function pairHost(
  host: string,
  port: number,
  pin: string,
  device: DeviceInfo,
): Promise<{ token: string; device: DeviceInfo }> {
  const res = await request(
    `http://${host}:${port}/pair`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin, device }),
    },
    10_000,
  )
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean; token?: string; device?: DeviceInfo; error?: string
  }
  if (!res.ok || !data.ok || !data.token || !data.device) {
    throw new Error(data.error ?? `配对失败（HTTP ${res.status}）`)
  }
  return { token: data.token, device: data.device }
}

export interface SyncOptions {
  host: string
  port: number
  token: string
  device: DeviceInfo
  /** 本机记录的「对方已拿到哪个时间点之前的数据」 */
  since: number
  full?: boolean
}

export interface SyncOutcome {
  result: SyncResult
  /** 下次同步使用的水位线 */
  nextSince: number
}

/** 一次请求完成推送与拉取，并把这轮结果合并进本机 */
export async function syncWithHost(options: SyncOptions): Promise<SyncOutcome> {
  const now = Date.now()
  const changes = await collectChanges(options.since, options.full)
  const payload: SyncPayload = {
    protocol: SYNC_PROTOCOL,
    device: options.device,
    since: options.since,
    full: options.full,
    now,
    rows: changes.rows,
    tombstones: changes.tombstones,
  }

  const res = await request(
    `http://${options.host}:${options.port}/sync`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.token}`,
      },
      body: JSON.stringify(payload),
    },
    30_000,
  )

  const data = (await res.json().catch(() => ({}))) as Partial<SyncReply> & { error?: string }
  if (!res.ok || !data.ok) {
    throw new Error(data.error ?? `同步失败（HTTP ${res.status}）`)
  }
  if (data.protocol !== SYNC_PROTOCOL) {
    throw new Error('两端同步协议版本不一致，请先把两台设备都更新到最新版')
  }

  const reply = data as SyncReply
  const rows = reply.rows ?? {}
  const applied = await applyChanges({ rows, tombstones: reply.tombstones ?? [] })
  if (applied.inserted + applied.updated + applied.deleted > 0) refreshAfterSync()

  // 取两端时间的较小值再留余量：任何一端时钟偏慢都不会漏掉刚写入的数据
  const nextSince = Math.max(0, Math.min(now, reply.now ?? now) - WATERMARK_GUARD_MS)

  return {
    nextSince,
    result: {
      ...applied,
      sent: countRows(changes.rows),
      received: countRows(rows),
      at: Date.now(),
      skewMs: (reply.now ?? now) - now,
      full: !!options.full,
    },
  }
}
