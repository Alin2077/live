import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { Home, CheckSquare, CalendarDays, Flame, LayoutGrid, Settings2, X } from 'lucide-react'
import { modules } from '../registry'
import { useSettings } from '@/system'

/** 底部主入口：最常用的四个模块 + 更多 */
const PRIMARY = [
  { path: '/', label: '首页', icon: Home, end: true },
  { path: '/tasks', label: '任务', icon: CheckSquare, end: false },
  { path: '/calendar', label: '日程', icon: CalendarDays, end: false },
  { path: '/habits', label: '习惯', icon: Flame, end: false },
]

const PRIMARY_PATHS = new Set(PRIMARY.map((p) => p.path))

/** 只在 Capacitor 原生壳里出现；浏览器与桌面版由 CSS 隐藏 */
export function MobileNav() {
  const [moreOpen, setMoreOpen] = useState(false)
  const location = useLocation()
  const setPanelOpen = useSettings((s) => s.setPanelOpen)

  useEffect(() => {
    setMoreOpen(false)
  }, [location.pathname])

  const rest = modules.filter((m) => !PRIMARY_PATHS.has(`/${m.id}`))
  const moreActive = rest.some((m) => location.pathname === `/${m.id}`)

  return (
    <>
      <nav className="mobile-nav" aria-label="主导航">
        {PRIMARY.map(({ path, label, icon: Icon, end }) => (
          <NavLink
            key={path}
            to={path}
            end={end}
            className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
          >
            <Icon size={20} strokeWidth={1.8} />
            <span>{label}</span>
          </NavLink>
        ))}
        <button
          className={`mobile-nav-item ${moreActive ? 'active' : ''}`}
          onClick={() => setMoreOpen(true)}
        >
          <LayoutGrid size={20} strokeWidth={1.8} />
          <span>更多</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="mobile-more-backdrop" onClick={() => setMoreOpen(false)}>
          <div className="mobile-more" onClick={(e) => e.stopPropagation()}>
            <div className="mobile-more-head">
              <strong>全部功能</strong>
              <button className="icon-btn" onClick={() => setMoreOpen(false)} aria-label="关闭">
                <X size={18} />
              </button>
            </div>
            <div className="mobile-more-grid">
              {rest.map((m) => {
                const Icon = m.icon
                return (
                  <NavLink key={m.id} to={`/${m.id}`} className="mobile-more-item">
                    <span className="mobile-more-icon"><Icon size={20} strokeWidth={1.8} /></span>
                    <span>{m.name}</span>
                  </NavLink>
                )
              })}
            </div>
            <button
              className="mobile-more-settings"
              onClick={() => { setMoreOpen(false); setPanelOpen(true) }}
            >
              <Settings2 size={17} /> 系统设置
            </button>
          </div>
        </div>
      )}
    </>
  )
}
