import { useEffect, useMemo, useState } from 'react'
import { Modal } from '@/core/shell/Modal'
import { useSearchParams } from 'react-router-dom'
import {
  Wallet, Plus, ChevronLeft, ChevronRight, Pencil, Trash2, Tag, Bell, X, Check,
  TrendingDown, TrendingUp, Scale,
} from 'lucide-react'
import {
  useLedger, sortEntries, summarize, categoriesOf, categoryDef, formatMoney, money,
  shiftMonth, monthLabel, monthKeyOf, type LedgerInput,
} from './store'
import type { LedgerRow } from '@/data/db'
import { useTags } from '@/system/tags'
import { useScheduleStore } from '@/system/scheduler'
import { notify, confirmDialog, currencySymbol } from '@/system'
import { BudgetPanel } from './BudgetPanel'
import { TrendChart } from './TrendChart'
import { monthlyTrend } from './budgets'
import { dateKey, fromDateKey, weekdays, weekdayIndex } from '@/features/calendar/dateUtils'

interface FormState {
  type: LedgerRow['type']
  amount: string
  category: string
  date: string
  note: string
}

function emptyForm(): FormState {
  return { type: 'expense', amount: '', category: 'food', date: dateKey(new Date()), note: '' }
}

/** 星期几的中文短标签 */
function weekdayOf(date: string): string {
  return weekdays()[weekdayIndex(fromDateKey(date))]
}

