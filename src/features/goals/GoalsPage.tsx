import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Plus, Tag, Bell, X, Edit3, Trash2, Check, CheckCircle2,
  Archive, ArchiveRestore, Flame, Minus, Sparkles, Link2, ListChecks,
} from 'lucide-react'
import type { GoalRow, KeyResultRow } from '@/data/db'
import {
  useGoals, GOAL_COLORS, currentOf, percentOf, progressOf,
  type GoalInput, type KRInput,
} from './store'
import { PERIOD_LABELS, periodRange, periodText, deadlineText, type GoalPeriod } from './periodUtils'
import { useHabits } from '@/features/habits/store'
import { useTasks } from '@/features/tasks/store'
import { useTags } from '@/system/tags'
import { useScheduleStore } from '@/system/scheduler'
import { notify, confirmDialog } from '@/system'
import { Modal } from '@/core/shell/Modal'

interface GoalForm {
  title: string
  description: string
  period: GoalPeriod
  startDate: string
  endDate: string
  color: string
}

interface KRForm {
  goalId: string
  title: string
  target: string
  unit: string
  source: 'manual' | 'habit' | 'task'
  habitId: string
  current: string
}

function emptyGoalForm(): GoalForm {
  const range = periodRange('quarter')
  return { title: '', description: '', period: 'quarter', startDate: range.start, endDate: range.end, color: GOAL_COLORS[0] }
}

function emptyKRForm(goalId: string): KRForm {
  return { goalId, title: '', target: '10', unit: '次', source: 'manual', habitId: '', current: '0' }
}

function ProgressRing({ percent, color }: { percent: number; color: string }) {
  const r = 24
  const c = 2 * Math.PI * r
  return (
    <svg className="goal-ring" viewBox="0 0 60 60" width="60" height="60" aria-hidden="true">
      <circle cx="30" cy="30" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="6" />
      <circle
        cx="30" cy="30" r={r} fill="none" stroke={color} strokeWidth="6"
        strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - percent)}
        transform="rotate(-90 30 30)"
      />
      <text x="30" y="34" textAnchor="middle" className="goal-ring-text">{Math.round(percent * 100)}%</text>
    </svg>
  )
}

type Filter = GoalRow['status']

