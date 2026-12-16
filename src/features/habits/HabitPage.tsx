import { useEffect, useMemo, useState } from 'react'
import { Modal } from '@/core/shell/Modal'
import {
  Sparkles, Plus, Flame, Check, Trash2, Tag, Bell, X, Edit3,
  Archive, ArchiveRestore, Target,
} from 'lucide-react'
import { useHabits, HABIT_COLORS, type HabitInput } from './store'
import { Heatmap } from './Heatmap'
import { dateKey, fromDateKey, weekdays, weekdayIndex } from '@/features/calendar/dateUtils'
import type { HabitRow } from '@/data/db'
import { useTags } from '@/system/tags'
import { useScheduleStore } from '@/system/scheduler'
import { notify, confirmDialog } from '@/system'

interface FormState {
  name: string
  color: string
  icon: string
  targetPerWeek: number
  note: string
}

function emptyForm(): FormState {
  return { name: '', color: HABIT_COLORS[0], icon: 'Sparkles', targetPerWeek: 7, note: '' }
}

/** 本周的日期键，起始日跟随「一周起始日」偏好 */
function thisWeekKeys(): string[] {
  const today = fromDateKey(dateKey(new Date()))
  const dayMs = 24 * 60 * 60 * 1000
  const first = today.getTime() - weekdayIndex(today) * dayMs
  return Array.from({ length: 7 }, (_, i) => dateKey(new Date(first + i * dayMs)))
}

