/**
 * 二维码接收端（手机）：把扫到的帧重组成变更集，再交给同步引擎合并。
 *
 * 轮播是循环播放的，所以接收端从任意一帧开始都能收全；
 * 重复扫到的帧直接忽略，CRC 不对的帧丢弃，缺哪一帧界面会列出来。
 */
import { applyChanges, refreshAfterSync, type ChangeSet } from '../engine'
import type { ApplyStats, Tombstone } from '../types'
import {
  assemble, base45Decode, decodeMetaFrame, inflateRaw, parseFrame, type Frame, type QrMeta,
} from './codec'

export interface QrProgress {
  session: string | null
  meta: QrMeta | null
  /** 数据帧总数（帧头里带） */
  total: number
  have: number
  missing: number[]
  /** 收全并通过整体校验 */
  ready: boolean
  /** 已结束（收到结束帧） */
  ended: boolean
}

export type PushOutcome = 'meta' | 'data' | 'dup' | 'bad' | 'ready' | 'switch'

export class QrAssembler {
  private session: string | null = null
  private meta: QrMeta | null = null
  private total = 0
  private ended = false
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
    if (frame.kind === 'H') {
      const meta = decodeMetaFrame(frame)
      if (!meta) return 'bad'
      this.meta = meta
      this.total = frame.total
      // 数据帧可能比帧头先扫到（轮播是循环的），帧头到了要立刻补一次判断
      this.ready = assemble(this.parts, this.meta, this.total).ok
      return this.ready ? 'ready' : 'meta'
    }

    if (frame.kind === 'E') {
      this.ended = true
      if (!this.meta) return 'bad'
      this.ready = assemble(this.parts, this.meta, this.total).ok
      return this.ready ? 'ready' : 'data'
    }

    if (frame.index >= this.total && this.total > 0) return 'bad'
    if (this.parts.has(frame.index)) return 'dup'
    this.parts.set(frame.index, frame.payload)

    if (this.meta) {
      this.ready = assemble(this.parts, this.meta, this.total).ok
      if (this.ready) return 'ready'
    }
    return 'data'
  }

  progress(): QrProgress {
    const missing: number[] = []
    for (let i = 0; i < this.total; i++) if (!this.parts.has(i)) missing.push(i)
    return {
      session: this.session,
      meta: this.meta,
      total: this.total,
      have: this.parts.size,
      missing,
      ready: this.ready,
      ended: this.ended,
    }
  }

  /** 拼装并解码；没收全或校验不过时返回原因 */
  async decode(): Promise<{ ok: true; changes: ChangeSet; meta: QrMeta } | { ok: false; error: string }> {
    if (!this.meta) return { ok: false, error: '还没扫到帧头' }
    const result = assemble(this.parts, this.meta, this.total)
    if (!result.ok) return { ok: false, error: result.reason ?? '拼装失败' }

    try {
      const bytes = base45Decode(result.blob)
      const json = this.meta.z === 1
        ? await inflateRaw(bytes)
        : new TextDecoder().decode(bytes)
      const parsed = JSON.parse(json) as { rows?: Record<string, unknown[]>; tombstones?: Tombstone[] }
      if (!parsed || typeof parsed !== 'object') return { ok: false, error: '数据格式不对' }
      return {
        ok: true,
        meta: this.meta,
        changes: { rows: parsed.rows ?? {}, tombstones: parsed.tombstones ?? [] },
      }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : '解码失败' }
    }
  }

  reset(): void {
    this.session = null
    this.meta = null
    this.total = 0
    this.ended = false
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
