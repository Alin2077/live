import { useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useEvents } from './store'
import { dateKey, formatTime, repeatsOn } from './dateUtils'

/** 首页卡片：今日日程速览 */
export function CalendarWidget() {
  const { events, load } = useEvents()
  const navigate = useNavigate()
  const today = dateKey(new Date())

  useEffect(() => {
    void load()
  }, [load])

  const todayEvents = useMemo(
    () => events
      .filter((e) => repeatsOn(e.startAt, e.repeat, today))
      .sort((a, b) => a.startAt - b.startAt)
      .slice(0, 4),
    [events, today],
  )

  return (
    <div className="cal-widget">
      {todayEvents.length === 0 ? (
        <div className="quick-empty">今天没有安排，空白处也是生活的一部分</div>
      ) : (
        <div className="quick-list">
          {todayEvents.map((e) => (
            <button
              key={e.id}
              className="quick-row cal-widget-row"
              onClick={() => navigate(`/calendar?date=${today}&focus=${e.id}`)}
            >
              <span className="cal-widget-time">{e.allDay ? '全天' : formatTime(e.startAt)}</span>
              <span className="cal-widget-title">{e.title}</span>
            </button>
          ))}
        </div>
      )}
      <button className="cal-widget-link" onClick={() => navigate(`/calendar?date=${today}`)}>
        查看日历 <ArrowRight size={13} />
      </button>
    </div>
  )
}