export function GoalsPage() {
  const { goals, keyResults, load, add, update, remove, addKR, updateKR, removeKR, bumpKR } = useGoals()
  const habits = useHabits()
  const tasks = useTasks()
  const tags = useTags()
  const schedules = useScheduleStore()
  const [params, setParams] = useSearchParams()

  const [filter, setFilter] = useState<Filter>('active')
  const [goalForm, setGoalForm] = useState<GoalForm | null>(null)
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null)
  const [krForm, setKrForm] = useState<KRForm | null>(null)
  const [editingKrId, setEditingKrId] = useState<string | null>(null)
  const [taggingId, setTaggingId] = useState<string | null>(null)
  const [remindId, setRemindId] = useState<string | null>(null)
  const [remindWhen, setRemindWhen] = useState('')
  const [focusId, setFocusId] = useState<string | null>(null)

  useEffect(() => {
    void load()
    void habits.load()
    void tasks.load()
    void tags.load()
    void schedules.load()
  }, [load, habits.load, tasks.load, tags.load, schedules.load])

  // 深链：?new=1 打开新建目标；?focus=id 定位到某个目标
  useEffect(() => {
    if (params.get('new') === '1') {
      setEditingGoalId(null)
      setGoalForm(emptyGoalForm())
      setParams({}, { replace: true })
    }
    const focus = params.get('focus')
    if (focus) {
      const target = goals.find((g) => g.id === focus)
      if (target) {
        setFilter(target.status)
        setFocusId(focus)
        window.setTimeout(() => document.getElementById(`goal-${focus}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60)
      }
    }
  }, [params, setParams, goals])

  const counts = useMemo(() => ({
    active: goals.filter((g) => g.status === 'active').length,
    completed: goals.filter((g) => g.status === 'completed').length,
    archived: goals.filter((g) => g.status === 'archived').length,
  }), [goals])

  const avgProgress = useMemo(() => {
    const active = goals.filter((g) => g.status === 'active')
    if (active.length === 0) return 0
    return active.reduce((sum, g) => sum + progressOf(g, keyResults, habits.logs, tasks.tasks).percent, 0) / active.length
  }, [goals, keyResults, habits.logs, tasks.tasks])

  const shown = goals
    .filter((g) => g.status === filter)
    .sort((a, b) => a.endDate.localeCompare(b.endDate) || b.createdAt - a.createdAt)

  const activeHabits = habits.habits.filter((h) => !h.archived)

  const openNewGoal = () => {
    setEditingGoalId(null)
    setGoalForm(emptyGoalForm())
  }
  const openEditGoal = (g: GoalRow) => {
    setEditingGoalId(g.id)
    setGoalForm({
      title: g.title, description: g.description ?? '', period: g.period,
      startDate: g.startDate, endDate: g.endDate, color: g.color,
    })
  }
  const changePeriod = (period: GoalPeriod) => {
    if (!goalForm) return
    const range = periodRange(period)
    setGoalForm({ ...goalForm, period, startDate: range.start, endDate: range.end })
  }

  const saveGoal = async () => {
    if (!goalForm) return
    if (!goalForm.title.trim()) {
      notify.warning('请填写目标名称')
      return
    }
    if (goalForm.startDate > goalForm.endDate) {
      notify.warning('结束日期不能早于开始日期')
      return
    }
    const payload: GoalInput = {
      title: goalForm.title.trim(),
      description: goalForm.description.trim(),
      period: goalForm.period,
      startDate: goalForm.startDate,
      endDate: goalForm.endDate,
      color: goalForm.color,
    }
    if (editingGoalId) {
      await update(editingGoalId, payload)
      notify.success('目标已更新')
    } else {
      await add(payload)
      notify.success('目标已创建，接着添加关键结果吧')
    }
    setGoalForm(null)
    setEditingGoalId(null)
  }

  const deleteGoal = async (g: GoalRow) => {
    const ok = await confirmDialog({
      title: '删除目标',
      message: `确定删除「${g.title}」吗？关键结果会一起删除，目标本身可从回收站恢复（关键结果不会自动恢复）。`,
      tone: 'danger',
    })
    if (!ok) return
    await remove(g.id)
    notify.success('目标已删除')
  }

  const setReminder = async (g: GoalRow) => {
    if (!remindWhen) return
    const dueAt = new Date(remindWhen).getTime()
    if (Number.isNaN(dueAt)) return
    await schedules.add({
      title: `目标提醒：${g.title}`,
      message: '回头看看关键结果的进度',
      dueAt,
      repeat: 'none',
      source: { module: 'goals', entityId: g.id },
    })
    setRemindId(null)
    setRemindWhen('')
    notify.success('提醒已设置')
  }

  const openNewKR = (goalId: string) => {
    setEditingKrId(null)
    setKrForm(emptyKRForm(goalId))
  }
  const openEditKR = (kr: KeyResultRow) => {
    setEditingKrId(kr.id)
    setKrForm({
      goalId: kr.goalId, title: kr.title, target: String(kr.target), unit: kr.unit,
      source: kr.source, habitId: kr.habitId ?? '', current: String(kr.current),
    })
  }
  const saveKR = async () => {
    if (!krForm) return
    if (!krForm.title.trim()) {
      notify.warning('请填写关键结果')
      return
    }
    const target = Number(krForm.target)
    if (!Number.isFinite(target) || target <= 0) {
      notify.warning('目标值需要是大于 0 的数字')
      return
    }
    if (krForm.source === 'habit' && !krForm.habitId) {
      notify.warning('请选择要关联的习惯')
      return
    }
    const payload: KRInput = {
      goalId: krForm.goalId,
      title: krForm.title.trim(),
      target,
      unit: krForm.unit.trim(),
      source: krForm.source,
      habitId: krForm.habitId || undefined,
      current: Math.max(0, Number(krForm.current) || 0),
    }
    if (editingKrId) {
      await updateKR(editingKrId, payload)
      notify.success('关键结果已更新')
    } else {
      await addKR(payload)
      notify.success('关键结果已添加')
    }
    setKrForm(null)
    setEditingKrId(null)
  }

  const deleteKR = async (kr: KeyResultRow) => {
    const ok = await confirmDialog({
      title: '删除关键结果',
      message: `确定删除「${kr.title}」吗？`,
      tone: 'danger',
    })
    if (ok) await removeKR(kr.id)
  }

  return (
    <div className="page goals-page">
      <div className="page-head">
        <div>
          <h2>目标 / OKR</h2>
          <p>先定方向，再把日子往这儿过</p>
        </div>
        <div className="stat-chip">进行中 {counts.active} 个 · 平均 {Math.round(avgProgress * 100)}%</div>
      </div>

      <div className="goals-toolbar">
        <button className="btn-primary" onClick={openNewGoal}><Plus size={15} /> 新建目标</button>
        <div className="goal-filter">
          {([
            ['active', '进行中', counts.active],
            ['completed', '已完成', counts.completed],
            ['archived', '已归档', counts.archived],
          ] as [Filter, string, number][]).map(([key, label, count]) => (
            <button key={key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>
              {label} <em>{count}</em>
            </button>
          ))}
        </div>
      </div>

      <div className="goal-list">
        {shown.length === 0 && (
          <div className="empty-inline">
            <Sparkles size={22} strokeWidth={1.5} />
            {filter === 'active' ? '还没有进行中的目标，点「新建目标」定个方向' : `没有${filter === 'archived' ? '已归档' : '已完成'}的目标`}
          </div>
        )}
        {shown.map((goal) => {
          const progress = progressOf(goal, keyResults, habits.logs, tasks.tasks)
          const krs = keyResults.filter((k) => k.goalId === goal.id)
          const goalTags = tags.links
            .filter((l) => l.table === 'goals' && l.entityId === goal.id)
            .map((l) => tags.tags.find((t) => t.id === l.tagId))
            .filter((t): t is NonNullable<typeof t> => Boolean(t))
          return (
            <div key={goal.id} id={`goal-${goal.id}`} className={`goal-card ${focusId === goal.id ? 'focus' : ''}`}>
              <div className="goal-accent" style={{ background: goal.color }} />
              <div className="goal-card-top">
                <div className="goal-main">
                  <div className="goal-title-line">
                    <h3>{goal.title}</h3>
                    <span className="goal-period-chip">{periodText(goal)}</span>
                    {goal.status === 'completed' && <span className="goal-status-chip done"><Check size={11} /> 已完成</span>}
                    {goal.status === 'archived' && <span className="goal-status-chip">已归档</span>}
                  </div>
                  {goal.description && <p className="goal-desc">{goal.description}</p>}
                  <div className="goal-meta">
                    <span>{deadlineText(goal)}</span>
                    <span>·</span>
                    <span>{progress.done}/{progress.total} 个关键结果达标</span>
                  </div>
                </div>
                <ProgressRing percent={progress.percent} color={goal.color} />
                <div className="goal-tools">
                  <button className={`task-tool ${taggingId === goal.id ? 'active' : ''}`} onClick={() => { setTaggingId(taggingId === goal.id ? null : goal.id); setRemindId(null) }} title="打标签" aria-label="打标签"><Tag size={15} /></button>
                  <button className={`task-tool ${remindId === goal.id ? 'active' : ''}`} onClick={() => { setRemindId(remindId === goal.id ? null : goal.id); setTaggingId(null) }} title="设置提醒" aria-label="设置提醒"><Bell size={15} /></button>
                  <button className="task-tool" onClick={() => openEditGoal(goal)} title="编辑目标" aria-label="编辑目标"><Edit3 size={15} /></button>
                  <button
                    className="task-tool"
                    onClick={async () => {
                      const next = goal.status === 'completed' ? 'active' : 'completed'
                      await update(goal.id, { status: next })
                      notify.success(next === 'completed' ? '目标已标记完成' : '目标已重新开启')
                    }}
                    title={goal.status === 'completed' ? '重新开启' : '标记完成'}
                    aria-label="完成状态"
                  ><CheckCircle2 size={15} /></button>
                  <button
                    className="task-tool"
                    onClick={async () => {
                      const restoring = goal.status === 'archived'
                      await update(goal.id, { status: restoring ? 'active' : 'archived' })
                      // 归档/恢复后目标会离开当前列表；若列表因此清空，切到目标实际所在状态视图
                      if (shown.length <= 1) setFilter(restoring ? 'active' : 'archived')
                      notify.success(restoring ? '已恢复到进行中' : '已归档')
                    }}
                    title={goal.status === 'archived' ? '恢复' : '归档'}
                    aria-label="归档"
                  >{goal.status === 'archived' ? <ArchiveRestore size={15} /> : <Archive size={15} />}</button>
                  <button className="task-del" onClick={() => void deleteGoal(goal)} aria-label="删除"><Trash2 size={15} /></button>
                </div>
              </div>

              <div className="goal-overall-track">
                <div className="goal-overall-fill" style={{ width: `${progress.percent * 100}%`, background: goal.color }} />
              </div>

              <div className="kr-list">
                {krs.length === 0 && <div className="kr-empty">还没有关键结果，把目标拆成可衡量的结果</div>}
                {krs.map((kr) => {
                  const current = currentOf(kr, goal, habits.logs, tasks.tasks)
                  const pct = percentOf(kr, goal, habits.logs, tasks.tasks)
                  const linked = kr.habitId ? habits.habits.find((h) => h.id === kr.habitId) : undefined
                  return (
                    <div key={kr.id} className={`kr-row ${pct >= 1 ? 'done' : ''}`}>
                      <div className="kr-head">
                        <span className="kr-title">{pct >= 1 && <Check size={12} />} {kr.title}</span>
                        <span className="kr-nums">{current} / {kr.target} {kr.unit}</span>
                        <div className="kr-tools">
                          {kr.source === 'manual' ? (
                            <>
                              <button className="task-tool" onClick={() => void bumpKR(kr.id, -1)} title="减 1" aria-label="减一"><Minus size={13} /></button>
                              <button className="task-tool" onClick={() => void bumpKR(kr.id, 1)} title="加 1" aria-label="加一"><Plus size={13} /></button>
                            </>
                          ) : (
                            <span className="kr-auto" title="由关联习惯的打卡自动统计"><Link2 size={12} /> 自动</span>
                          )}
                          <button className="task-tool" onClick={() => openEditKR(kr)} title="编辑关键结果" aria-label="编辑关键结果"><Edit3 size={13} /></button>
                          <button className="task-del" onClick={() => void deleteKR(kr)} aria-label="删除关键结果"><Trash2 size={13} /></button>
                        </div>
                      </div>
                      <div className="kr-track"><div className="kr-fill" style={{ width: `${pct * 100}%`, background: goal.color }} /></div>
                      {kr.source === 'habit' && linked && (
                        <div className="kr-source"><Flame size={11} /> 关联习惯「{linked.name}」，按本周期打卡次数自动统计</div>
                      )}
                      {kr.source === 'task' && (
                        <div className="kr-source">
                          <ListChecks size={11} /> 关联任务，按挂到该目标且已完成的任务数自动统计（{tasks.tasks.filter((t) => t.goalId === goal.id).length} 个关联任务）
                        </div>
                      )}
                    </div>
                  )
                })}
                <button className="kr-add" onClick={() => openNewKR(goal.id)}><Plus size={13} /> 添加关键结果</button>
              </div>

              {goalTags.length > 0 && (
                <div className="goal-tags">
                  {goalTags.map((tag) => (
                    <span key={tag.id} className="event-tag" style={{ borderColor: tag.color, color: tag.color }}>{tag.name}</span>
                  ))}
                </div>
              )}

              {taggingId === goal.id && (
                <div className="task-popover goal-popover">
                  {tags.tags.length === 0 && <span className="popover-hint">先在设置 → 标签里创建标签</span>}
                  {tags.tags.map((tag) => {
                    const on = goalTags.some((t) => t.id === tag.id)
                    return (
                      <button
                        key={tag.id}
                        className={`popover-tag ${on ? 'active' : ''}`}
                        onClick={() => {
                          if (on) void tags.untagEntity('goals', goal.id, tag.id)
                          else void tags.tagEntity('goals', goal.id, tag.id)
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
              {remindId === goal.id && (
                <div className="task-popover goal-popover">
                  <span className="popover-hint">提醒时间：</span>
                  <input type="datetime-local" className="schedule-input" value={remindWhen} onChange={(e) => setRemindWhen(e.target.value)} />
                  <button className="demo-btn" onClick={() => void setReminder(goal)}>设置提醒</button>
                  <button className="popover-close" onClick={() => setRemindId(null)}><X size={13} /></button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* 新建 / 编辑目标 */}
      {goalForm && (
        <Modal onClose={() => setGoalForm(null)}>
            <div className="event-form-head">
              <h3>{editingGoalId ? '编辑目标' : '新建目标'}</h3>
              <button className="confirm-x" onClick={() => setGoalForm(null)} aria-label="关闭"><X size={17} /></button>
            </div>
            <label className="field">
              <span>目标名称</span>
              <input value={goalForm.title} onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })} placeholder="例如：今年读完 24 本书" autoFocus onKeyDown={(e) => { if (e.key === 'Enter') void saveGoal() }} />
            </label>
            <label className="field">
              <span>描述 <em>可选</em></span>
              <input value={goalForm.description} onChange={(e) => setGoalForm({ ...goalForm, description: e.target.value })} placeholder="为什么想达成它" />
            </label>
            <label className="field">
              <span>周期</span>
              <select value={goalForm.period} onChange={(e) => changePeriod(e.target.value as GoalPeriod)}>
                {(Object.keys(PERIOD_LABELS) as GoalPeriod[]).map((p) => <option key={p} value={p}>{PERIOD_LABELS[p]}</option>)}
              </select>
            </label>
            <div className="field-row">
              <label className="field">
                <span>开始日期</span>
                <input type="date" value={goalForm.startDate} onChange={(e) => setGoalForm({ ...goalForm, period: 'custom', startDate: e.target.value })} />
              </label>
              <label className="field">
                <span>结束日期</span>
                <input type="date" value={goalForm.endDate} onChange={(e) => setGoalForm({ ...goalForm, period: 'custom', endDate: e.target.value })} />
              </label>
            </div>
            <div className="field">
              <span>主题色</span>
              <div className="habit-color-picks">
                {GOAL_COLORS.map((c) => (
                  <button key={c} className={`habit-color-pick ${goalForm.color === c ? 'active' : ''}`} style={{ background: c }} onClick={() => setGoalForm({ ...goalForm, color: c })} aria-label={`选择颜色 ${c}`} />
                ))}
              </div>
            </div>
            <div className="event-form-actions">
              <button className="btn-ghost" onClick={() => setGoalForm(null)}>取消</button>
              <button className="btn-primary" onClick={() => void saveGoal()}>{editingGoalId ? '保存修改' : '创建目标'}</button>
            </div>
      </Modal>
      )}

      {/* 新建 / 编辑关键结果 */}
      {krForm && (
        <Modal onClose={() => setKrForm(null)}>
            <div className="event-form-head">
              <h3>{editingKrId ? '编辑关键结果' : '添加关键结果'}</h3>
              <button className="confirm-x" onClick={() => setKrForm(null)} aria-label="关闭"><X size={17} /></button>
            </div>
            <label className="field">
              <span>关键结果</span>
              <input value={krForm.title} onChange={(e) => setKrForm({ ...krForm, title: e.target.value })} placeholder="例如：累计读完 12 本" autoFocus onKeyDown={(e) => { if (e.key === 'Enter') void saveKR() }} />
            </label>
            <div className="field-row">
              <label className="field">
                <span>目标值</span>
                <input type="number" min="1" value={krForm.target} onChange={(e) => setKrForm({ ...krForm, target: e.target.value })} />
              </label>
              <label className="field">
                <span>单位 <em>可选</em></span>
                <input value={krForm.unit} onChange={(e) => setKrForm({ ...krForm, unit: e.target.value })} placeholder="本 / 次 / 公里" />
              </label>
            </div>
            <div className="field">
              <span>进度来源</span>
              <div className="goal-source-switch">
                <button className={krForm.source === 'manual' ? 'active' : ''} onClick={() => setKrForm({ ...krForm, source: 'manual' })}>手动更新</button>
                <button className={krForm.source === 'habit' ? 'active' : ''} onClick={() => setKrForm({ ...krForm, source: 'habit' })}>关联习惯</button>
                <button className={krForm.source === 'task' ? 'active' : ''} onClick={() => setKrForm({ ...krForm, source: 'task' })}>关联任务</button>
              </div>
            </div>
            {krForm.source === 'habit' ? (
              <label className="field">
                <span>关联习惯 <em>按目标周期内的打卡次数自动统计</em></span>
                <select value={krForm.habitId} onChange={(e) => setKrForm({ ...krForm, habitId: e.target.value })}>
                  <option value="">选择一个习惯</option>
                  {activeHabits.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                </select>
              </label>
            ) : krForm.source === 'task' ? (
              <div className="field">
                <span>关联任务 <em>自动统计</em></span>
                <div className="kr-task-hint">
                  在「任务」页用目标图标把任务挂到这个目标，完成的任务会自动计入这条关键结果。
                </div>
              </div>
            ) : (
              <label className="field">
                <span>当前值</span>
                <input type="number" min="0" value={krForm.current} onChange={(e) => setKrForm({ ...krForm, current: e.target.value })} />
              </label>
            )}
            <div className="event-form-actions">
              <button className="btn-ghost" onClick={() => setKrForm(null)}>取消</button>
              <button className="btn-primary" onClick={() => void saveKR()}>{editingKrId ? '保存修改' : '添加'}</button>
            </div>
      </Modal>
      )}
    </div>
  )
}
