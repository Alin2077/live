import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useMilestones, occurrence, dayText } from './store'
import { dateKey } from '@/features/calendar/dateUtils'

/** 首页卡片：最近要到的日子 */
export function MilestonesWidget() {
  const { rows, load } = useMilestones()
  const navigate = useNavigate()

  useEffect(() => { void load() }, [load])

  const today = dateKey(new Date())
  const upcoming = rows
    .map((row) => ({ row, occ: occurrence(row, today) }))
    .filter((x) => !x.occ.past)
    .sort((a, b) => a.occ.days - b.occ.days)
    .slice(0, 3)

  return (
    <div className="milestones-widget">
      {upcoming.length === 0 ? (
        <div className="quick-empty">还没有要到的日子</div>
      ) : (
        <div className="milestones-widget-list">
          {upcoming.map(({ row, occ }) => (
            <button key={row.id} className="milestones-widget-row" onClick={() => navigate('/milestones')}>
              <span className="milestones-widget-days" style={{ color: row.color }}>
                {occ.days === 0 ? '今天' : occ.days}
              </span>
              <span className="milestones-widget-name">{row.title}</span>
              <span className="milestones-widget-when">{dayText(occ)}</span>
            </button>
          ))}
        </div>
      )}
      <button className="cal-widget-link" onClick={() => navigate('/milestones')}>
        查看全部日子 <ArrowRight size={13} />
      </button>
    </div>
  )
}
