/**
 * 二维码接收端（手机）：把扫到的帧重组成变更集，再交给同步引擎合并。
 *
 * 每帧都带整包信息，所以从任意一帧开始都能收全，也不存在「帧头还没扫到」的问题；
 * 重复扫到的帧直接忽略，CRC 不对的帧丢弃，缺哪一帧界面会列出来。
 */
import { applyChanges, refreshAfterSync, type ChangeSet } from '../engine'
import type { ApplyStats, Tombstone } from '../types'
import {
  assemble, base45Decode, inflateRaw, parseFrame, type BlobHead, type Frame, type QrMeta,
} from './codec'

export interface QrProgress {
  session: string | null
  /** 数据帧总数（每帧帧头里都带） */
  total: number
  have: number
  missing: number[]
  /** 收全并通过整体校验 */
  ready: boolean
}

export type PushOutcome = 'data' | 'dup' | 'bad' | 'ready' | 'switch'

export class QrAssembler {
  private session: string | null = null
  private head: BlobHead | null = null
  private z: 0 | 1 = 0
  private ready = false
  private parts = new Map<number, string>()

  /** 喂一帧识别结果；返回这帧带来了什么变化 */
  push(text: string): PushOutcome {
    const frame = parseFrame(text)
    if (!frame) return 'bad'

    if (this.session !== null && frame.session !== this.session) {
      // 已收全就别被别的会话覆盖；没收全说明换了新会话，重新开始
      if (this.ready) return 'dup'
      this.reset()
      this.session = frame.session
      this.accept(frame)
      return 'switch'
    }

    if (this.session === null) this.session = frame.session
    return this.accept(frame)
  }

  private accept(frame: Frame): PushOutcome {
    // 同一会话的帧头信息必然一致，以第一帧为准
    if (!this.head) {
      this.head = { total: frame.total, bytes: frame.bytes, blobCrc: frame.blobCrc }
      this.z = frame.z
    }
    if (this.parts.has(frame.index)) return 'dup'
    this.parts.set(frame.index, frame.payload)

    this.ready = assemble(this.parts, this.head).ok
    return this.ready ? 'ready' : 'data'
  }

  progress(): QrProgress {
    const total = this.head?.total ?? 0
    const missing: number[] = []
    for (let i = 0; i < total; i++) if (!this.parts.has(i)) missing.push(i)
    return {
      session: this.session,
      total,
      have: this.parts.size,
      missing,
      ready: this.ready,
    }
  }

  /** 拼装并解码；没收全或校验不过时返回原因 */
  async decode(): Promise<{ ok: true; changes: ChangeSet; meta: QrMeta } | { ok: false; error: string }> {
    if (!this.head) return { ok: false, error: '还没扫到有效的帧' }
    const result = assemble(this.parts, this.head)
    if (!result.ok) return { ok: false, error: result.reason ?? '拼装失败' }

    try {
      const bytes = base45Decode(result.blob)
      const json = this.z === 1
        ? await inflateRaw(bytes)
        : new TextDecoder().decode(bytes)
      const parsed = JSON.parse(json) as {
        meta?: QrMeta
        rows?: Record<string, unknown[]>
        tombstones?: Tombstone[]
      }
      if (!parsed || typeof parsed !== 'object') return { ok: false, error: '数据格式不对' }
      const meta = parsed.meta
      if (!meta || typeof meta.dev !== 'string') return { ok: false, error: '缺少来源信息' }
      return {
        ok: true,
        meta,
        changes: { rows: parsed.rows ?? {}, tombstones: parsed.tombstones ?? [] },
      }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : '解码失败' }
    }
  }

  reset(): void {
    this.session = null
    this.head = null
    this.z = 0
    this.ready = false
    this.parts.clear()
  }
}

/** 把二维码带来的变更合并进本机 */
export async function applyQrChanges(changes: ChangeSet): Promise<ApplyStats> {
  const stats = await applyChanges(changes)
  refreshAfterSync()
  return stats
}
