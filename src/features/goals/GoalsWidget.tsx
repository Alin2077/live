import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useGoals, progressOf } from './store'
import { useHabits } from '@/features/habits/store'
import { useTasks } from '@/features/tasks/store'
import { deadlineText } from './periodUtils'

/** 首页卡片：进行中目标的进度速览 */
export function GoalsWidget() {
  const navigate = useNavigate()
  const { goals, keyResults, load } = useGoals()
  const habits = useHabits()
  const tasks = useTasks()

  useEffect(() => {
    void load()
    void habits.load()
    void tasks.load()
  }, [load, habits.load, tasks.load])

  const active = goals.filter((g) => g.status === 'active')
  const avg = active.length
    ? active.reduce((sum, g) => sum + progressOf(g, keyResults, habits.logs, tasks.tasks).percent, 0) / active.length
    : 0

  return (
    <div className="goals-widget">
      <div className="goals-widget-summary">
        <span>进行中 {active.length} 个目标</span>
        <strong>{Math.round(avg * 100)}%</strong>
      </div>
      {active.length === 0 ? (
        <div className="goals-widget-empty">还没有目标，定一个方向吧</div>
      ) : (
        <div className="goals-widget-list">
          {active.slice(0, 3).map((g) => {
            const p = progressOf(g, keyResults, habits.logs, tasks.tasks)
            return (
              <button key={g.id} className="goals-widget-row" onClick={() => navigate(`/goals?focus=${g.id}`)}>
                <span className="goals-widget-dot" style={{ background: g.color }} />
                <span className="goals-widget-name">{g.title}</span>
                <span className="goals-widget-deadline">{deadlineText(g)}</span>
                <span className="goals-widget-pct">{Math.round(p.percent * 100)}%</span>
                <span className="goals-widget-track"><span style={{ width: `${p.percent * 100}%`, background: g.color }} /></span>
              </button>
            )
          })}
        </div>
      )}
      <button className="cal-widget-link" onClick={() => navigate('/goals')}>
        查看全部目标 <ArrowRight size={13} />
      </button>
    </div>
  )
}
