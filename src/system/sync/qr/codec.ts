/**
 * 二维码传输的编解码协议（v2）。
 *
 * 二维码是「窄管道」：一帧实际只能装一千多个字符，所以数据要先压缩、再切成
 * 多帧，发送端在屏幕上轮播，接收端按序号拼回来。
 *
 * v2 相比 v1 的关键改动：**每一帧都自带整包信息，不再有独立的帧头帧和结束帧**。
 * v1 要先发一帧帧头、再发数据帧、最后发结束帧，所以哪怕只改了一条记录也要
 * 三张码来回轮播，实际上根本没法用。v2 的帧数就等于数据片数——一天的增量
 * 通常只有一张静态码，手机扫一下就完事。
 *
 * 三个关键取舍：
 * - 载荷用 base45 编码。base45 的字符集（RFC 9285）恰好等于二维码 alphanumeric
 *   模式的字符集，比 byte 模式省掉 UTF-8 / ISO-8859-1 的编码歧义，容量也不吃亏。
 * - 帧头定长 41 字符，不带分隔符：base45 载荷里本身就含 `:` `/` 等字符，
 *   用分隔符切分容易出错，定长偏移最稳。
 * - 每帧带自己的 CRC32，帧头另带整包的 CRC32：单帧识别错了直接丢弃，
 *   拼装完再整体校验一次，避免「少一帧却以为收全了」。因为每帧都带整包信息，
 *   接收端从任意一帧开始都能收全，也不存在「帧头还没扫到」的问题。
 */

/** 魔数 + 协议版本：换协议时改成 L3，接收端遇到不认识的魔数直接忽略 */
export const QR_MAGIC = 'L2'
/** 帧头长度：魔数 2 + 会话 8 + 序号 4 + 总数 4 + 压缩标志 1 + 帧校验 8 + 整包长度 6 + 整包校验 8 */
export const FRAME_HEADER_LEN = 41
/** 单帧载荷默认字符数。屏幕扫描留余量，太大识别率会掉 */
export const DEFAULT_CHUNK = 1400

export interface Frame {
  session: string
  index: number
  total: number
  /** 载荷是否经过 deflate-raw 压缩 */
  z: 0 | 1
  /** 本帧载荷的 CRC32 */
  crc: string
  /** 整包（base45 字符串）总长度 */
  bytes: number
  /** 整包 CRC32，8 位十六进制大写 */
  blobCrc: string
  payload: string
}

/** 信封里的元信息：随数据一起压缩，收全解码后才知道来源与数据量 */
export interface QrMeta {
  /** 协议版本 */
  v: number
  /** 发送端设备 id */
  id: string
  /** 发送端设备名 */
  dev: string
  /** 是否全量 */
  full: boolean
  /** 发送端收集这些变更的时间点（也是推进水位线的依据） */
  wm: number
  /** 记录条数 */
  rows: number
  /** 墓碑条数 */
  tombs: number
}

const B45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:'
const B45_INDEX = new Map<string, number>([...B45].map((c, i) => [c, i]))

/** 字节 → base45 文本（只含二维码 alphanumeric 字符集） */
export function base45Encode(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      const n = bytes[i] * 256 + bytes[i + 1]
      out += B45[n % 45] + B45[Math.floor(n / 45) % 45] + B45[Math.floor(n / 2025)]
    } else {
      const n = bytes[i]
      out += B45[n % 45] + B45[Math.floor(n / 45)]
    }
  }
  return out
}

/** base45 文本 → 字节；遇到非法字符或越界值直接抛错，由调用方丢弃这一帧 */
export function base45Decode(text: string): Uint8Array {
  const out: number[] = []
  for (let i = 0; i < text.length; i += 3) {
    const rest = text.length - i
    if (rest === 1) throw new Error('base45 长度非法')
    const a = B45_INDEX.get(text[i])
    const b = B45_INDEX.get(text[i + 1])
    if (a === undefined || b === undefined) throw new Error('base45 含非法字符')
    if (rest === 2) {
      const n = a + b * 45
      if (n > 0xff) throw new Error('base45 越界')
      out.push(n)
    } else {
      const c = B45_INDEX.get(text[i + 2])
      if (c === undefined) throw new Error('base45 含非法字符')
      const n = a + b * 45 + c * 2025
      if (n > 0xffff) throw new Error('base45 越界')
      out.push(n >> 8, n & 0xff)
    }
  }
  return Uint8Array.from(out)
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[i] = c >>> 0
  }
  return table
})()

