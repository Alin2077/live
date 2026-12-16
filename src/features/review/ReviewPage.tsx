import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ChevronLeft, ChevronRight, ListChecks, CalendarDays, Flame,
  Wallet, NotebookPen, PenLine, Sparkles,
} from 'lucide-react'
import { useTasks } from '@/features/tasks/store'
import { useEvents } from '@/features/calendar/store'
import { useHabits } from '@/features/habits/store'
import { useNotes } from '@/features/notes/store'
import { useLedger, categoryDef, money } from '@/features/ledger/store'
import { useBudgets } from '@/features/ledger/budgets'
import { dateKey } from '@/features/calendar/dateUtils'
import { periodOf, currentKey, shiftKey, periodLabel, dayTick, type PeriodKind } from './periodUtils'
import { buildReview } from './aggregate'
import { noteDeepLink, reviewNoteTitle } from '@/system'

export function ReviewPage() {
  const navigate = useNavigate()
  const tasks = useTasks()
  const events = useEvents()
  const habits = useHabits()
  const notes = useNotes()
  const ledger = useLedger()
  const budgets = useBudgets()

  const [kind, setKind] = useState<PeriodKind>('week')
  const [weekKey, setWeekKey] = useState(() => currentKey('week'))
  const [monthKey, setMonthKey] = useState(() => currentKey('month'))

  useEffect(() => {
    void tasks.load()
    void events.load()
    void habits.load()
    void notes.load()
    void ledger.load()
    void budgets.load()
  }, [tasks.load, events.load, habits.load, notes.load, ledger.load, budgets.load])

  const key = kind === 'week' ? weekKey : monthKey
  const period = useMemo(() => periodOf(kind, key), [kind, key])
  const data = useMemo(
    () => buildReview(period, tasks.tasks, events.events, habits.habits, habits.logs, notes.notes, ledger.entries, budgets.rows),
    [period, tasks.tasks, events.events, habits.habits, habits.logs, notes.notes, ledger.entries, budgets.rows],
  )

  const today = dateKey(new Date())
  const isCurrent = key === currentKey(kind)
  const label = periodLabel(period)

  const shift = (delta: number) => {
    const next = shiftKey(kind, key, delta)
    if (kind === 'week') setWeekKey(next)
    else setMonthKey(next)
  }

  const maxDay = Math.max(1, ...data.days.map((d) => Math.max(d.tasks, d.checkins)))
  const createdDone = data.tasksCreated.filter((t) => t.done).length
  const activeHabits = data.habitStats.filter((h) => !h.archived)
  const metHabits = activeHabits.filter((h) => h.count >= h.target).length
  const topMood = data.moods[0]

  return (
    <div className="page review-page">
      <div className="page-head">
        <div>
          <h2>周期复盘</h2>
          <p>回头看一看，才知道接下来往哪走</p>
        </div>
        <button className="btn-primary review-write-btn" onClick={() => navigate(noteDeepLink(reviewNoteTitle(label)))}>
          <PenLine size={15} /> 写本期复盘
        </button>
      </div>

      <div className="review-toolbar">
        <div className="review-kind-switch">
          <button className={kind === 'week' ? 'active' : ''} onClick={() => setKind('week')}>按周</button>
          <button className={kind === 'month' ? 'active' : ''} onClick={() => setKind('month')}>按月</button>
        </div>
        <div className="review-nav">
          <button className="cal-nav-btn" onClick={() => shift(-1)} aria-label="上一期"><ChevronLeft size={16} /></button>
          <span className="review-period-title">{label}</span>
          <button className="cal-nav-btn" onClick={() => shift(1)} aria-label="下一期"><ChevronRight size={16} /></button>
          {!isCurrent && (
            <button className="cal-today-btn" onClick={() => (kind === 'week' ? setWeekKey(currentKey('week')) : setMonthKey(currentKey('month')))}>
              {kind === 'week' ? '回到本周' : '回到本月'}
            </button>
          )}
        </div>
      </div>

      {data.empty ? (
        <div className="empty-inline review-empty">
          <Sparkles size={22} strokeWidth={1.5} />
          {isCurrent ? '这一期还没有记录，去任务、习惯、记账或笔记里留下点什么' : '这一期没有任何记录'}
        </div>
      ) : (
        <>
          <section className="review-card review-highlights">
            <h3 className="review-side-title">本期亮点</h3>
            <ul className="review-highlight-list">
              {data.highlights.map((h) => <li key={h}>{h}</li>)}
            </ul>
          </section>

          <div className="review-metrics">
            <div className="review-metric">
              <span className="review-metric-label"><ListChecks size={14} /> 完成任务</span>
              <span className="review-metric-value">{data.tasksDone.length}</span>
              <span className="review-metric-sub">
                {data.tasksCreated.length > 0 ? `新增 ${data.tasksCreated.length} 个，完成 ${createdDone} 个` : '本期没有新增任务'}
              </span>
            </div>
            <div className="review-metric">
              <span className="review-metric-label"><CalendarDays size={14} /> 日程</span>
              <span className="review-metric-value">{data.eventsTotal}</span>
              <span className="review-metric-sub">已完成 {data.eventsDone} 项</span>
            </div>
            <div className="review-metric">
              <span className="review-metric-label"><Flame size={14} /> 打卡</span>
              <span className="review-metric-value">{data.checkins}<em>次</em></span>
              <span className="review-metric-sub">{activeHabits.length > 0 ? `${metHabits}/${activeHabits.length} 个习惯达标` : '没有进行中的习惯'}</span>
            </div>
            <div className="review-metric">
              <span className="review-metric-label"><Wallet size={14} /> 支出</span>
              <span className="review-metric-value">{money(data.ledger.expense)}</span>
              <span className="review-metric-sub">收入 {money(data.ledger.income)}</span>
            </div>
            <div className="review-metric">
              <span className="review-metric-label"><NotebookPen size={14} /> 笔记</span>
              <span className="review-metric-value">{data.notes.length}<em>篇</em></span>
              <span className="review-metric-sub">{topMood ? `心情 ${topMood.mood} 居多` : '没有记录心情'}</span>
            </div>
          </div>

          <section className="review-card">
            <div className="review-card-head">
              <h3 className="review-side-title">每日节奏</h3>
              <div className="review-legend">
                <span><i className="review-swatch tasks" />完成任务</span>
                <span><i className="review-swatch checkins" />打卡次数</span>
              </div>
            </div>
            <div className={`review-chart ${kind}`}>
              {data.days.map((d) => (
                <div key={d.date} className="review-col" title={`${d.date}：完成 ${d.tasks} 个任务，打卡 ${d.checkins} 次`}>
                  <div className="review-bars">
                    {d.tasks > 0 && <i className="review-bar tasks" style={{ height: `${(d.tasks / maxDay) * 100}%` }} />}
                    {d.checkins > 0 && <i className="review-bar checkins" style={{ height: `${(d.checkins / maxDay) * 100}%` }} />}
                  </div>
                  <span className={`review-tick ${d.date === today ? 'today' : ''} ${d.date > today ? 'future' : ''}`}>{dayTick(d.date, kind)}</span>
                </div>
              ))}
            </div>
          </section>

          <div className="review-two-col">
            <section className="review-card">
              <h3 className="review-side-title">习惯达成</h3>
              {data.habitStats.length === 0 ? (
                <div className="review-side-empty">还没有习惯</div>
              ) : (
                <div className="review-bars-list">
                  {data.habitStats.map((h) => {
                    const pct = Math.min(100, Math.round((h.count / h.target) * 100))
                    return (
                      <div key={h.id} className={`review-habit-row ${h.archived ? 'archived' : ''}`}>
                        <span className="review-habit-name" title={h.archived ? '已归档' : undefined}>{h.name}</span>
                        <div className="review-habit-track">
                          <div className="review-habit-fill" style={{ width: `${pct}%`, background: h.color }} />
                        </div>
                        <span className="review-habit-num">{h.count}/{h.target}</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            <section className="review-card">
              <h3 className="review-side-title">支出分类</h3>
              {data.ledger.byCategory.length === 0 ? (
                <div className="review-side-empty">本期没有支出</div>
              ) : (
                <div className="ledger-bars">
                  {data.ledger.byCategory.slice(0, 6).map(({ id, amount }) => {
                    const cat = categoryDef(id, 'expense')
                    const share = Math.round((amount / data.ledger.expense) * 100)
                    return (
                      <div key={id} className="ledger-bar-row">
                        <span className="ledger-bar-name" style={{ color: cat.color }}>{cat.name}</span>
                        <div className="ledger-bar-track">
                          <div className="ledger-bar-fill" style={{ width: `${(amount / data.ledger.byCategory[0].amount) * 100}%`, background: cat.color }} />
                        </div>
                        <span className="ledger-bar-amount">{money(amount)}</span>
                        <span className="ledger-bar-share">{share}%</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          </div>

          <div className="review-two-col">
            <section className="review-card">
              <h3 className="review-side-title">本期完成的任务</h3>
              {data.tasksDone.length === 0 ? (
                <div className="review-side-empty">本期没有完成的任务</div>
              ) : (
                <ul className="review-list">
                  {data.tasksDone.slice(0, 8).map((t) => (
                    <li key={t.id}><span className="review-list-check">✓</span>{t.title}</li>
                  ))}
                </ul>
              )}
              {data.tasksOverdue.length > 0 && (
                <div className="review-overdue">另有 {data.tasksOverdue.length} 个任务已过期未完成</div>
              )}
            </section>

            <section className="review-card">
              <h3 className="review-side-title">心情与笔记</h3>
              {data.notes.length === 0 ? (
                <div className="review-side-empty">本期没有写笔记</div>
              ) : (
                <>
                  {data.moods.length > 0 && (
                    <div className="review-mood-cloud">
                      {data.moods.map((m) => (
                        <span key={m.mood} className="review-mood" title={`${m.count} 次`}>{m.mood}<em>{m.count}</em></span>
                      ))}
                    </div>
                  )}
                  <ul className="review-list">
                    {data.notes.slice(0, 6).map((n) => (
                      <li key={n.id}>
                        <button className="review-list-link" onClick={() => navigate(`/notes?focus=${n.id}`)}>
                          {n.mood && <span>{n.mood}</span>}
                          <span className="review-list-text">{n.title || n.content.split('\n')[0] || '空笔记'}</span>
                          <span className="review-list-date">{n.date.slice(5).replace('-', '/')}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}
