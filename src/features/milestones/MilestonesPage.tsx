import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarHeart, Plus, Pencil, Trash2, Bell, X, Repeat2 } from 'lucide-react'
import { Modal } from '@/core/shell/Modal'
import {
  useMilestones, MILESTONE_COLORS, occurrence, dayText,
  type MilestoneInput, type Occurrence,
} from './store'
import type { MilestoneRow } from '@/data/db'
import { dateKey, fromDateKey } from '@/features/calendar/dateUtils'
import { useScheduleStore } from '@/system/scheduler'
import { notify, confirmDialog } from '@/system'

interface FormState {
  title: string
  date: string
  repeatYearly: boolean
  note: string
  color: string
}

function emptyForm(): FormState {
  return { title: '', date: dateKey(new Date()), repeatYearly: true, note: '', color: MILESTONE_COLORS[0] }
}

function formatDate(key: string): string {
  const [y, m, d] = key.split('-').map(Number)
  return `${y}年${m}月${d}日`
}

export function MilestonesPage() {
  const { rows, load, add, update, remove } = useMilestones()
  const schedules = useScheduleStore()
  const [params, setParams] = useSearchParams()
  const [form, setForm] = useState<FormState | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)

  useEffect(() => {
    void load()
    void schedules.load()
  }, [load, schedules.load])

  useEffect(() => {
    if (params.get('new') === '1') {
      setEditingId(null)
      setForm(emptyForm())
      setParams({}, { replace: true })
    }
  }, [params, setParams])

  const today = dateKey(new Date())
  const sorted = useMemo(() => rows
    .map((row) => ({ row, occ: occurrence(row, today) }))
    .sort((a, b) => {
      if (a.occ.past !== b.occ.past) return a.occ.past ? 1 : -1
      return a.occ.days - b.occ.days
    }), [rows, today])

  const openNew = () => { setEditingId(null); setForm(emptyForm()) }
  const openEdit = (row: MilestoneRow) => {
    setEditingId(row.id)
    setForm({ title: row.title, date: row.date, repeatYearly: row.repeatYearly, note: row.note ?? '', color: row.color })
  }
  const closeForm = () => { setForm(null); setEditingId(null) }

  const submit = async () => {
    if (!form) return
    if (!form.title.trim()) { notify.warning('请填写名称'); return }
    if (!form.date) { notify.warning('请选择日期'); return }
    const payload: MilestoneInput = {
      title: form.title.trim(),
      date: form.date,
      repeatYearly: form.repeatYearly,
      note: form.note,
      color: form.color,
    }
    if (editingId) { await update(editingId, payload); notify.success('已更新') }
    else { await add(payload); notify.success('日子已记下') }
    closeForm()
  }

  const deleting = async (row: MilestoneRow) => {
    const ok = await confirmDialog({
      title: '删除这个日子？',
      message: `「${row.title}」会移到回收站，可随时恢复。`,
      tone: 'danger',
    })
    if (!ok) return
    await remove(row.id)
    notify.success('已移到回收站')
  }

  const setReminder = async (row: MilestoneRow, occ: Occurrence) => {
    const due = fromDateKey(occ.date)
    due.setHours(9, 0, 0, 0)
    if (occ.days > 1) due.setDate(due.getDate() - 1)
    await schedules.add({
      title: `快到「${row.title}」了`,
      message: occ.days > 1 ? '明天就是这天，提前准备一下' : '就是今天，别错过',
      dueAt: due.getTime(),
      source: { module: 'milestones', entityId: row.id },
    })
    notify.success('提醒已设置', `${formatDate(dateKey(new Date(due.getTime())))} 09:00`)
  }

  const upcoming = sorted.filter((x) => !x.occ.past).length

  return (
    <div className="page milestones-page">
      <div className="page-head">
        <div>
          <h2>纪念日 / 倒计时</h2>
          <p>值得记住的日子，提前放在眼前</p>
        </div>
        <div className="stat-chip">{upcoming} 个待到来</div>
      </div>

      <div className="milestones-toolbar">
        <span className="milestones-hint">每年重复的日子会自动滚到下一次，不用每年重新建</span>
        <button className="btn-primary" onClick={openNew}><Plus size={15} /> 新建日子</button>
      </div>

      <div className="milestone-list">
        {sorted.length === 0 && (
          <div className="empty-inline">
            <CalendarHeart size={22} strokeWidth={1.5} />
            还没有日子，记一个生日、纪念日或倒计时吧
          </div>
        )}
        {sorted.map(({ row, occ }) => (
          <div key={row.id} className={`milestone-row ${occ.past ? 'past' : ''} ${occ.days === 0 && !occ.past ? 'today' : ''}`}>
            <div className="milestone-count" style={{ color: row.color }}>
              <strong>{occ.days === 0 && !occ.past ? '今天' : Math.abs(occ.days)}</strong>
              <span>{occ.days === 0 && !occ.past ? '' : '天'}</span>
            </div>
            <div className="milestone-main">
              <div className="milestone-title-line">
                <span className="milestone-title">{row.title}</span>
                {row.repeatYearly && <span className="milestone-badge"><Repeat2 size={11} /> 每年</span>}
              </div>
              <div className="milestone-meta">
                {dayText(occ)} · {formatDate(occ.date)}
                {row.note ? ` · ${row.note}` : ''}
              </div>
            </div>
            <div className="milestone-tools">
              <button className="task-tool" onClick={() => void setReminder(row, occ)} title="设置提醒" aria-label="设置提醒"><Bell size={15} /></button>
              <button className="task-tool" onClick={() => openEdit(row)} title="编辑" aria-label="编辑"><Pencil size={15} /></button>
              <button className="task-del" onClick={() => void deleting(row)} aria-label="删除"><Trash2 size={15} /></button>
            </div>
          </div>
        ))}
      </div>

      {form && (
        <Modal onClose={closeForm}>
          <div className="event-form-head">
            <h3>{editingId ? '编辑日子' : '新建日子'}</h3>
            <button className="confirm-x" onClick={closeForm} aria-label="关闭"><X size={17} /></button>
          </div>
          <label className="field">
            <span>名称</span>
            <input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="例如：生日、结婚纪念日、考试倒计时"
              autoFocus
            />
          </label>
          <div className="field-row">
            <label className="field">
              <span>日期</span>
              <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </label>
            <label className="field">
              <span>重复</span>
              <label className="milestone-repeat">
                <input
                  type="checkbox"
                  checked={form.repeatYearly}
                  onChange={(e) => setForm({ ...form, repeatYearly: e.target.checked })}
                />
                每年重复
              </label>
            </label>
          </div>
          <label className="field">
            <span>备注 <em>可选</em></span>
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="想提前准备点什么" />
          </label>
          <div className="field">
            <span>颜色</span>
            <div className="milestone-colors">
              {MILESTONE_COLORS.map((c) => (
                <button
                  key={c}
                  className={`tag-color-pick ${form.color === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setForm({ ...form, color: c })}
                  aria-label={`颜色 ${c}`}
                />
              ))}
            </div>
          </div>
          <div className="event-form-actions">
            <button className="btn-ghost" onClick={closeForm}>取消</button>
            <button className="btn-primary" onClick={() => void submit()}>{editingId ? '保存修改' : '记下'}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
