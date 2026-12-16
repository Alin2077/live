/**
 * 同步状态：设备身份、配对关系与水位线。
 *
 * 这些都属于「设备本地状态」，放 localStorage，不进数据库，也不参与同步本身。
 * 真正的数据合并在 engine.ts，网络收发在 client.ts / host.ts。
 */
import { create } from 'zustand'
import { uid } from '@/data/repository'
import { isCapacitor, isTauri } from '@/core/platform'
import { pairHost, pingHost, syncWithHost } from './client'
import {
  DEFAULT_SYNC_PORT, type DeviceInfo, type PairedClient, type PairedHost, type SyncResult,
} from './types'

const STORAGE_KEY = 'live-sync'

interface Persisted {
  deviceId: string
  deviceName: string
  /** 桌面端配对码：手机端首次连接时输入 */
  pin: string
  /** 桌面端：已配对的手机 */
  clients: PairedClient[]
  /** 手机 / 网页端：已配对的桌面 */
  hosts: PairedHost[]
  /** 下次同步强制全量（备份导入后、首次配对） */
  fullResync: boolean
  hostPort: number
}

function platform(): DeviceInfo['platform'] {
  if (isTauri()) return 'desktop'
  if (isCapacitor()) return 'android'
  return 'web'
}

function defaultName(): string {
  const base = platform() === 'desktop' ? 'Live 桌面端' : platform() === 'android' ? 'Live 手机' : 'Live 网页'
  return `${base}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
}

function newPin(): string {
  return String(Math.floor(100000 + Math.random() * 900000))
}

function defaults(): Persisted {
  return {
    deviceId: uid(),
    deviceName: defaultName(),
    pin: newPin(),
    clients: [],
    hosts: [],
    fullResync: true,
    hostPort: DEFAULT_SYNC_PORT,
  }
}

function load(): Persisted {
  const base = defaults()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return base
    const saved = JSON.parse(raw) as Partial<Persisted>
    return {
      deviceId: saved.deviceId || base.deviceId,
      deviceName: saved.deviceName || base.deviceName,
      pin: saved.pin || base.pin,
      clients: Array.isArray(saved.clients) ? saved.clients : [],
      hosts: Array.isArray(saved.hosts) ? saved.hosts : [],
      fullResync: saved.fullResync ?? true,
      hostPort: Number(saved.hostPort) || DEFAULT_SYNC_PORT,
    }
  } catch {
    return base
  }
}

function save(state: SyncState): void {
  try {
    const data: Persisted = {
      deviceId: state.deviceId,
      deviceName: state.deviceName,
      pin: state.pin,
      clients: state.clients,
      hosts: state.hosts,
      fullResync: state.fullResync,
      hostPort: state.hostPort,
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    /* 隐私模式下忽略 */
  }
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

export interface SyncState extends Persisted {
  /** 桌面端：同步服务是否在监听 */
  hostRunning: boolean
  hostIps: string[]
  busy: boolean
  lastError: string | null
  lastResult: SyncResult | null

  deviceInfo: () => DeviceInfo
  setDeviceName: (name: string) => void
  regeneratePin: () => void
  clearError: () => void
  requestFullResync: () => void

  startHost: () => Promise<boolean>
  stopHost: () => Promise<void>
  refreshHost: () => Promise<void>

  addClient: (client: PairedClient) => void
  markClientSynced: (token: string, lastSyncAt: number) => void
  revokeClient: (token: string) => void

  pairAndSync: (host: string, port: number, pin: string) => Promise<boolean>
  syncNow: (hostId?: string) => Promise<boolean>
  removeHost: (id: string) => void
}

export const useSync = create<SyncState>((set, get) => {
  const patch = (partial: Partial<SyncState>) => {
    set(partial)
    save(get())
  }

  return {
    ...load(),
    hostRunning: false,
    hostIps: [],
    busy: false,
    lastError: null,
    lastResult: null,

    deviceInfo: () => ({
      id: get().deviceId,
      name: get().deviceName,
      platform: platform(),
    }),

    setDeviceName: (name) => {
      const clean = name.trim()
      if (clean) patch({ deviceName: clean })
    },

    regeneratePin: () => patch({ pin: newPin() }),

    clearError: () => set({ lastError: null }),

    requestFullResync: () => patch({ fullResync: true }),

    startHost: async () => {
      if (!isTauri()) {
        set({ lastError: '只有桌面版可以作为同步主机' })
        return false
      }
      set({ busy: true, lastError: null })
      try {
        const { invoke } = await import('@tauri-apps/api/core')
        const info = await invoke<{ running: boolean; port: number; ips: string[] }>(
          'sync_server_start',
          { port: get().hostPort },
        )
        patch({ hostRunning: info.running, hostPort: info.port, hostIps: info.ips })
        return true
      } catch (e) {
        set({ lastError: message(e) })
        return false
      } finally {
        set({ busy: false })
      }
    },

    stopHost: async () => {
      if (!isTauri()) return
      try {
        const { invoke } = await import('@tauri-apps/api/core')
        await invoke('sync_server_stop')
      } catch (e) {
        set({ lastError: message(e) })
      } finally {
        set({ hostRunning: false })
      }
    },

    refreshHost: async () => {
      if (!isTauri()) return
      try {
        const { invoke } = await import('@tauri-apps/api/core')
        const info = await invoke<{ running: boolean; port: number; ips: string[] }>('sync_server_status')
        set({ hostRunning: info.running, hostIps: info.ips, hostPort: info.port || get().hostPort })
      } catch {
        /* 桌面端未就绪时忽略 */
      }
    },

    addClient: (client) => {
      // 同一台设备重新配对时替换旧记录，避免留下失效 token
      const clients = get().clients.filter((c) => c.id !== client.id)
      patch({ clients: [...clients, client] })
    },

    markClientSynced: (token, lastSyncAt) => {
      patch({
        clients: get().clients.map((c) => (c.token === token ? { ...c, lastSyncAt } : c)),
      })
    },

    revokeClient: (token) => {
      patch({ clients: get().clients.filter((c) => c.token !== token) })
    },

    pairAndSync: async (host, port, pin) => {
      const cleanHost = host.trim()
      if (!cleanHost) {
        set({ lastError: '请填写桌面端显示的地址' })
        return false
      }
      set({ busy: true, lastError: null })
      try {
        const reachable = await pingHost(cleanHost, port)
        if (!reachable) {
          throw new Error('连不上这台设备，请确认两台设备在同一 WiFi，且桌面端已开启同步')
        }
        const { token, device } = await pairHost(cleanHost, port, pin.trim(), get().deviceInfo())
        const paired: PairedHost = {
          id: device.id,
          name: device.name,
          host: cleanHost,
          port,
          token,
          pairedAt: Date.now(),
          lastSyncAt: 0,
        }
        patch({ hosts: [...get().hosts.filter((h) => h.id !== paired.id), paired] })
        // 首次配对直接全量交换一次
        return await get().syncNow(paired.id)
      } catch (e) {
        set({ lastError: message(e) })
        return false
      } finally {
        set({ busy: false })
      }
    },

    syncNow: async (hostId) => {
      const targets = get().hosts.filter((h) => !hostId || h.id === hostId)
      if (targets.length === 0) {
        set({ lastError: '还没有配对任何设备' })
        return false
      }
      set({ busy: true, lastError: null })
      let ok = true
      try {
        for (const target of targets) {
          const full = get().fullResync || target.lastSyncAt <= 0
          const { result, nextSince } = await syncWithHost({
            host: target.host,
            port: target.port,
            token: target.token,
            device: get().deviceInfo(),
            since: target.lastSyncAt,
            full,
          })
          patch({
            hosts: get().hosts.map((h) => (h.id === target.id ? { ...h, lastSyncAt: nextSince } : h)),
            lastResult: result,
          })
        }
        patch({ fullResync: false })
      } catch (e) {
        ok = false
        set({ lastError: message(e) })
      } finally {
        set({ busy: false })
      }
      return ok
    },

    removeHost: (id) => {
      patch({ hosts: get().hosts.filter((h) => h.id !== id) })
    },
  }
})

/** 备份导入等外部动作要求下次做全量交换 */
if (typeof window !== 'undefined') {
  window.addEventListener('live:sync-full', () => useSync.getState().requestFullResync())
}
