import { useEffect, useMemo, useState } from 'react'
import { Modal } from '@/core/shell/Modal'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  CalendarDays, ChevronLeft, ChevronRight, Plus, MapPin, StickyNote, Repeat2,
  Check, Trash2, Tag, X, Edit3, NotebookPen, CheckSquare,
} from 'lucide-react'
import type { EventRow } from '@/data/db'
import { useEvents, type EventInput } from './store'
import {
  weekdays, dateKey, fromDateKey, monthGrid, formatDate, timeRange,
  buildEventTimes, toTimeInput, toDateTimeLocal, repeatsOn, type RepeatRule,
} from './dateUtils'
import { useTags } from '@/system/tags'
import { useScheduleStore } from '@/system/scheduler'
import { notify, confirmDialog, usePrefs, noteDeepLink } from '@/system'

const REPEAT_LABEL: Record<RepeatRule, string> = {
  none: '不重复', daily: '每天', weekly: '每周', monthly: '每月',
}

interface FormState {
  title: string
  key: string
  allDay: boolean
  startTime: string
  endTime: string
  location: string
  note: string
  repeat: RepeatRule
}

function emptyForm(key: string): FormState {
  return {
    title: '', key, allDay: false,
    startTime: '09:00', endTime: '10:00',
    location: '', note: '', repeat: 'none',
  }
}

