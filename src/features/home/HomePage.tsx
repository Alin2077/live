import { Suspense } from 'react'
import { allWidgets } from '@/core/registry'
import { lazyNamed } from '@/core/lazy'
import { LayoutGrid } from 'lucide-react'

const TodayDashboard = lazyNamed(() => import('./TodayDashboard'), 'TodayDashboard')

function greeting() {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

const dateText = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  weekday: 'long',
}).format(new Date())

export function HomePage() {
  const widgets = allWidgets()

  return (
    <div className="home">
      <div className="home-heading">
        <div>
          <h1>{greeting()}</h1>
          <p>{dateText} · 把今天过好，就是生活的样子</p>
        </div>
        <div className="home-date-badge">{new Date().getDate()}</div>
      </div>

      <Suspense fallback={<div className="today-dash-loading" />}>
        <TodayDashboard />
      </Suspense>

      <div className="home-section-label">模块概览</div>
      {widgets.length === 0 ? (
        <div className="empty-home">
          <LayoutGrid size={28} strokeWidth={1.5} />
          <h2>首页还是空的</h2>
          <p>在 features/ 下新增功能模块并在清单里声明 widgets，卡片会自动出现在这里。</p>
        </div>
      ) : (
        <div className="widget-grid">
          {widgets.map((widget) => {
            const Icon = widget.icon
            return (
              <section
                key={widget.id}
                className={`widget ${widget.span === 2 ? 'span-2' : ''}`}
              >
                <div className="widget-head">
                  <div className="widget-title">
                    {Icon && <Icon size={16} strokeWidth={1.9} />}
                    <span>{widget.title}</span>
                  </div>
                </div>
                <div className="widget-body">
                  <Suspense fallback={<div className="widget-loading" />}>
                    <widget.component />
                  </Suspense>
                </div>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
