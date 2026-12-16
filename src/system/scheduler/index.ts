import { useScheduleStore } from './store'

export { useScheduleStore } from './store'
export { REPEAT_LABEL } from './types'
export type { ScheduleInput, RepeatRule } from './types'

const TICK_INTERVAL = 30_000 // 30 秒检查一次
let timer: number | null = null
let installed = false

/** 安装全局调度器：定时检查 + 页面重新可见时补检 */
export function installScheduler(): () => void {
  if (installed) return () => {}
  installed = true

  void useScheduleStore.getState().load()

  const tick = () => void useScheduleStore.getState().tick()
  timer = window.setInterval(tick, TICK_INTERVAL)

  const onVisible = () => {
    if (document.visibilityState === 'visible') tick()
  }
  document.addEventListener('visibilitychange', onVisible)
  // 启动后先检查一次，追上错过的提醒
  tick()

  return () => {
    if (timer !== null) {
      window.clearInterval(timer)
      timer = null
    }
    document.removeEventListener('visibilitychange', onVisible)
    installed = false
  }
}
