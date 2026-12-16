import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Plus, Trash2, Tag, BellRing, CalendarPlus, CalendarDays, Target, X } from 'lucide-react'
import { useTasks } from './store'
import { useGoals } from '@/features/goals/store'
import { dateKey } from '@/features/calendar/dateUtils'
import { useTags } from '@/system/tags'
import { useScheduleStore } from '@/system/scheduler'
import { notify, scheduleTask } from '@/system'
import type { TaskRow } from '@/data/db'

export function TaskPage() {
  const { tasks, load, add, update, toggle, remove } = useTasks()
  const tags = useTags()
  const schedules = useScheduleStore()
  const goals = useGoals()
  const navigate = useNavigate()
  const [draft, setDraft] = useState('')
  const [filterTagId, setFilterTagId] = useState<string | null>(null)
  const [taggingId, setTaggingId] = useState<string | null>(null)
  const [remindId, setRemindId] = useState<string | null>(null)
  const [remindWhen, setRemindWhen] = useState('')
  const [goalPickerId, setGoalPickerId] = useState<string | null>(null)

  useEffect(() => {
    void load()
    void tags.load()
    void schedules.load()
    void goals.load()
  }, [load, tags.load, schedules.load, goals.load])

  const putOnCalendar = async (task: TaskRow) => {
    if (task.eventId) {
      const taskDate = task.dueDate ?? dateKey(new Date())
      navigate(`/calendar?date=${taskDate}`)
      return
    }
    const event = await scheduleTask(task)
    notify.success('已排入日程', `${dateKey(new Date(event.startAt))} 09:00 · 完成状态会双向同步`)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!draft.trim()) return
    await add(draft)
    setDraft('')
  }

  // 按标签筛选：tagId -> 已打标该标签的任务 id 集合
  const filtered = useMemo(() => {
    if (!filterTagId) return tasks
    const ids = new Set(
      tags.links
        .filter((l) => l.table === 'tasks' && l.tagId === filterTagId)
        .map((l) => l.entityId),
    )
    return tasks.filter((t) => ids.has(t.id))
  }, [tasks, tags.links, filterTagId])

  const active = tasks.filter((t) => !t.done)
  const activeFilter = tags.tags.find((t) => t.id === filterTagId)

  const setReminder = async (taskId: string) => {
    if (!remindWhen) return
    const dueAt = new Date(remindWhen).getTime()
    if (Number.isNaN(dueAt)) return
    const task = tasks.find((t) => t.id === taskId)
    await schedules.add({
      title: `任务提醒：${task?.title ?? ''}`,
      message: '该任务设置的提醒时间到了',
      dueAt,
      source: { module: 'tasks', entityId: taskId },
    })
    setRemindId(null)
    setRemindWhen('')
    notify.success('提醒已设置')
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>任务</h2>
          <p>把要做的事记下来，专注完成当下</p>
        </div>
        <div className="stat-chip">{active.length} 项待办</div>
      </div>

      <form className="add-bar" onSubmit={submit}>
        <Plus size={18} strokeWidth={1.9} />
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="添加一个任务，回车确认…"
          autoFocus
        />
        <button type="submit" className="btn-primary">添加</button>
      </form>

      {/* 标签筛选条 */}
      {tags.tags.length > 0 && (
        <div className="task-tag-filter">
          <span className="filter-label">筛选：</span>
          <button
            className={`filter-chip ${filterTagId === null ? 'active' : ''}`}
            onClick={() => setFilterTagId(null)}
          >全部</button>
          {tags.tags.map((tag) => (
            <button
              key={tag.id}
              className={`filter-chip ${filterTagId === tag.id ? 'active' : ''}`}
              onClick={() => setFilterTagId(filterTagId === tag.id ? null : tag.id)}
            >
              <span className="tag-dot" style={{ background: tag.color }} />
              {tag.name}
            </button>
          ))}
        </div>
      )}

      <div className="task-list">
        {filtered.length === 0 && (
          <div className="empty-inline">
            {filterTagId ? `没有带「${activeFilter?.name ?? ''}」标签的任务` : '还没有任务，从上面添加第一条吧'}
          </div>
        )}
        {filtered.map((task) => {
          const taskTags = tags.links
            .filter((l) => l.table === 'tasks' && l.entityId === task.id)
            .map((l) => tags.tags.find((t) => t.id === l.tagId))
            .filter((t): t is NonNullable<typeof t> => Boolean(t))
          return (
            <div key={task.id} className={`task-row-wrap ${task.done ? 'done' : ''}`}>
              <div className="task-row">
                <button className="task-check" onClick={() => void toggle(task.id)} aria-label="切换完成">
                  {task.done && <Check size={14} strokeWidth={2.4} />}
                </button>
                <span className="task-title">{task.title}</span>
                <div className="task-tags">
                  {taskTags.map((tag) => (
                    <span key={tag.id} className="task-tag" style={{ borderColor: tag.color, color: tag.color }}>
                      {tag.name}
                    </span>
                  ))}
                  {task.eventId && <span className="task-link"><CalendarDays size={11} /> 已排期</span>}
                  {task.goalId && (
                    <span className="task-link" style={{ color: goals.goals.find((g) => g.id === task.goalId)?.color }}>
                      <Target size={11} /> {goals.goals.find((g) => g.id === task.goalId)?.title ?? '目标'}
                    </span>
                  )}
                </div>
                <button
                  className={`task-tool link-entry ${task.eventId ? 'linked' : ''}`}
                  onClick={() => void putOnCalendar(task)}
                  aria-label={task.eventId ? '查看排入的日程' : '排入日程'}
                  title={task.eventId ? '查看排入的日程' : '排入日程（09:00）'}
                ><CalendarPlus size={15} strokeWidth={1.7} /></button>
                <button
                  className={`task-tool link-entry ${goalPickerId === task.id ? 'active' : ''}`}
                  onClick={() => { setGoalPickerId(goalPickerId === task.id ? null : task.id); setTaggingId(null); setRemindId(null) }}
                  aria-label="关联目标"
                  title="关联目标"
                ><Target size={15} strokeWidth={1.7} /></button>
                <button
                  className={`task-tool ${taggingId === task.id ? 'active' : ''}`}
                  onClick={() => { setTaggingId(taggingId === task.id ? null : task.id); setRemindId(null) }}
                  aria-label="打标签"
                  title="打标签"
                ><Tag size={15} strokeWidth={1.7} /></button>
                <button
                  className={`task-tool ${remindId === task.id ? 'active' : ''}`}
                  onClick={() => { setRemindId(remindId === task.id ? null : task.id); setTaggingId(null) }}
                  aria-label="设置提醒"
                  title="设置提醒"
                ><BellRing size={15} strokeWidth={1.7} /></button>
                <button className="task-del" onClick={() => void remove(task.id)} aria-label="删除">
                  <Trash2 size={15} strokeWidth={1.7} />
                </button>
              </div>

              {taggingId === task.id && (
                <div className="task-popover">
                  {tags.tags.length === 0 && <span className="popover-hint">先在设置 → 标签里创建标签</span>}
                  {tags.tags.map((tag) => {
                    const on = taskTags.some((t) => t.id === tag.id)
                    return (
                      <button
                        key={tag.id}
                        className={`popover-tag ${on ? 'active' : ''}`}
                        onClick={() => {
                          if (on) void tags.untagEntity('tasks', task.id, tag.id)
                          else void tags.tagEntity('tasks', task.id, tag.id)
                        }}
                      >
                        <span className="tag-dot" style={{ background: tag.color }} />
                        {tag.name}
                        {on && <Check size={12} />}
                      </button>
                    )
                  })}
                  <button className="popover-close" onClick={() => setTaggingId(null)}><X size={13} /></button>
                </div>
              )}

              {goalPickerId === task.id && (
                <div className="task-popover">
                  <span className="popover-hint">挂到目标：</span>
                  {goals.goals.length === 0 && <span className="popover-hint">还没有目标，先去「目标 / OKR」创建</span>}
                  {goals.goals.map((goal) => (
                    <button
                      key={goal.id}
                      className={`popover-tag ${task.goalId === goal.id ? 'active' : ''}`}
                      onClick={() => {
                        void update(task.id, { goalId: task.goalId === goal.id ? undefined : goal.id })
                        setGoalPickerId(null)
                      }}
                    >
                      <span className="tag-dot" style={{ background: goal.color }} />
                      {goal.title}
                      {task.goalId === goal.id && <Check size={12} />}
                    </button>
                  ))}
                  <button className="popover-close" onClick={() => setGoalPickerId(null)}><X size={13} /></button>
                </div>
              )}

              {remindId === task.id && (
                <div className="task-popover">
                  <span className="popover-hint">提醒时间：</span>
                  <input
                    type="datetime-local"
                    className="schedule-input"
                    value={remindWhen}
                    onChange={(e) => setRemindWhen(e.target.value)}
                  />
                  <button className="demo-btn" onClick={() => void setReminder(task.id)}>设置</button>
                  <button className="popover-close" onClick={() => setRemindId(null)}><X size={13} /></button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