export function LedgerPage() {
  const { entries, load, add, update, remove } = useLedger()
  const tags = useTags()
  const schedules = useScheduleStore()
  const [params, setParams] = useSearchParams()

  const [month, setMonth] = useState(() => monthKeyOf(dateKey(new Date())))
  const [form, setForm] = useState<FormState | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [taggingId, setTaggingId] = useState<string | null>(null)
  const [remindAt, setRemindAt] = useState('')

  useEffect(() => {
    void load()
    void tags.load()
    void schedules.load()
  }, [load, tags.load, schedules.load])

  // 深链 ?new=1 直接打开记一笔
  useEffect(() => {
    if (params.get('new') === '1') {
      setEditingId(null)
      setForm(emptyForm())
      setParams({}, { replace: true })
    }
  }, [params, setParams])

  const monthEntries = useMemo(
    () => sortEntries(entries.filter((e) => monthKeyOf(e.date) === month)),
    [entries, month],
  )
  const summary = useMemo(() => summarize(monthEntries), [monthEntries])
  const trend = useMemo(() => monthlyTrend(entries, month), [entries, month])

  // 按日分组
  const groups = useMemo(() => {
    const map = new Map<string, LedgerRow[]>()
    for (const e of monthEntries) {
      const list = map.get(e.date) ?? []
      list.push(e)
      map.set(e.date, list)
    }
    return [...map.entries()]
  }, [monthEntries])

  const isCurrentMonth = month === monthKeyOf(dateKey(new Date()))
  const tagsOf = (id: string) =>
    tags.links
      .filter((l) => l.table === 'ledger' && l.entityId === id)
      .map((l) => tags.tags.find((t) => t.id === l.tagId))
      .filter((t): t is NonNullable<typeof t> => Boolean(t))

  const openNew = () => {
    setEditingId(null)
    setForm(emptyForm())
  }
  const openEdit = (e: LedgerRow) => {
    setEditingId(e.id)
    setForm({ type: e.type, amount: String(e.amount), category: e.category, date: e.date, note: e.note ?? '' })
  }
  const closeForm = () => {
    setForm(null)
    setEditingId(null)
  }

  const submit = async () => {
    if (!form) return
    const amount = Number(form.amount)
    if (!Number.isFinite(amount) || amount <= 0) {
      notify.warning('请输入大于 0 的金额')
      return
    }
    const payload: LedgerInput = {
      amount,
      type: form.type,
      category: form.category,
      date: form.date,
      note: form.note,
    }
    if (editingId) {
      await update(editingId, payload)
      notify.success('账目已更新')
    } else {
      await add(payload)
      notify.success('记好了')
    }
    closeForm()
  }

  const deleteEntry = async (e: LedgerRow) => {
    const ok = await confirmDialog({
      title: '删除账目',
      message: `确定删除这笔 ${formatMoney(e.amount)} 元的${e.type === 'expense' ? '支出' : '收入'}吗？可从回收站恢复。`,
      tone: 'danger',
    })
    if (!ok) return
    await remove(e.id)
    notify.success('账目已删除')
  }

  const setDailyReminder = async () => {
    if (!remindAt) return
    const [h, m] = remindAt.split(':').map(Number)
    const due = new Date()
    due.setHours(h, m, 0, 0)
    if (due.getTime() <= Date.now()) due.setDate(due.getDate() + 1)
    await schedules.add({
      title: '记账提醒',
      message: '今天的收支记一笔吧',
      dueAt: due.getTime(),
      repeat: 'daily',
      source: { module: 'ledger' },
    })
    setRemindAt('')
    notify.success(`每天 ${remindAt} 提醒你记账`)
  }

  const maxCat = summary.byCategory[0]?.amount ?? 0

  return (
    <div className="page ledger-page">
      <div className="page-head">
        <div>
          <h2>记账理财</h2>
          <p>每一笔都算数，看清钱去了哪</p>
        </div>
        <div className="stat-chip">{monthEntries.length} 笔 · {monthLabel(month)}</div>
      </div>

      {/* 月度概览 */}
      <div className="ledger-overview">
        <div className="ledger-stat">
          <span className="ledger-stat-label"><TrendingDown size={14} /> 本月支出</span>
          <span className="ledger-stat-value expense">{money(summary.expense)}</span>
        </div>
        <div className="ledger-stat">
          <span className="ledger-stat-label"><TrendingUp size={14} /> 本月收入</span>
          <span className="ledger-stat-value income">{money(summary.income)}</span>
        </div>
        <div className="ledger-stat">
          <span className="ledger-stat-label"><Scale size={14} /> 结余</span>
          <span className={`ledger-stat-value ${summary.balance >= 0 ? 'income' : 'expense'}`}>
            {summary.balance < 0 ? '-' : ''}{money(Math.abs(summary.balance))}
          </span>
        </div>
      </div>

      <div className="ledger-toolbar">
        <div className="ledger-month-nav">
          <button className="cal-nav-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="上个月"><ChevronLeft size={16} /></button>
          <span className="ledger-month-title">{monthLabel(month)}</span>
          <button className="cal-nav-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="下个月"><ChevronRight size={16} /></button>
          {!isCurrentMonth && (
            <button className="cal-today-btn" onClick={() => setMonth(monthKeyOf(dateKey(new Date())))}>本月</button>
          )}
        </div>
        <div className="ledger-toolbar-right">
          <div className="ledger-reminder">
            <input
              type="time"
              className="ledger-time-input"
              value={remindAt}
              onChange={(e) => setRemindAt(e.target.value)}
              aria-label="提醒时间"
            />
            <button className="btn-ghost" onClick={() => void setDailyReminder()} disabled={!remindAt}>
              <Bell size={14} /> 每日提醒
            </button>
          </div>
          <button className="btn-primary" onClick={openNew}>
            <Plus size={15} /> 记一笔
          </button>
        </div>
      </div>

      <div className="ledger-layout">
        {/* 流水 */}
        <section className="ledger-card">
          {groups.length === 0 && (
            <div className="empty-inline">
              <Wallet size={22} strokeWidth={1.5} />
              这个月还没有记录，点「记一笔」开始
            </div>
          )}
          {groups.map(([date, items]) => (
            <div key={date} className="ledger-group">
              <div className="ledger-group-head">
                <span>{Number(date.slice(5, 7))}月{Number(date.slice(8, 10))}日 · {weekdayOf(date)}</span>
                <span className="ledger-group-sum">
                  {items.some((i) => i.type === 'income') && <em className="income">+{formatMoney(items.filter((i) => i.type === 'income').reduce((s, i) => s + i.amount, 0))}</em>}
                  {items.some((i) => i.type === 'expense') && <em className="expense">-{formatMoney(items.filter((i) => i.type === 'expense').reduce((s, i) => s + i.amount, 0))}</em>}
                </span>
              </div>
              {items.map((e) => {
                const cat = categoryDef(e.category, e.type)
                const rowTags = tagsOf(e.id)
                return (
                  <div key={e.id} className="ledger-row">
                    <span className="ledger-cat-dot" style={{ background: cat.color }} title={cat.name} />
                    <div className="ledger-row-main">
                      <div className="ledger-row-title">
                        {cat.name}
                        {e.note && <span className="ledger-row-note">{e.note}</span>}
                      </div>
                      {rowTags.length > 0 && (
                        <div className="ledger-row-tags">
                          {rowTags.map((t) => (
                            <span key={t.id} className="event-tag" style={{ borderColor: t.color, color: t.color }}>{t.name}</span>
                          ))}
                        </div>
                      )}
                      {taggingId === e.id && (
                        <div className="task-popover ledger-popover">
                          {tags.tags.length === 0 && <span className="popover-hint">先在设置 → 标签里创建标签</span>}
                          {tags.tags.map((tag) => {
                            const on = rowTags.some((t) => t.id === tag.id)
                            return (
                              <button
                                key={tag.id}
                                className={`popover-tag ${on ? 'active' : ''}`}
                                onClick={() => {
                                  if (on) void tags.untagEntity('ledger', e.id, tag.id)
                                  else void tags.tagEntity('ledger', e.id, tag.id)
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
                    </div>
                    <span className={`ledger-amount ${e.type}`}>
                      {e.type === 'income' ? '+' : '-'}{money(e.amount)}
                    </span>
                    <div className="ledger-row-tools">
                      <button className={`task-tool ${taggingId === e.id ? 'active' : ''}`} onClick={() => setTaggingId(taggingId === e.id ? null : e.id)} title="打标签" aria-label="打标签"><Tag size={15} /></button>
                      <button className="task-tool" onClick={() => openEdit(e)} title="编辑" aria-label="编辑"><Pencil size={15} /></button>
                      <button className="task-tool" onClick={() => void deleteEntry(e)} title="删除" aria-label="删除"><Trash2 size={15} /></button>
                    </div>
                  </div>
                )
              })}
            </div>
          ))}
        </section>

        {/* 分类占比 */}
        <aside className="ledger-card ledger-breakdown">
          <h3 className="ledger-side-title">支出分类</h3>
          {summary.byCategory.length === 0 ? (
            <div className="ledger-side-empty">记一笔支出后，这里显示分布</div>
          ) : (
            <div className="ledger-bars">
              {summary.byCategory.map(({ id, amount }) => {
                const cat = categoryDef(id, 'expense')
                const pct = maxCat ? (amount / maxCat) * 100 : 0
                const share = summary.expense ? Math.round((amount / summary.expense) * 100) : 0
                return (
                  <div key={id} className="ledger-bar-row">
                    <span className="ledger-bar-name" style={{ color: cat.color }}>{cat.name}</span>
                    <div className="ledger-bar-track">
                      <div className="ledger-bar-fill" style={{ width: `${pct}%`, background: cat.color }} />
                    </div>
                    <span className="ledger-bar-amount">{money(amount)}</span>
                    <span className="ledger-bar-share">{share}%</span>
                  </div>
                )
              })}
            </div>
          )}
        </aside>
      </div>

      {/* 预算与趋势 */}
      <div className="ledger-insights">
        <BudgetPanel month={month} entries={entries} />
        <section className="trend-panel">
          <div className="budget-head">
            <div>
              <h3>收支趋势</h3>
              <span className="budget-sub">近 6 个月的收入与支出</span>
            </div>
          </div>
          <TrendChart points={trend} />
          <div className="trend-legend">
            <span><i className="legend-dot income" /> 收入</span>
            <span><i className="legend-dot expense" /> 支出</span>
            <span className="trend-legend-tip">悬停柱体可看具体金额</span>
          </div>
        </section>
      </div>

      {/* 记一笔 / 编辑 */}
      {form && (
        <Modal onClose={closeForm}>
            <div className="event-form-head">
              <h3>{editingId ? '编辑账目' : '记一笔'}</h3>
              <button className="confirm-x" onClick={closeForm} aria-label="关闭"><X size={17} /></button>
            </div>

            <div className="ledger-type-switch">
              <button
                className={form.type === 'expense' ? 'active expense' : ''}
                onClick={() => setForm({ ...form, type: 'expense', category: 'food' })}
              >支出</button>
              <button
                className={form.type === 'income' ? 'active income' : ''}
                onClick={() => setForm({ ...form, type: 'income', category: 'salary' })}
              >收入</button>
            </div>

            <label className="field ledger-amount-field">
              <span>金额</span>
              <div className="ledger-amount-input">
                <span>{currencySymbol()}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  placeholder="0.00"
                  autoFocus
                  onKeyDown={(e) => { if (e.key === 'Enter') void submit() }}
                />
              </div>
            </label>

            <div className="field">
              <span>分类</span>
              <div className="ledger-cat-picks">
                {categoriesOf(form.type).map((c) => (
                  <button
                    key={c.id}
                    className={`ledger-cat-pick ${form.category === c.id ? 'active' : ''}`}
                    style={form.category === c.id ? { background: c.color, borderColor: c.color } : { color: c.color }}
                    onClick={() => setForm({ ...form, category: c.id })}
                  >
                    <span className="ledger-cat-dot-sm" style={{ background: c.color }} />
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="field-row">
              <label className="field">
                <span>日期</span>
                <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </label>
              <label className="field">
                <span>备注 <em>可选</em></span>
                <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="例如：午饭、地铁" />
              </label>
            </div>

            <div className="event-form-actions">
              <button className="btn-ghost" onClick={closeForm}>取消</button>
              <button className="btn-primary" onClick={() => void submit()}>{editingId ? '保存修改' : '记好了'}</button>
            </div>
      </Modal>
      )}
    </div>
  )
}
