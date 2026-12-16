import { NavLink } from 'react-router-dom'
import { Home } from 'lucide-react'
import { modulesByGroup } from '../registry'
import type { ModuleGroup } from '../types'
import { SettingsEntry } from '@/system'
import { BrandMark, BrandWordmark } from './Brand'

const GROUP_LABELS: Record<ModuleGroup, string> = {
  plan: '规划',
  record: '记录',
  insight: '洞察',
  system: '系统',
}

export function Sidebar() {
  const grouped = modulesByGroup()
  return (
    <aside className="sidebar">
      <div className="brand" title="LIVE · 生活规划">
        <div className="brand-mark"><BrandMark /></div>
        <div className="brand-text">
          <BrandWordmark />
          <span>生活规划</span>
        </div>
      </div>

      <nav className="nav">
        {/* 首页是固定入口，独立于分组之上，用分隔线与各分组隔开 */}
        <div className="nav-home-wrap">
          <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <Home size={18} strokeWidth={1.8} />
            <span>首页</span>
          </NavLink>
        </div>

        {(Object.keys(GROUP_LABELS) as ModuleGroup[]).map((group) => {
          const items = grouped[group]
          if (!items?.length) return null
          return (
            <div className="nav-group" key={group}>
              <div className="nav-group-label">{GROUP_LABELS[group]}</div>
              {items.map((mod) => {
                const Icon = mod.icon
                return (
                  <NavLink
                    key={mod.id}
                    to={`/${mod.id}`}
                    className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                    title={mod.description}
                  >
                    <Icon size={18} strokeWidth={1.8} />
                    <span>{mod.name}</span>
                  </NavLink>
                )
              })}
            </div>
          )
        })}
      </nav>

      <div className="sidebar-bottom">
        <SettingsEntry />
        <div className="sidebar-foot">
          <span className="status-dot" />
          本地存储 · 数据只在你设备上
        </div>
      </div>
    </aside>
  )
}
