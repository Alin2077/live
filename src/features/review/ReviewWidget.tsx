import { useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, ListChecks, Flame, Wallet } from 'lucide-react'
import { useTasks } from '@/features/tasks/store'
import { useHabits } from '@/features/habits/store'
import { useLedger, money } from '@/features/ledger/store'
import { currentKey, periodOf } from './periodUtils'
import { buildReview } from './aggregate'

/** 首页卡片：本周概览 */
export function ReviewWidget() {
  const navigate = useNavigate()
  const tasks = useTasks()
  const habits = useHabits()
  const ledger = useLedger()

  useEffect(() => {
    void tasks.load()
    void habits.load()
    void ledger.load()
  }, [tasks.load, habits.load, ledger.load])

  const data = useMemo(
    () => buildReview(periodOf('week', currentKey('week')), tasks.tasks, [], habits.habits, habits.logs, [], ledger.entries),
    [tasks.tasks, habits.habits, habits.logs, ledger.entries],
  )

  const met = data.habitStats.filter((h) => !h.archived && h.count >= h.target).length
  const active = data.habitStats.filter((h) => !h.archived).length

  return (
    <div className="review-widget">
      <div className="review-widget-grid">
        <div className="review-widget-stat">
          <span className="review-widget-label"><ListChecks size={12} /> 本周完成</span>
          <span className="review-widget-value">{data.tasksDone.length}<em>个任务</em></span>
        </div>
        <div className="review-widget-stat">
          <span className="review-widget-label"><Flame size={12} /> 本周打卡</span>
          <span className="review-widget-value">{data.checkins}<em>次</em></span>
        </div>
        <div className="review-widget-stat">
          <span className="review-widget-label"><Wallet size={12} /> 本周支出</span>
          <span className="review-widget-value">{money(data.ledger.expense)}</span>
        </div>
      </div>
      <div className="review-widget-foot">
        {active > 0 ? `${met}/${active} 个习惯达到本周目标` : '还没有进行中的习惯'}
      </div>
      <button className="cal-widget-link" onClick={() => navigate('/review')}>
        查看完整复盘 <ArrowRight size={13} />
      </button>
    </div>
  )
}
