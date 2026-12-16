import { useMemo } from 'react'
import { dateKey, fromDateKey, weekdays, weekdayIndex } from '@/features/calendar/dateUtils'

interface HeatmapProps {
  habitId: string
  isDone: (habitId: string, date: string) => boolean
  color: string
  weeks?: number
}

/**
 * 近 N 周打卡热力图：列 = 周，行 = 周一到周日。
 * 从 N 周前的周一开始，保证每列完整。
 */
export function Heatmap({ habitId, isDone, color, weeks = 8 }: HeatmapProps) {
  const grid = useMemo(() => {
    const today = fromDateKey(dateKey(new Date()))
    const dayMs = 24 * 60 * 60 * 1000
    // 回到本周的第一天（跟随「一周起始日」偏好）
    const thisWeekFirst = today.getTime() - weekdayIndex(today) * dayMs
    const start = thisWeekFirst - (weeks - 1) * 7 * dayMs
    const cells: { key: string; future: boolean; done: boolean }[] = []
    for (let i = 0; i < weeks * 7; i++) {
      const d = new Date(start + i * dayMs)
      const key = dateKey(d)
      cells.push({ key, future: d.getTime() > today.getTime(), done: isDone(habitId, key) })
    }
    return cells
  }, [habitId, isDone, weeks])

  return (
    <div className="heatmap">
      <div className="heatmap-days">
        {weekdays().map((w) => <span key={w}>{w}</span>)}
      </div>
      <div className="heatmap-grid" style={{ gridTemplateColumns: `repeat(${weeks}, var(--heat-cell))` }}>
        {grid.map((cell) => (
          <span
            key={cell.key}
            className={`heat-cell ${cell.done ? 'done' : ''} ${cell.future ? 'future' : ''}`}
            style={cell.done ? { background: color, borderColor: color } : undefined}
            title={cell.key}
          />
        ))}
      </div>
      <span className="heatmap-note">近 {weeks} 周 · 打卡 {grid.filter((c) => c.done).length} 次</span>
    </div>
  )
}
