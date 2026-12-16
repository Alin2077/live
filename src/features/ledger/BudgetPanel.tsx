import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Pencil, Plus, Trash2, Check, X } from 'lucide-react'
import { money, categoriesOf } from './store'
import {
  useBudgets, budgetOverview, TOTAL_BUDGET, type BudgetOverview,
} from './budgets'
import type { LedgerRow } from '@/data/db'
import { notify } from '@/system'

interface Props {
  month: string
  entries: LedgerRow[]
}

/** 月度预算：总预算 + 分类预算，进度与超支预警 */
export function BudgetPanel({ month, entries }: Props) {
  const { rows, load, set, remove } = useBudgets()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [newCat, setNewCat] = useState('')
  const [newAmount, setNewAmount] = useState('')

  useEffect(() => { void load() }, [load])

  const overview = useMemo<BudgetOverview>(
    () => budgetOverview(month, entries, rows),
    [month, entries, rows],
  )
  const ofMonth = rows.filter((r) => r.month === month)
  const usedCats = new Set(ofMonth.map((r) => r.category))
  const available = categoriesOf('expense').filter((c) => !usedCats.has(c.id))

  const startEdit = () => {
    const initial: Record<string, string> = {}
    for (const r of ofMonth) initial[r.category] = String(r.amount)
    setDraft(initial)
    setEditing(true)
  }

  const save = async () => {
    for (const [category, value] of Object.entries(draft)) {
      await set(month, category, Number(value) || 0)
    }
    setEditing(false)
    notify.success('预算已保存')
  }

  const addNew = async () => {
    const value = Number(newAmount)
    if (!newCat || !(value > 0)) {
      notify.warning('请选择分类并输入大于 0 的金额')
      return
    }
    await set(month, newCat, value)
    setNewCat('')
    setNewAmount('')
    notify.success('分类预算已添加')
  }

  const total = overview.total
  const totalPct = total ? Math.min(100, total.ratio * 100) : 0

  return (
    <section className="budget-panel">
      <div className="budget-head">
        <div>
          <h3>本月预算</h3>
          <span className="budget-sub">给花钱设个边界，超支会在这里提醒</span>
        </div>
        {editing ? (
          <div className="budget-head-actions">
            <button className="btn-ghost" onClick={() => setEditing(false)}><X size={13} /> 取消</button>
            <button className="btn-primary" onClick={() => void save()}><Check size={13} /> 保存预算</button>
          </div>
        ) : (
          <button className="btn-ghost" onClick={startEdit}><Pencil size={13} /> 设置预算</button>
        )}
      </div>

      {overview.overCount > 0 && (
        <div className="budget-alert">
          <AlertTriangle size={15} />
          <span>
            {overview.overCount} 项预算已超支
            {total?.over ? `，总支出已超出 ${money(total.spent - total.limit)}` : ''}，看看是哪些分类涨上来了。
          </span>
        </div>
      )}

      <div className="budget-total">
        <div className="budget-total-head">
          <span>本月总预算</span>
          {editing ? (
            <div className="budget-input-wrap">
              <input
                className="budget-input"
                type="number"
                min="0"
                step="10"
                value={draft[TOTAL_BUDGET] ?? ''}
                placeholder="未设置"
                onChange={(e) => setDraft({ ...draft, [TOTAL_BUDGET]: e.target.value })}
              />
              <span>元</span>
            </div>
          ) : (
            <strong className={total?.over ? 'over' : ''}>
              {total ? `${money(total.spent)} / ${money(total.limit)}` : '未设置'}
            </strong>
          )}
        </div>
        {total && !editing && (
          <>
            <div className="budget-track">
              <div
                className={`budget-fill ${total.over ? 'over' : total.ratio > 0.8 ? 'near' : ''}`}
                style={{ width: `${totalPct}%` }}
              />
            </div>
            <div className={`budget-remain ${total.over ? 'over' : ''}`}>
              {total.over
                ? `已超支 ${money(total.spent - total.limit)}`
                : `还可花 ${money(total.limit - total.spent)} · 已用 ${Math.round(total.ratio * 100)}%`}
            </div>
          </>
        )}
      </div>

      {overview.categories.length > 0 && (
        <div className="budget-cats">
          {overview.categories.map((u) => (
            <div key={u.category} className="budget-cat-row">
              <span className="budget-cat-name" style={{ color: u.color }}>{u.name}</span>
              {editing ? (
                <div className="budget-input-wrap">
                  <input
                    className="budget-input"
                    type="number"
                    min="0"
                    step="10"
                    value={draft[u.category] ?? ''}
                    onChange={(e) => setDraft({ ...draft, [u.category]: e.target.value })}
                  />
                  <span>元</span>
                </div>
              ) : (
                <>
                  <div className="budget-track small">
                    <div
                      className={`budget-fill ${u.over ? 'over' : u.ratio > 0.8 ? 'near' : ''}`}
                      style={{ width: `${Math.min(100, u.ratio * 100)}%`, background: u.over ? undefined : u.color }}
                    />
                  </div>
                  <span className={`budget-cat-amount ${u.over ? 'over' : ''}`}>
                    {money(u.spent)} / {money(u.limit)}
                  </span>
                  <button
                    className="budget-cat-del"
                    title="删除该分类预算"
                    aria-label="删除该分类预算"
                    onClick={() => {
                      const row = ofMonth.find((r) => r.category === u.category)
                      if (row) void remove(row.id)
                    }}
                  ><Trash2 size={13} /></button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div className="budget-add">
          <select
            className="setting-select"
            value={newCat}
            onChange={(e) => setNewCat(e.target.value)}
          >
            <option value="">选择分类</option>
            {available.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input
            className="budget-input"
            type="number"
            min="0"
            step="10"
            value={newAmount}
            onChange={(e) => setNewAmount(e.target.value)}
            placeholder="预算金额"
          />
          <button className="btn-ghost" onClick={() => void addNew()}><Plus size={13} /> 添加</button>
        </div>
      )}
    </section>
  )
}
