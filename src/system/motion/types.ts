/** 动效风格：作用于设置面板、页面切换、子分区切换等所有语义动画 */
export type MotionStyle = 'fade' | 'slide' | 'scale' | 'spring' | 'none'

export const MOTION_STYLES: { id: MotionStyle; label: string; desc: string }[] = [
  { id: 'fade', label: '淡入淡出', desc: '轻柔地渐显渐隐，最稳妥' },
  { id: 'slide', label: '滑动', desc: '从侧边与下方滑入' },
  { id: 'scale', label: '缩放', desc: '由小到大渐显' },
  { id: 'spring', label: '弹性', desc: '带轻微回弹，活泼' },
  { id: 'none', label: '无动画', desc: '瞬间切换，最省资源' },
]

export interface MotionSettings {
  style: MotionStyle
  /** 动画时长（毫秒） */
  duration: number
  /** 遵循系统的「减少动态效果」偏好，开启后强制无动画 */
  respectSystem: boolean
  /** 各挂载点是否应用动效 */
  animatePanel: boolean
  animatePage: boolean
  animateSection: boolean
}
