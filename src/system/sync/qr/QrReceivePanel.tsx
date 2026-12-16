/**
 * 扫码接收（手机端）：对着电脑屏幕上的轮播二维码扫，收全后合并进本机。
 *
 * 收全之后不会直接写库：先把来源、数据量摆出来，用户点确认才合并。
 * 二维码没有鉴权，任何扫到这个码的人都能发数据进来，所以确认这一步不能省。
 */
import { useEffect, useRef, useState } from 'react'
import { ScanLine, Check, X } from 'lucide-react'
import { notify } from '../../notify'
import { applyQrChanges, QrAssembler, type QrProgress } from './receiver'
import { startQrScan, type ScanHandle } from './scan'
import type { ChangeSet } from '../engine'
import type { ApplyStats } from '../types'
import type { QrMeta } from './codec'

interface Pending {
  changes: ChangeSet
  meta: QrMeta
}

export function QrReceivePanel() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const handleRef = useRef<ScanHandle | null>(null)
  const assemblerRef = useRef(new QrAssembler())
  const decodingRef = useRef(false)

  const [scanning, setScanning] = useState(false)
  const [progress, setProgress] = useState<QrProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [result, setResult] = useState<ApplyStats | null>(null)
  const [applying, setApplying] = useState(false)

  const stop = () => {
    handleRef.current?.stop()
    handleRef.current = null
    setScanning(false)
  }

  useEffect(() => () => handleRef.current?.stop(), [])

  const finishIfReady = async () => {
    if (decodingRef.current) return
    decodingRef.current = true
    try {
      const decoded = await assemblerRef.current.decode()
      if (!decoded.ok) {
        setError(decoded.error)
        return
      }
      stop()
      setPending({ changes: decoded.changes, meta: decoded.meta })
    } finally {
      decodingRef.current = false
    }
  }

  const start = async () => {
    setError(null)
    setResult(null)
    setPending(null)
    assemblerRef.current.reset()
    setProgress(null)
    try {
      const video = videoRef.current
      if (!video) return
      handleRef.current = await startQrScan({
        video,
        onError: (message) => setError(message),
        onText: (text) => {
          const outcome = assemblerRef.current.push(text)
          if (outcome === 'bad') return
          const next = assemblerRef.current.progress()
          setProgress(next)
          if (outcome === 'ready') void finishIfReady()
        },
      })
      setScanning(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      stop()
    }
  }

  const apply = async () => {
    if (!pending) return
    setApplying(true)
    setError(null)
    try {
      const stats = await applyQrChanges(pending.changes)
      setResult(stats)
      setPending(null)
      notify.success('已合并', `新增 ${stats.inserted} · 更新 ${stats.updated} · 删除 ${stats.deleted}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setApplying(false)
    }
  }

  const discard = () => {
    setPending(null)
    assemblerRef.current.reset()
    setProgress(null)
  }

  const missingText = () => {
    if (!progress || progress.missing.length === 0) return ''
    const head = progress.missing.slice(0, 8).map((i) => i + 1).join('、')
    return progress.missing.length > 8
      ? `还缺 ${progress.missing.length} 张（如第 ${head} 张）`
      : `还缺第 ${head} 张`
  }

  return (
    <div className="qr-panel">
      <div className="settings-subhead">扫码接收（电脑 → 手机）</div>
      <p className="demo-hint">
        在电脑的「局域网同步」里点「生成增量二维码」，然后用这里对着电脑屏幕扫。
        日常增量只有一张码，扫一下就够；数据多时电脑会自动轮播，
        手机对着屏幕不用动，它会自己连续扫完，中途断了重新对准就行。
      </p>

      {!scanning && !pending && (
        <div className="setting-inline" style={{ marginTop: 10 }}>
          <button className="primary-action" onClick={() => void start()}>
            <ScanLine size={14} /> 开始扫码
          </button>
        </div>
      )}

      <div className={scanning ? 'qr-viewfinder on' : 'qr-viewfinder'}>
        <video ref={videoRef} className="qr-video" playsInline muted />
        {scanning && <div className="qr-frame" />}
      </div>

      {scanning && progress && (
        <>
          <div className="qr-progress">
            <div
              className="qr-progress-bar"
              style={{ width: `${progress.total ? (progress.have / progress.total) * 100 : 0}%` }}
            />
          </div>
          <div className="qr-meta">
            {progress.total === 0
              ? '把整个二维码放进取景框'
              : progress.total === 1
                ? '扫到了，正在核对…'
                : `已收 ${progress.have} / ${progress.total} 张`}
          </div>
          {missingText() && <div className="sync-warn">{missingText()}</div>}
        </>
      )}

      {scanning && (
        <div className="setting-inline" style={{ marginTop: 10 }}>
          <button className="btn-ghost" onClick={stop}>
            <X size={14} /> 停止扫码
          </button>
        </div>
      )}

      {pending && (
        <div className="sync-result">
          <div>
            收全了：来自 <strong>{pending.meta.dev}</strong>，
            {pending.meta.full ? '全量' : '增量'} {pending.meta.rows} 条记录
            {pending.meta.tombs > 0 ? `、${pending.meta.tombs} 条删除` : ''}。
          </div>
          <div className="setting-inline" style={{ marginTop: 10 }}>
            <button className="primary-action" onClick={() => void apply()} disabled={applying}>
              <Check size={14} /> {applying ? '合并中…' : '合并到本机'}
            </button>
            <button className="btn-ghost" onClick={discard} disabled={applying}>
              放弃
            </button>
          </div>
          <div className="sync-warn">
            二维码没有鉴权，扫到的人都能发数据进来。只合并你自己电脑上生成的码。
          </div>
        </div>
      )}

      {result && (
        <div className="sync-result">
          已合并：新增 {result.inserted} · 更新 {result.updated} · 删除 {result.deleted} · 跳过 {result.skipped}
        </div>
      )}

      {error && <div className="setting-error" style={{ marginTop: 10 }}>{error}</div>}
    </div>
  )
}
