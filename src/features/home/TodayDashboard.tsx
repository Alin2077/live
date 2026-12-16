import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CalendarDays, Check, ListChecks, Flame, PenLine, Plus, ArrowRight, Wallet,
} from 'lucide-react'
import { useEvents } from '@/features/calendar/store'
import { dateKey, formatTime, timeRange, repeatsOn } from '@/features/calendar/dateUtils'
import { useTasks } from '@/features/tasks/store'
import { useHabits } from '@/features/habits/store'
import { useNotes } from '@/features/notes/store'
import { useLedger, money, monthKeyOf } from '@/features/ledger/store'
import { useBudgets, budgetOverview } from '@/features/ledger/budgets'
import { notify } from '@/system'

/**
 * 今日驾驶舱：把今天要做的、要记的都聚到一处，支持就地完成。
 * 与首页各模块 widget 互补——这里管「现在做什么」，widget 管「整体怎么样」。
 */
export function TodayDashboard() {
  const navigate = useNavigate()
  const events = useEvents()
  const tasks = useTasks()
  const habits = useHabits()
  const notes = useNotes()
  const ledger = useLedger()
  const budgets = useBudgets()
  const [quickText, setQuickText] = useState('')

  useEffect(() => {
    void events.load()
    void tasks.load()
    void habits.load()
    void notes.load()
    void ledger.load()
    void budgets.load()
  }, [events.load, tasks.load, habits.load, notes.load, ledger.load, budgets.load])

  const today = dateKey(new Date())
  const dateLabel = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date())

  const todayEvents = useMemo(() => events.events
    .filter((e) => repeatsOn(e.startAt, e.repeat, today))
    .sort((a, b) => a.startAt - b.startAt),
  [events.events, today])
  const dueTasks = tasks.tasks.filter((t) => !t.done && t.dueDate && t.dueDate <= today)
  const pendingHabits = habits.habits.filter((h) => !h.archived && !habits.isDone(h.id, today))
  const todayNotes = notes.notes.filter((n) => n.date === today)
  const todayExpense = ledger.entries
    .filter((e) => e.date === today && e.type === 'expense')
    .reduce((sum, e) => sum + e.amount, 0)
  const budget = budgetOverview(monthKeyOf(today), ledger.entries, budgets.rows)

  const pending = todayEvents.filter((e) => !e.done).length + dueTasks.length + pendingHabits.length
  const done = todayEvents.filter((e) => e.done).length
    + tasks.tasks.filter((t) => t.done && t.dueDate === today).length
    + habits.habits.filter((h) => !h.archived && habits.isDone(h.id, today)).length

  const saveQuick = async () => {
    const text = quickText.trim()
    if (!text) return
    await notes.add({ title: '', content: text, date: today })
    setQuickText('')
    notify.success('已记下')
  }

  return (
    <section className="today-dash">
      <div className="today-head">
        <div>
          <h2>今天</h2>
          <span className="today-date">{dateLabel} · 已完成 {done} / {done + pending} 项</span>
        </div>
        <div className="today-head-stats">
          <span><Wallet size={13} /> 今日支出 {money(todayExpense)}</span>
          <span><PenLine size={13} /> {todayNotes.length} 条速记</span>
          {budget.total && !budget.total.over && (
            <span className={budget.remaining !== null && budget.remaining < 200 ? 'near' : ''}>
              预算余 {money(budget.remaining ?? 0)}
            </span>
          )}
        </div>
      </div>

      <div className="today-columns">
        <div className="today-timeline">
          <h3><CalendarDays size={14} /> 时间轴</h3>
          {todayEvents.length === 0 ? (
            <div className="today-empty">今天没有日程，享受空白也是安排</div>
          ) : (
            <div className="today-event-list">
              {todayEvents.map((e) => (
                <div key={e.id} className={`today-event ${e.done ? 'done' : ''}`}>
                  <span className="today-event-time">{e.allDay ? '全天' : formatTime(e.startAt)}</span>
                  <button className="today-check" onClick={() => void events.toggleDone(e.id)} aria-label="切换完成">
                    {e.done && <Check size={12} strokeWidth={2.5} />}
                  </button>
                  <div className="today-event-main">
                    <span className="today-event-title">{e.title}</span>
                    <span className="today-event-sub">
                      {e.allDay ? '全天安排' : timeRange(e.startAt, e.endAt, false)}
                      {e.location ? ` · ${e.location}` : ''}
                      {e.sourceTaskId ? ' · 来自任务' : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
          <button className="today-more" onClick={() => navigate('/calendar')}>
            打开日历 <ArrowRight size={12} />
          </button>
        </div>

        <div className="today-side">
          <section className="today-block">
            <h3><ListChecks size={14} /> 今天要做 <em>{dueTasks.length}</em></h3>
            {dueTasks.length === 0 ? (
              <div className="today-empty small">没有到期或逾期的任务</div>
            ) : (
              <div className="today-chip-list">
                {dueTasks.slice(0, 5).map((t) => (
                  <button key={t.id} className="today-chip" onClick={() => void tasks.toggle(t.id)} title="点击完成">
                    <Check size={11} /> {t.title}
                    {t.dueDate && t.dueDate < today && <span className="today-chip-late">逾期</span>}
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="today-block">
            <h3><Flame size={14} /> 待打卡 <em>{pendingHabits.length}</em></h3>
            {pendingHabits.length === 0 ? (
              <div className="today-empty small">今天的习惯都打卡了</div>
            ) : (
              <div className="today-chip-list">
                {pendingHabits.map((h) => (
                  <button
                    key={h.id}
                    className="today-chip"
                    onClick={() => void habits.toggle(h.id, today)}
                    title="点击打卡"
                  >
                    <span className="today-chip-dot" style={{ background: h.color }} />
                    {h.name}
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="today-block today-quick">
            <h3><PenLine size={14} /> 随手记一笔</h3>
            <div className="today-quick-row">
              <input
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void saveQuick() }}
                placeholder="记下此刻，回车保存"
              />
              <button onClick={() => void saveQuick()} aria-label="保存速记"><Plus size={14} /></button>
            </div>
            <button className="today-more" onClick={() => navigate('/ledger?new=1')}>
              记一笔账 <ArrowRight size={12} />
            </button>
          </section>
        </div>
      </div>
    </section>
  )
}