export function HabitPage() {
  const { habits, load, add, update, remove, toggle, isDone, streak, doneCountOn } = useHabits()
  const tags = useTags()
  const schedules = useScheduleStore()
  const today = dateKey(new Date())

  const [form, setForm] = useState<FormState | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [taggingId, setTaggingId] = useState<string | null>(null)
  const [remindId, setRemindId] = useState<string | null>(null)
  const [remindWhen, setRemindWhen] = useState('')

  useEffect(() => {
    void load()
    void tags.load()
    void schedules.load()
  }, [load, tags.load, schedules.load])

  const weekKeys = useMemo(() => thisWeekKeys(), [])
  const activeHabits = habits.filter((h) => !h.archived)
  const archivedHabits = habits.filter((h) => h.archived)
  const shown = showArchived ? archivedHabits : activeHabits
  const doneToday = doneCountOn(today)

  const openNew = () => {
    setEditingId(null)
    setForm(emptyForm())
  }
  const openEdit = (h: HabitRow) => {
    setEditingId(h.id)
    setForm({ name: h.name, color: h.color, icon: h.icon, targetPerWeek: h.targetPerWeek, note: h.note ?? '' })
  }

  const saveForm = async () => {
    if (!form) return
    if (!form.name.trim()) {
      notify.warning('请填写习惯名称')
      return
    }
    const payload: HabitInput = {
      name: form.name.trim(),
      color: form.color,
      icon: form.icon,
      targetPerWeek: form.targetPerWeek,
      note: form.note,
    }
    if (editingId) {
      await update(editingId, payload)
      notify.success('习惯已更新')
    } else {
      await add(payload)
      notify.success('习惯已创建，今天就可以开始打卡')
    }
    setForm(null)
    setEditingId(null)
  }

  const deleteHabit = async (h: HabitRow) => {
    const ok = await confirmDialog({
      title: '删除习惯',
      message: `确定删除「${h.name}」吗？所有打卡记录会一起删除，习惯本身可从回收站恢复。`,
      tone: 'danger',
    })
    if (!ok) return
    await remove(h.id)
    notify.success('习惯已删除')
  }

  const setReminder = async (habit: HabitRow) => {
    if (!remindWhen) return
    const dueAt = new Date(remindWhen).getTime()
    if (Number.isNaN(dueAt)) return
    await schedules.add({
      title: `习惯提醒：${habit.name}`,
      message: '该打卡了，坚持就是胜利',
      dueAt,
      repeat: 'daily',
      source: { module: 'habits', entityId: habit.id },
    })
    setRemindId(null)
    setRemindWhen('')
    notify.success('每日提醒已设置')
  }

  return (
    <div className="page habits-page">
      <div className="page-head">
        <div>
          <h2>习惯打卡</h2>
          <p>把想坚持的事，变成每天的日常</p>
        </div>
        <div className="stat-chip">{doneToday}/{activeHabits.length} 今日已打卡</div>
      </div>

      <div className="habits-toolbar">
        <button className="btn-primary" onClick={openNew}>
          <Plus size={15} /> 新建习惯
        </button>
        <button
          className={`habit-archive-toggle ${showArchived ? 'active' : ''}`}
          onClick={() => setShowArchived(!showArchived)}
        >
          {showArchived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
          {showArchived ? '返回进行中' : `已归档 (${archivedHabits.length})`}
        </button>
      </div>

      <div className="habit-list">
        {shown.length === 0 && (
          <div className="empty-inline">
            <Sparkles size={22} strokeWidth={1.5} />
            {showArchived ? '没有已归档的习惯' : '还没有习惯，点「新建习惯」开始第一个'}
          </div>
        )}
        {shown.map((habit) => {
          const streakInfo = streak(habit.id)
          const weekDone = weekKeys.filter((k) => isDone(habit.id, k)).length
          const todayDone = isDone(habit.id, today)
          const habitTags = tags.links
            .filter((l) => l.table === 'habits' && l.entityId === habit.id)
            .map((l) => tags.tags.find((t) => t.id === l.tagId))
            .filter((t): t is NonNullable<typeof t> => Boolean(t))
          return (
            <div key={habit.id} className={`habit-card ${todayDone ? 'checked' : ''}`}>
              <div className="habit-card-top">
                <div className="habit-identity">
                  <span className="habit-icon" style={{ background: habit.color }}>
                    <Flame size={16} />
                  </span>
                  <div>
                    <div className="habit-name">{habit.name}</div>
                    <div className="habit-sub">
                      <Target size={11} /> 每周 {habit.targetPerWeek} 次
                      {habit.note && <span title={habit.note}> · {habit.note}</span>}
                    </div>
                  </div>
                </div>
                <div className="habit-card-tools">
                  {streakInfo.current > 0 && (
                    <span className="habit-streak"><Flame size={13} /> 连续 {streakInfo.current} 天</span>
                  )}
                  <button className={`task-tool ${taggingId === habit.id ? 'active' : ''}`} onClick={() => { setTaggingId(taggingId === habit.id ? null : habit.id); setRemindId(null) }} title="打标签" aria-label="打标签"><Tag size={15} /></button>
                  <button className={`task-tool ${remindId === habit.id ? 'active' : ''}`} onClick={() => { setRemindId(remindId === habit.id ? null : habit.id); setTaggingId(null) }} title="设置提醒" aria-label="设置提醒"><Bell size={15} /></button>
                  <button className="task-tool" onClick={() => openEdit(habit)} title="编辑" aria-label="编辑"><Edit3 size={15} /></button>
                  <button
                    className="task-tool"
                    onClick={async () => {
                      const restoring = habit.archived
                      await update(habit.id, { archived: !habit.archived })
                      // 恢复后习惯会从归档列表消失；若归档列表因此清空，
                      // 必须切回「进行中」视图，否则停留在空白页（需重新进入才恢复）
                      if (restoring && archivedHabits.length <= 1) setShowArchived(false)
                      notify.success(restoring ? '已恢复到进行中' : '已归档')
                    }}
                    title={habit.archived ? '恢复' : '归档'}
                    aria-label="归档"
                  >{habit.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}</button>
                  <button className="task-del" onClick={() => void deleteHabit(habit)} aria-label="删除"><Trash2 size={15} /></button>
                </div>
              </div>

              <div className="habit-card-body">
                <div className="habit-week-progress">
                  <div className="habit-week-label">本周 {weekDone}/{habit.targetPerWeek}</div>
                  <div className="habit-week-dots">
                    {weekKeys.map((k, i) => (
                      <button
                        key={k}
                        className={`habit-week-dot ${isDone(habit.id, k) ? 'done' : ''} ${k === today ? 'today' : ''}`}
                        style={isDone(habit.id, k) ? { background: habit.color, borderColor: habit.color } : undefined}
                        onClick={() => void toggle(habit.id, k)}
                        title={`${weekdays()[i]} ${k}`}
                      >{weekdays()[i]}</button>
                    ))}
                  </div>
                </div>
                <Heatmap habitId={habit.id} isDone={isDone} color={habit.color} />
              </div>

              <button
                className={`habit-check-btn ${todayDone ? 'done' : ''}`}
                style={todayDone ? { background: habit.color, borderColor: habit.color } : undefined}
                onClick={() => void toggle(habit.id, today)}
              >
                {todayDone ? <><Check size={15} /> 今日已打卡</> : '今日打卡'}
              </button>

              {habitTags.length > 0 && (
                <div className="habit-tags">
                  {habitTags.map((tag) => (
                    <span key={tag.id} className="event-tag" style={{ borderColor: tag.color, color: tag.color }}>{tag.name}</span>
                  ))}
                </div>
              )}

              {taggingId === habit.id && (
                <div className="task-popover habit-popover">
                  {tags.tags.length === 0 && <span className="popover-hint">先在设置 → 标签里创建标签</span>}
                  {tags.tags.map((tag) => {
                    const on = habitTags.some((t) => t.id === tag.id)
                    return (
                      <button
                        key={tag.id}
                        className={`popover-tag ${on ? 'active' : ''}`}
                        onClick={() => {
                          if (on) void tags.untagEntity('habits', habit.id, tag.id)
                          else void tags.tagEntity('habits', habit.id, tag.id)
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

              {remindId === habit.id && (
                <div className="task-popover habit-popover">
                  <span className="popover-hint">提醒时间：</span>
                  <input type="datetime-local" className="schedule-input" value={remindWhen} onChange={(e) => setRemindWhen(e.target.value)} />
                  <button className="demo-btn" onClick={() => void setReminder(habit)}>设置每日提醒</button>
                  <button className="popover-close" onClick={() => setRemindId(null)}><X size={13} /></button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* 新建 / 编辑表单 */}
      {form && (
        <Modal onClose={() => setForm(null)}>
            <div className="event-form-head">
              <h3>{editingId ? '编辑习惯' : '新建习惯'}</h3>
              <button className="confirm-x" onClick={() => setForm(null)} aria-label="关闭"><X size={17} /></button>
            </div>
            <label className="field">
              <span>习惯名称</span>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="例如：早起、读书、运动"
                autoFocus
                onKeyDown={(e) => { if (e.key === 'Enter') void saveForm() }}
              />
            </label>
            <div className="field">
              <span>主题色</span>
              <div className="habit-color-picks">
                {HABIT_COLORS.map((c) => (
                  <button
                    key={c}
                    className={`habit-color-pick ${form.color === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={() => setForm({ ...form, color: c })}
                    aria-label={`选择颜色 ${c}`}
                  />
                ))}
              </div>
            </div>
            <label className="field">
              <span>每周目标</span>
              <select value={form.targetPerWeek} onChange={(e) => setForm({ ...form, targetPerWeek: Number(e.target.value) })}>
                {Array.from({ length: 7 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>每周 {n} 次</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>备注 <em>可选</em></span>
              <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="给自己一点提醒" />
            </label>
            <div className="event-form-actions">
              <button className="btn-ghost" onClick={() => setForm(null)}>取消</button>
              <button className="btn-primary" onClick={() => void saveForm()}>{editingId ? '保存修改' : '创建习惯'}</button>
            </div>
      </Modal>
      )}
    </div>
  )
}
