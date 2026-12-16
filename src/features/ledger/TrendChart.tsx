import { money } from './store'
import type { TrendPoint } from './budgets'

/** 近 6 个月收支柱状图：纯 SVG，无第三方图表依赖 */
export function TrendChart({ points }: { points: TrendPoint[] }) {
  const max = Math.max(1, ...points.flatMap((p) => [p.income, p.expense]))
  const W = 600
  const H = 150
  const padTop = 14
  const baseY = H - 26
  const groupW = W / Math.max(points.length, 1)
  const barW = Math.min(18, groupW / 3.5)

  return (
    <svg className="trend-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="近几个月的收入与支出趋势">
      <line className="trend-axis" x1="0" y1={baseY} x2={W} y2={baseY} />
      {points.map((p, i) => {
        const cx = groupW * i + groupW / 2
        const incomeH = (p.income / max) * (baseY - padTop)
        const expenseH = (p.expense / max) * (baseY - padTop)
        return (
          <g key={p.month}>
            <rect
              className="trend-bar income"
              x={cx - barW - 3}
              y={baseY - incomeH}
              width={barW}
              height={incomeH}
              rx="3"
            >
              <title>{p.month} 收入 {money(p.income)}</title>
            </rect>
            <rect
              className="trend-bar expense"
              x={cx + 3}
              y={baseY - expenseH}
              width={barW}
              height={expenseH}
              rx="3"
            >
              <title>{p.month} 支出 {money(p.expense)}</title>
            </rect>
            <text className="trend-label" x={cx} y={H - 7} textAnchor="middle">{p.label}</text>
          </g>
        )
      })}
    </svg>
  )
}
