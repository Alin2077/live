/**
 * 摄像头扫码：连续抓帧并交给 jsQR 识别。
 *
 * 用纯 JS 解码而不是原生扫码插件，二维码内容是我们自己的帧格式，
 * 不依赖平台 API，桌面浏览器与安卓 WebView 都能跑。
 */
export interface ScanOptions {
  video: HTMLVideoElement
  /** 每识别出一帧就回调一次（重复帧由接收端自己忽略） */
  onText: (text: string) => void
  onError: (message: string) => void
  /** 送进识别器的最大宽度。太小认不出密集的码，太大拖慢帧率 */
  maxWidth?: number
}

export interface ScanHandle {
  stop: () => void
}

function describe(e: unknown): string {
  const name = e instanceof DOMException ? e.name : ''
  if (name === 'NotAllowedError') return '没有相机权限，请在系统设置里允许访问摄像头'
  if (name === 'NotFoundError') return '没有找到可用的摄像头'
  if (name === 'NotReadableError') return '摄像头被其他应用占用'
  const detail = e instanceof Error ? e.message : String(e)
  return `无法打开摄像头：${detail}`
}

export async function startQrScan(options: ScanOptions): Promise<ScanHandle> {
  const { video, onText, onError } = options
  const maxWidth = options.maxWidth ?? 760

  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('当前环境不支持摄像头扫码')
  }

  const { default: jsQR } = await import('jsqr')

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    })
  } catch (e) {
    throw new Error(describe(e))
  }

  video.srcObject = stream
  video.setAttribute('playsinline', 'true')
  video.muted = true
  // 摄像头被占用或拔出时浏览器会结束轨道，这时要告诉界面，别让取景框一直空着
  stream.getVideoTracks().forEach((track) => {
    track.addEventListener('ended', () => onError('摄像头已断开，请重新开始扫码'))
  })
  try {
    await video.play()
  } catch (e) {
    stream.getTracks().forEach((t) => t.stop())
    throw new Error(describe(e))
  }

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    stream.getTracks().forEach((t) => t.stop())
    throw new Error('无法创建画布')
  }

  let raf = 0
  let stopped = false

  const tick = () => {
    if (stopped) return
    raf = requestAnimationFrame(tick)
    if (video.readyState < 2 || !video.videoWidth) return

    const scale = Math.min(1, maxWidth / video.videoWidth)
    const width = Math.max(1, Math.round(video.videoWidth * scale))
    const height = Math.max(1, Math.round(video.videoHeight * scale))
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height

    ctx.drawImage(video, 0, 0, width, height)
    const image = ctx.getImageData(0, 0, width, height)
    const found = jsQR(image.data, width, height, { inversionAttempts: 'attemptBoth' })
    if (found?.data) onText(found.data)
  }
  raf = requestAnimationFrame(tick)

  return {
    stop: () => {
      if (stopped) return
      stopped = true
      cancelAnimationFrame(raf)
      stream.getTracks().forEach((t) => t.stop())
      video.srcObject = null
    },
  }
}

export { describe as describeScanError }