export function CalendarPage() {
  const { events, load, add, update, remove, toggleDone } = useEvents()
  const tags = useTags()
  const schedules = useScheduleStore()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()

  const today = dateKey(new Date())
  const focusDate = params.get('date') && /^\d{4}-\d{2}-\d{2}$/.test(params.get('date')!)
    ? params.get('date')!
    : today
  const focus = params.get('focus')
  const initial = fromDateKey(focusDate)
  const [cursor, setCursor] = useState({ year: initial.getFullYear(), month: initial.getMonth() })

  const [form, setForm] = useState<FormState | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [remindId, setRemindId] = useState<string | null>(null)
  const [remindWhen, setRemindWhen] = useState('')
  const [taggingId, setTaggingId] = useState<string | null>(null)

  useEffect(() => {
    void load()
    void tags.load()
    void schedules.load()
  }, [load, tags.load, schedules.load])

  // 深链 ?focus= 时，若事件存在则跳到它所在月份并高亮日期
  useEffect(() => {
    if (!focus || !events.length) return
    const event = events.find((e) => e.id === focus)
    if (!event) return
    const d = new Date(event.startAt)
    setCursor({ year: d.getFullYear(), month: d.getMonth() })
    setParams({ date: dateKey(d), focus }, { replace: true })
  }, [focus, events, setParams])

  const cells = useMemo(
    () => monthGrid(cursor.year, cursor.month),
    [cursor.year, cursor.month],
  )

  /** 判断某事件在指定日期（含重复）是否展示 */
  const eventOn = (event: EventRow, key: string) =>
    repeatsOn(event.startAt, event.repeat, key)

  // 当日日程：一次性按开始日，重复按规则展开；按时间排序
  const dayEvents = useMemo(() => {
    return events
      .filter((e) => eventOn(e, focusDate))
      .sort((a, b) => {
        if (a.allDay !== b.allDay) return a.allDay ? -1 : 1
        return a.startAt - b.startAt
      })
  }, [events, focusDate])

  /** 某天显示的事件摘要（最多 2 条 + 更多提示） */
  const eventsForCell = (key: string) =>
    events.filter((e) => eventOn(e, key)).slice(0, 3)

  const openNew = (key: string) => {
    setEditingId(null)
    setForm(emptyForm(key))
  }

  const openEdit = (event: EventRow) => {
    const key = dateKey(new Date(event.startAt))
    setEditingId(event.id)
    setForm({
      title: event.title,
      key,
      allDay: event.allDay,
      startTime: toTimeInput(event.startAt),
      endTime: toTimeInput(event.endAt),
      location: event.location ?? '',
      note: event.note ?? '',
      repeat: event.repeat,
    })
  }

  const saveForm = async () => {
    if (!form) return
    if (!form.title.trim()) {
      notify.warning('请填写日程标题')
      return
    }
    const { startAt, endAt } = buildEventTimes(
      form.key, form.allDay, form.startTime, form.endTime,
    )
    const payload: EventInput = {
      title: form.title.trim(), startAt, endAt, allDay: form.allDay,
      location: form.location, note: form.note, repeat: form.repeat,
    }
    if (editingId) {
      await update(editingId, payload)
      notify.success('日程已更新')
    } else {
      await add(payload)
      notify.success('日程已添加')
    }
    const d = fromDateKey(form.key)
    setCursor({ year: d.getFullYear(), month: d.getMonth() })
    setParams({ date: form.key }, { replace: true })
    setForm(null)
    setEditingId(null)
  }

  const deleteEvent = async (id: string, title: string) => {
    const ok = await confirmDialog({
      title: '删除日程',
      message: `确定删除「${title}」吗？它会先进入回收站，可随时恢复。`,
      tone: 'danger',
    })
    if (!ok) return
    await remove(id)
    notify.success('日程已移到回收站')
  }

  const setReminder = async (event: EventRow) => {
    if (!remindWhen) return
    const dueAt = new Date(remindWhen).getTime()
    if (Number.isNaN(dueAt)) return
    await schedules.add({
      title: `日程提醒：${event.title}`,
      message: '你有一条日程安排即将开始',
      dueAt,
      source: { module: 'calendar', entityId: event.id },
    })
    setRemindId(null)
    setRemindWhen('')
    notify.success('提醒已设置')
  }

  const goMonth = (delta: number) => {
    setCursor((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() }
    })
  }

  const goToday = () => {
    const now = new Date()
    setCursor({ year: now.getFullYear(), month: now.getMonth() })
    setParams({ date: today }, { replace: true })
  }

  const selectDay = (key: string, inMonth: boolean) => {
    setParams({ date: key }, { replace: true })
    if (!inMonth) {
      const d = fromDateKey(key)
      setCursor({ year: d.getFullYear(), month: d.getMonth() })
    }
  }

  const monthLabel = `${cursor.year}年 ${cursor.month + 1}月`
  const focusedDate = fromDateKey(focusDate)

  return (
    <div className="page calendar-page">
      <div className="page-head">
        <div>
          <h2>日程日历</h2>
          <p>把重要的事放进时间轴，和任务互相配合</p>
        </div>
        <div className="stat-chip">{dayEvents.length} 项安排</div>
      </div>

      <div className="calendar-layout">
        {/* 月视图 */}
        <section className="calendar-card">
          <div className="cal-toolbar">
            <div className="cal-month">{monthLabel}</div>
            <div className="cal-nav">
              <button className="cal-nav-btn" onClick={() => goMonth(-1)} aria-label="上个月"><ChevronLeft size={16} /></button>
              <button className="cal-today-btn" onClick={goToday}>今天</button>
              <button className="cal-nav-btn" onClick={() => goMonth(1)} aria-label="下个月"><ChevronRight size={16} /></button>
            </div>
          </div>
          <div className="cal-grid">
            {weekdays().map((w) => <div key={w} className="cal-weekday">{w}</div>)}
            {cells.map((cell) => {
              const dayEvents = eventsForCell(cell.key)
              return (
                <button
                  key={cell.key}
                  className={`cal-cell ${cell.inMonth ? '' : 'outside'} ${cell.isToday ? 'today' : ''} ${cell.key === focusDate ? 'selected' : ''}`}
                  onClick={() => selectDay(cell.key, cell.inMonth)}
                  title={cell.key}
                >
                  <span className="cal-daynum">{cell.day}</span>
                  <span className="cal-dots">
                    {dayEvents.map((e) => (
                      <span key={e.id} className={`cal-dot ${e.done ? 'done' : ''}`} />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="cal-legend">
            <span><i className="cal-dot" /> 有安排</span>
            <span><i className="cal-dot done" /> 已完成</span>
          </div>
        </section>

        {/* 当日日程列表 */}
        <section className="calendar-card day-card">
          <div className="day-head">
            <div>
              <div className="day-date">{formatDate(focusedDate)}</div>
              <div className="day-sub">{focusDate === today ? '今天' : '选中的日期'} · {dayEvents.length} 项安排</div>
            </div>
            <button className="btn-primary" onClick={() => openNew(focusDate)}>
              <Plus size={15} /> 新建
            </button>
          </div>

          <div className="day-list">
            {dayEvents.length === 0 && (
              <div className="empty-inline">
                <CalendarDays size={22} strokeWidth={1.5} />
                这天还没有安排，点「新建」添加一条
              </div>
            )}
            {dayEvents.map((event) => {
              const eventTags = tags.links
                .filter((l) => l.table === 'events' && l.entityId === event.id)
                .map((l) => tags.tags.find((t) => t.id === l.tagId))
                .filter((t): t is NonNullable<typeof t> => Boolean(t))
              return (
                <div key={event.id} className={`event-row ${event.done ? 'done' : ''}`}>
                  <div className="event-time">{timeRange(event.startAt, event.endAt, event.allDay)}</div>
                  <div className="event-main">
                    <div className="event-title-line">
                      <button className="event-check" onClick={() => void toggleDone(event.id)} aria-label="切换完成">
                        {event.done && <Check size={12} strokeWidth={2.5} />}
                      </button>
                      <span className="event-title">{event.title}</span>
                    </div>
                    <div className="event-meta">
                      {event.sourceTaskId && <span className="event-badge linked"><CheckSquare size={12} /> 来自任务</span>}
                      {event.repeat !== 'none' && <span className="event-badge"><Repeat2 size={12} /> {REPEAT_LABEL[event.repeat]}</span>}
                      {event.location && <span className="event-badge"><MapPin size={12} /> {event.location}</span>}
                      {event.note && <span className="event-badge" title={event.note}><StickyNote size={12} /> 备注</span>}
                      {eventTags.map((tag) => (
                        <span key={tag.id} className="event-tag" style={{ borderColor: tag.color, color: tag.color }}>{tag.name}</span>
                      ))}
                    </div>
                  </div>
                  <div className="event-tools">
                    <button className={`task-tool ${taggingId === event.id ? 'active' : ''}`} onClick={() => { setTaggingId(taggingId === event.id ? null : event.id); setRemindId(null) }} title="打标签" aria-label="打标签"><Tag size={15} /></button>
                    <button className={`task-tool ${remindId === event.id ? 'active' : ''}`} onClick={() => {
                      const opening = remindId !== event.id
                      setRemindId(opening ? event.id : null)
                      setTaggingId(null)
                      // 偏好里设了默认提前量时，打开提醒弹层就预填时间
                      const minutes = usePrefs.getState().defaultRemindMinutes
                      if (opening && !remindWhen && minutes > 0) {
                        setRemindWhen(toDateTimeLocal(event.startAt - minutes * 60 * 1000))
                      }
                    }} title="设置提醒" aria-label="设置提醒"><CalendarDays size={15} /></button>
                    <button className="task-tool" onClick={() => navigate(noteDeepLink(`${event.title} · 记录`))} title="写笔记" aria-label="写笔记"><NotebookPen size={15} /></button>
                    <button className="task-tool" onClick={() => { openEdit(event); setTaggingId(null); setRemindId(null) }} title="编辑" aria-label="编辑"><Edit3 size={15} /></button>
                    <button className="task-del" onClick={() => void deleteEvent(event.id, event.title)} aria-label="删除"><Trash2 size={15} /></button>
                  </div>

                  {taggingId === event.id && (
                    <div className="task-popover event-popover">
                      {tags.tags.length === 0 && <span className="popover-hint">先在设置 → 标签里创建标签</span>}
                      {tags.tags.map((tag) => {
                        const on = eventTags.some((t) => t.id === tag.id)
                        return (
                          <button
                            key={tag.id}
                            className={`popover-tag ${on ? 'active' : ''}`}
                            onClick={() => {
                              if (on) void tags.untagEntity('events', event.id, tag.id)
                              else void tags.tagEntity('events', event.id, tag.id)
                            }}
                          >
                            <span className="tag-dot" style={{ background: tag.color }} />
                            {tag.name}{on && <Check size={12} />}
                          </button>
                        )
                      })}
                      <button className="popover-close" onClick={() => setTaggingId(null)}><X size={13} /></button>
                    </div>
                  )}

                  {remindId === event.id && (
                    <div className="task-popover event-popover">
                      <span className="popover-hint">提醒时间：</span>
                      <input type="datetime-local" className="schedule-input" value={remindWhen} onChange={(e) => setRemindWhen(e.target.value)} />
                      <button className="demo-btn" onClick={() => void setReminder(event)}>设置</button>
                      <button className="popover-close" onClick={() => setRemindId(null)}><X size={13} /></button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      </div>

      {/* 新建 / 编辑表单 */}
      {form && (
        <Modal onClose={() => setForm(null)}>
            <div className="event-form-head">
              <h3>{editingId ? '编辑日程' : '新建日程'}</h3>
              <button className="confirm-x" onClick={() => setForm(null)} aria-label="关闭"><X size={17} /></button>
            </div>
            <label className="field">
              <span>标题</span>
              <input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="给这安排起个名字"
                autoFocus
                onKeyDown={(e) => { if (e.key === 'Enter') void saveForm() }}
              />
            </label>
            <div className="field-row">
              <label className="field">
                <span>日期</span>
                <input type="date" value={form.key} onChange={(e) => e.target.value && setForm({ ...form, key: e.target.value })} />
              </label>
              <label className="field field-check">
                <span>全天</span>
                <input type="checkbox" checked={form.allDay} onChange={(e) => setForm({ ...form, allDay: e.target.checked })} />
              </label>
            </div>
            {!form.allDay && (
              <div className="field-row">
                <label className="field">
                  <span>开始</span>
                  <input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
                </label>
                <label className="field">
                  <span>结束</span>
                  <input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
                </label>
              </div>
            )}
            <label className="field">
              <span>地点 <em>可选</em></span>
              <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="在哪里" />
            </label>
            <label className="field">
              <span>重复</span>
              <select value={form.repeat} onChange={(e) => setForm({ ...form, repeat: e.target.value as RepeatRule })}>
                {(Object.keys(REPEAT_LABEL) as RepeatRule[]).map((r) => (
                  <option key={r} value={r}>{REPEAT_LABEL[r]}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>备注 <em>可选</em></span>
              <textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="补充点细节…" rows={3} />
            </label>
            <div className="event-form-actions">
              <button className="btn-ghost" onClick={() => setForm(null)}>取消</button>
              <button className="btn-primary" onClick={() => void saveForm()}>{editingId ? '保存修改' : '添加日程'}</button>
            </div>
      </Modal>
      )}
    </div>
  )
}