/** 文本的 CRC32（载荷是纯 ASCII，按 charCode 取字节即可） */
export function crc32(text: string): string {
  let crc = 0xffffffff
  for (let i = 0; i < text.length; i++) {
    crc = CRC_TABLE[(crc ^ text.charCodeAt(i)) & 0xff] ^ (crc >>> 8)
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).toUpperCase().padStart(8, '0')
}

export function supportsCompression(): boolean {
  return typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined'
}

/** deflate-raw 压缩；运行环境不支持时返回 null，调用方退回不压缩 */
export async function deflateRaw(text: string): Promise<Uint8Array | null> {
  if (!supportsCompression()) return null
  try {
    const stream = new Blob([new TextEncoder().encode(text)])
      .stream()
      .pipeThrough(new CompressionStream('deflate-raw'))
    return new Uint8Array(await new Response(stream).arrayBuffer())
  } catch {
    return null
  }
}

export async function inflateRaw(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as unknown as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
  return new Response(stream).text()
}

function pad(value: number, len: number): string {
  return value.toString(36).toUpperCase().padStart(len, '0')
}

export function newSessionId(): string {
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  let out = ''
  for (let i = 0; i < 8; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)]
  return out
}

/** 组一帧：定长帧头 + 载荷，全部字符都落在二维码 alphanumeric 字符集内 */
export function encodeFrame(
  session: string,
  index: number,
  total: number,
  z: 0 | 1,
  bytes: number,
  blobCrc: string,
  payload: string,
): string {
  return (
    QR_MAGIC +
    session +
    pad(index, 4) +
    pad(total, 4) +
    String(z) +
    crc32(payload) +
    pad(bytes, 6) +
    blobCrc +
    payload
  )
}

/** 解析一帧；格式不对或 CRC 不匹配返回 null（识别错的帧直接丢弃） */
export function parseFrame(text: string): Frame | null {
  const raw = text.trim()
  if (raw.length < FRAME_HEADER_LEN) return null
  if (!raw.startsWith(QR_MAGIC)) return null

  const session = raw.slice(2, 10)
  if (!/^[0-9A-Z]{8}$/.test(session)) return null

  const index = parseInt(raw.slice(10, 14), 36)
  const total = parseInt(raw.slice(14, 18), 36)
  const z = raw[18] === '1' ? 1 : raw[18] === '0' ? 0 : null
  const crc = raw.slice(19, 27)
  const bytes = parseInt(raw.slice(27, 33), 36)
  const blobCrc = raw.slice(33, 41)
  const payload = raw.slice(FRAME_HEADER_LEN)

  if (z === null) return null
  if (!Number.isFinite(index) || !Number.isFinite(total) || !Number.isFinite(bytes)) return null
  if (total < 1 || index < 0 || index >= total) return null
  if (!/^[0-9A-F]{8}$/.test(blobCrc)) return null
  if (crc32(payload) !== crc) return null

  // 载荷必须全在字符集内，否则说明这帧被识别错了
  for (let i = 0; i < payload.length; i++) {
    if (!B45_INDEX.has(payload[i])) return null
  }

  return { session, index, total, z, crc, bytes, blobCrc, payload }
}

/**
 * 把一段 base45 载荷切成帧序列。每帧都带整包信息，所以帧数就是数据片数：
 * 一条记录的增量只有一帧，发送端会把它当静态码显示，不需要轮播。
 */
export function buildFrames(blob: string, session: string, z: 0 | 1, chunk = DEFAULT_CHUNK): string[] {
  const total = Math.max(1, Math.ceil(blob.length / chunk))
  const blobCrc = crc32(blob)
  const frames: string[] = []
  for (let i = 0; i < total; i++) {
    frames.push(
      encodeFrame(session, i, total, z, blob.length, blobCrc, blob.slice(i * chunk, (i + 1) * chunk)),
    )
  }
  return frames
}

/** 整包信息：任意一帧的帧头里都有，拼装与校验靠它 */
export interface BlobHead {
  total: number
  bytes: number
  blobCrc: string
}

export interface AssembleResult {
  ok: boolean
  blob: string
  reason?: string
}

/** 按序号拼接数据帧并整体校验；缺帧时返回原因 */
export function assemble(parts: Map<number, string>, head: BlobHead): AssembleResult {
  const missing: number[] = []
  let blob = ''
  for (let i = 0; i < head.total; i++) {
    const part = parts.get(i)
    if (part === undefined) missing.push(i)
    else blob += part
  }
  if (missing.length > 0) return { ok: false, blob, reason: `还缺 ${missing.length} 帧` }
  if (blob.length !== head.bytes) return { ok: false, blob, reason: '长度与帧头不一致' }
  if (crc32(blob) !== head.blobCrc) return { ok: false, blob, reason: '整体校验失败' }
  return { ok: true, blob }
}
