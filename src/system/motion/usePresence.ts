import { useEffect, useRef, useState } from 'react'
import { effectiveDuration, useMotion } from './store'

/**
 * 让组件在 open 变为 false 后延迟卸载，以便播放退场动画。
 * 返回 mounted（是否应渲染）与 closing（是否处于退场阶段）。
 *
 * 这是"关闭动画生硬"的根因解法：React 直接 return null 会瞬间移除 DOM，
 * 任何 CSS 退场动画都没机会播放。
 */
export function usePresence(open: boolean, duration?: number): { mounted: boolean; closing: boolean } {
  const dur = duration ?? effectiveDuration(useMotion.getState())
  const [mounted, setMounted] = useState(open)
  const [closing, setClosing] = useState(false)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    if (open) {
      if (timer.current !== null) {
        window.clearTimeout(timer.current)
        timer.current = null
      }
      setClosing(false)
      setMounted(true)
    } else if (mounted) {
      setClosing(true)
      timer.current = window.setTimeout(() => {
        setMounted(false)
        setClosing(false)
        timer.current = null
      }, dur)
    }
    return () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current)
        timer.current = null
      }
    }
  }, [open, mounted, dur])

  return { mounted, closing }
}
