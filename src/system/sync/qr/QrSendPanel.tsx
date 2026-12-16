/**
 * 二维码下发（电脑端）：把增量变更打成二维码显示在屏幕上，手机扫码接收。
 *
 * 帧数就等于数据片数：日常增量通常只有一张静态码，手机扫一下就完事；
 * 数据多时才需要轮播，手机对着屏幕不用动，它会自己连续抓帧。
 *
 * 单向通道，手机端的改动不会回传。水位线只在用户点「手机已收好」时推进，
 * 中途停下或没扫成功，下次会重发同一批，不会丢数据。
 */
import { useEffect, useRef, useState } from 'react'
import { QrCode, Check, Square, RefreshCw, Pause, Play } from 'lucide-react'
import { notify } from '../../notify'
import {
  commitQrWatermark, createQrSession, readQrWatermark, type QrSession,
} from './sender'

const SPEEDS = [
  { label: '慢', ms: 620 },
  { label: '标准', ms: 400 },
  { label: '快', ms: 240 },
]

function when(ts: number): string {
  return ts > 0 ? new Date(ts).toLocaleString('zh-CN') : '从未发送过'
}

export function QrSendPanel() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [session, setSession] = useState<QrSession | null>(null)
  const [index, setIndex] = useState(0)
  const [speed, setSpeed] = useState(SPEEDS[1].ms)
  const [paused, setPaused] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sentAt, setSentAt] = useState(() => readQrWatermark())

  const single = session !== null && session.frames.length <= 1

  const generate = async (full: boolean) => {
    setBusy(true)
    setError(null)
    try {
      const next = await createQrSession({ full, intervalMs: speed })
      setSession(next)
      setIndex(0)
      setPaused(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const finish = (delivered: boolean) => {
    if (session && delivered) {
      commitQrWatermark(session.collectedAt)
      setSentAt(session.collectedAt)
      notify.success('已标记送达', '下次只会发送这之后的新变更')
    }
    setSession(null)
    setIndex(0)
    setPaused(false)
  }

  // 轮播：每换一帧就重新挂一个定时器，避免渲染慢时任务堆积。只有一张码时不轮播
  useEffect(() => {
    if (!session || single || paused) return
    const timer = setTimeout(() => {
      setIndex((i) => (i + 1) % session.frames.length)
    }, speed)
    return () => clearTimeout(timer)
  }, [session, single, paused, index, speed])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!session || !canvas) return
    let cancelled = false
    void (async () => {
      try {
        const { default: QRCode } = await import('qrcode')
        if (cancelled) return
        await QRCode.toCanvas(canvas, session.frames[index], {
          errorCorrectionLevel: 'L',
          margin: 2,
          width: 420,
        })
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      }
    })()
    return () => { cancelled = true }
  }, [session, index])

  return (
    <div className="qr-panel">
      <div className="settings-subhead">二维码下发（电脑 → 手机）</div>
      <p className="demo-hint">
        手机不在同一 WiFi 时用这条路：电脑把新变更打成二维码显示在屏幕上，
        手机用「设置 → 局域网同步 → 扫码接收」对着扫，数据直接进手机，不经过任何网络。
        手机上的改动不会回传，两端都改过同一条时以时间晚的为准。
      </p>

      {!session ? (
        <>
          <div className="setting-inline" style={{ marginTop: 10 }}>
            <button className="primary-action" onClick={() => void generate(false)} disabled={busy}>
              <QrCode size={14} /> {busy ? '生成中…' : '生成增量二维码'}
            </button>
            <button className="btn-ghost" onClick={() => void generate(true)} disabled={busy}>
              <RefreshCw size={14} /> 发送全量
            </button>
          </div>
          <div className="about-note">
            上次确认送达：{when(sentAt)}。日常增量一般只有一张码，手机扫一次就完事；
            首次使用会直接发全量，码会很多、轮播很久，建议先在同一个 WiFi 下完成第一次同步。
          </div>
        </>
      ) : (
        <>
          <div className="qr-stage">
            <canvas ref={canvasRef} className="qr-canvas" />
          </div>
          <div className="qr-meta">
            {session.full ? '全量' : '增量'} · {session.rows} 条记录
            {session.tombs > 0 ? `、${session.tombs} 条删除` : ''} · 压缩后{' '}
            {(session.blobChars / 1024).toFixed(1)} KB
            {single ? ' · 一张码扫一次即可' : ` · 共 ${session.frames.length} 张 · 一轮约 ${session.secondsPerLoop} 秒`}
          </div>

          {!single && (
            <>
              <div className="qr-progress">
                <div className="qr-progress-bar" style={{ width: `${((index + 1) / session.frames.length) * 100}%` }} />
              </div>
              <div className="qr-meta">
                第 {index + 1} / {session.frames.length} 张 · 手机对着屏幕不用动，它会自己连续扫完
                {paused ? '（已暂停）' : ''}
              </div>
              <div className="setting-inline" style={{ marginTop: 10 }}>
                {SPEEDS.map((s) => (
                  <button
                    key={s.ms}
                    className={speed === s.ms ? 'primary-action' : 'btn-ghost'}
                    onClick={() => setSpeed(s.ms)}
                  >
                    {s.label}
                  </button>
                ))}
                <button className="btn-ghost" onClick={() => setPaused((p) => !p)}>
                  {paused ? <Play size={14} /> : <Pause size={14} />} {paused ? '继续' : '定格'}
                </button>
              </div>
            </>
          )}

          <div className="setting-inline" style={{ marginTop: 10 }}>
            <button className="primary-action" onClick={() => finish(true)}>
              <Check size={14} /> 手机已收好
            </button>
            <button className="btn-ghost" onClick={() => finish(false)}>
              <Square size={14} /> 先停下
            </button>
          </div>
          <div className="about-note">
            扫不出来多半是屏幕反光或离得太近：把手机拿远一点，让整个码都落在取景框里。
            不要在公共场合展示，扫到的人都能拿到这批数据。
          </div>
        </>
      )}

      {error && <div className="setting-error" style={{ marginTop: 10 }}>{error}</div>}
    </div>
  )
}
