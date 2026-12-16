/** 二维码单向传输：电脑把增量变更打成二维码轮播，手机扫码接收 */
export {
  QR_MAGIC, FRAME_HEADER_LEN, DEFAULT_CHUNK, base45Encode, base45Decode, crc32,
  deflateRaw, inflateRaw, supportsCompression, newSessionId,
  encodeFrame, parseFrame, encodeMetaFrame, decodeMetaFrame, buildFrames, assemble,
} from './codec'
export type { Frame, FrameKind, QrMeta, AssembleResult } from './codec'

export {
  createQrSession, readQrWatermark, commitQrWatermark, resetQrWatermark,
} from './sender'
export type { QrSession, QrSessionOptions } from './sender'

export { QrAssembler, applyQrChanges } from './receiver'
export type { QrProgress, PushOutcome } from './receiver'

export { startQrScan } from './scan'
export type { ScanHandle, ScanOptions } from './scan'
