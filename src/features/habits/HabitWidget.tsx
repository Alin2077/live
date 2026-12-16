import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Check, Flame } from 'lucide-react'
import { useHabits } from './store'
import { dateKey } from '@/features/calendar/dateUtils'

/** 首页卡片：今日待打卡习惯速览 */
export function HabitWidget() {
  const { habits, load, toggle, isDone, streak } = useHabits()
  const navigate = useNavigate()
  const today = dateKey(new Date())

  useEffect(() => {
    void load()
  }, [load])

  const active = habits.filter((h) => !h.archived)
  const pending = active.filter((h) => !isDone(h.id, today))
  const doneCount = active.length - pending.length

  return (
    <div className="habit-widget">
      {active.length === 0 ? (
        <div className="quick-empty">还没有习惯，去「习惯打卡」创建第一个</div>
      ) : pending.length === 0 ? (
        <div className="habit-widget-all-done">
          <Check size={16} /> 今天的 {active.length} 个习惯都打卡了
        </div>
      ) : (
        <div className="quick-list">
          {pending.slice(0, 4).map((h) => {
            const info = streak(h.id)
            return (
              <button key={h.id} className="quick-row" onClick={() => void toggle(h.id, today)}>
                <span className="habit-widget-dot" style={{ background: h.color }} />
                <span className="habit-widget-name">{h.name}</span>
                {info.current > 0 && <span className="habit-widget-streak"><Flame size={11} /> {info.current}</span>}
                <span className="habit-widget-check"><Check size={12} /></span>
              </button>
            )
          })}
        </div>
      )}
      <button className="cal-widget-link" onClick={() => navigate('/habits')}>
        {doneCount}/{active.length} 已完成 · 查看全部 <ArrowRight size={13} />
      </button>
    </div>
  )
}
