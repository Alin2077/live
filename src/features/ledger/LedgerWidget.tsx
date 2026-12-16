import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Plus, TrendingDown, TrendingUp } from 'lucide-react'
import { useLedger, sortEntries, summarize, money, monthKeyOf, categoryDef } from './store'
import { useBudgets, budgetOverview } from './budgets'
import { dateKey } from '@/features/calendar/dateUtils'

/** 首页卡片：本月收支概览 + 最近几笔 */
export function LedgerWidget() {
  const { entries, load } = useLedger()
  const budgets = useBudgets()
  const navigate = useNavigate()

  useEffect(() => {
    void load()
    void budgets.load()
  }, [load, budgets.load])

  const month = monthKeyOf(dateKey(new Date()))
  const monthEntries = entries.filter((e) => monthKeyOf(e.date) === month)
  const summary = summarize(monthEntries)
  const recent = sortEntries(entries).slice(0, 4)
  const overview = budgetOverview(month, entries, budgets.rows)

  return (
    <div className="ledger-widget">
      <div className="ledger-widget-stats">
        <div className="ledger-widget-stat">
          <span className="ledger-widget-label"><TrendingDown size={12} /> 本月支出</span>
          <span className="ledger-widget-value expense">{money(summary.expense)}</span>
        </div>
        <div className="ledger-widget-stat">
          <span className="ledger-widget-label"><TrendingUp size={12} /> 本月收入</span>
          <span className="ledger-widget-value income">{money(summary.income)}</span>
        </div>
        <button className="ledger-widget-add" onClick={() => navigate('/ledger?new=1')}>
          <Plus size={14} /> 记一笔
        </button>
      </div>
      {overview.total && (
        <button
          className={`ledger-widget-budget ${overview.total.over ? 'over' : ''}`}
          onClick={() => navigate('/ledger')}
        >
          <span>{overview.total.over ? '本月已超预算' : '本月预算剩余'}</span>
          <strong>{money(Math.abs(overview.remaining ?? 0))}</strong>
        </button>
      )}
      {recent.length === 0 ? (
        <div className="quick-empty">还没有账目，点「记一笔」开始</div>
      ) : (
        <div className="quick-list">
          {recent.map((e) => {
            const d = e.date.slice(5).replace('-', '/')
            return (
              <button key={e.id} className="quick-row" onClick={() => navigate('/ledger')}>
                <span className="ledger-widget-date">{d}</span>
                <span className="ledger-widget-title">{e.note || categoryDef(e.category, e.type).name}</span>
                <span className={`ledger-widget-amount ${e.type}`}>
                  {e.type === 'income' ? '+' : '-'}{money(e.amount)}
                </span>
              </button>
            )
          })}
        </div>
      )}
      <button className="cal-widget-link" onClick={() => navigate('/ledger')}>
        查看全部账目 <ArrowRight size={13} />
      </button>
    </div>
  )
}
