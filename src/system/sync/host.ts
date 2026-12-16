/**
 * 同步主机：桌面端处理手机发来的请求。
 *
 * Rust 侧只做传输（见 src-tauri/src/sync_server.rs），配对、鉴权与数据合并都在这里：
 * 请求通过 `sync-request` 事件到达，处理完用 `sync_server_respond` 回填。
 */
import { isTauri } from '@/core/platform'
import { uid } from '@/data/repository'
import { logger } from '../logger'
import { applyChanges, collectChanges, refreshAfterSync } from './engine'
import { useSync } from './store'
import {
  SYNC_PROTOCOL, WATERMARK_GUARD_MS,
  type DeviceInfo, type PairedClient, type SyncHttpRequest, type SyncPayload, type SyncReply,
} from './types'

interface Reply {
  status: number
  body: string
}

function json(status: number, body: unknown): Reply {
  return { status, body: JSON.stringify(body) }
}

function fail(status: number, error: string): Reply {
  return json(status, { ok: false, error })
}

function parseBody<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

async function handlePair(raw: string): Promise<Reply> {
  const state = useSync.getState()
  const body = parseBody<{ pin?: string; device?: DeviceInfo }>(raw)
  if (!body) return fail(400, '请求格式不正确')
  if (!body.pin || body.pin.trim() !== state.pin) return fail(401, '配对码不正确')
  if (!body.device?.id) return fail(400, '缺少设备信息')

  const client: PairedClient = {
    token: `${uid()}${uid()}`.replace(/-/g, ''),
    id: body.device.id,
    name: body.device.name?.trim() || '未命名设备',
    pairedAt: Date.now(),
    lastSyncAt: 0,
  }
  state.addClient(client)
  logger.info(`设备已配对：${client.name}`, 'sync')
  return json(200, { ok: true, protocol: SYNC_PROTOCOL, token: client.token, device: state.deviceInfo() })
}

async function handleSync(req: SyncHttpRequest): Promise<Reply> {
  const state = useSync.getState()
  const token = req.auth.replace(/^Bearer\s+/i, '').trim()
  const client = state.clients.find((c) => c.token === token)
  if (!client) return fail(401, '设备未配对或已被移除')

  const payload = parseBody<SyncPayload>(req.body)
  if (!payload) return fail(400, '请求格式不正确')
  if (payload.protocol !== SYNC_PROTOCOL) {
    return fail(400, '两端同步协议版本不一致，请先把两台设备都更新到最新版')
  }
  if (payload.device?.id !== client.id) return fail(401, '设备身份与配对记录不符')

  const since = payload.full ? 0 : Math.min(payload.since ?? 0, client.lastSyncAt)
  // 先取本机变更再合并对方数据，避免把刚收到的数据原样回传
  const changes = await collectChanges(since, payload.full)
  const applied = await applyChanges({
    rows: payload.rows ?? {},
    tombstones: payload.tombstones ?? [],
  })
  if (applied.inserted + applied.updated + applied.deleted > 0) refreshAfterSync()

  const now = Date.now()
  const reply: SyncReply = {
    ok: true,
    protocol: SYNC_PROTOCOL,
    device: state.deviceInfo(),
    since,
    full: payload.full,
    now,
    rows: changes.rows,
    tombstones: changes.tombstones,
    applied,
  }
  state.markClientSynced(token, Math.max(0, Math.min(payload.now ?? now, now) - WATERMARK_GUARD_MS))
  logger.info(
    `同步完成：${client.name}（收到 ${applied.inserted + applied.updated} 条，删除 ${applied.deleted} 条）`,
    'sync',
  )
  return json(200, reply)
}

export async function handleSyncRequest(req: SyncHttpRequest): Promise<Reply> {
  try {
    if (req.method === 'POST' && req.path === '/pair') return await handlePair(req.body)
    if (req.method === 'POST' && req.path === '/sync') return await handleSync(req)
    return fail(404, '未知接口')
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    logger.error(`同步请求处理失败：${error}`, 'sync')
    return fail(500, error)
  }
}

let installed = false

/**
 * 安装主机请求监听（仅桌面端有效）。
 * 重复调用只生效一次，返回的清理函数用于卸载。
 */
export async function installSyncHost(): Promise<() => void> {
  if (installed || !isTauri()) return () => {}
  installed = true

  const [{ listen }, { invoke }] = await Promise.all([
    import('@tauri-apps/api/event'),
    import('@tauri-apps/api/core'),
  ])

  const unlisten = await listen<SyncHttpRequest>('sync-request', (event) => {
    void (async () => {
      const { status, body } = await handleSyncRequest(event.payload)
      try {
        await invoke('sync_server_respond', { id: event.payload.id, status, body })
      } catch (e) {
        logger.warn(`同步应答回填失败：${e instanceof Error ? e.message : String(e)}`, 'sync')
      }
    })()
  })

  return () => {
    installed = false
    unlisten()
  }
}
