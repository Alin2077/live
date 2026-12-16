import { Suspense, useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Command, Moon, Sun, Monitor } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { MobileNav } from './MobileNav'
import { CommandPalette } from '../CommandPalette'
import { useTheme, type ThemeMode } from '../theme'
import { modules } from '../registry'
import { registerShortcut } from '../shortcuts'
import { undoLast } from '@/data/db'
import { NotifyHost, ConfirmHost, notify, usePrefs, lastBackupAt, useSettings } from '@/system'
import { lazyNamed } from '../lazy'
import { isCapacitor, syncStatusBar } from '../platform'

const THEME_ICONS = { light: Sun, dark: Moon, system: Monitor }

/** 设置面板只在第一次打开时才加载，避免把大量系统配置代码放进主包 */
const SettingsPanel = lazyNamed(() => import('@/system/settings/SettingsPanel'), 'SettingsPanel')

export function Shell() {
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const panelOpen = useSettings((s) => s.panelOpen)
  const { mode, setMode } = useTheme()
  const location = useLocation()
  const navigate = useNavigate()
  const ThemeIcon = THEME_ICONS[mode]

  useEffect(() => {
    // 全局跳转事件：通知里的「查看」等操作通过它导航，避免 UI 层耦合路由
    const onNavigate = (e: Event) => {
      const path = (e as CustomEvent<string>).detail
      if (path) navigate(path)
    }
    window.addEventListener('live:navigate', onNavigate)
    return () => window.removeEventListener('live:navigate', onNavigate)
  }, [navigate])

  useEffect(() => {
    if (panelOpen) setSettingsLoaded(true)
  }, [panelOpen])

  useEffect(() => {
    // 安卓状态栏跟随明暗主题；系统主题在「跟随系统」模式下也要响应
    if (!isCapacitor()) return
    const sync = () => syncStatusBar(document.documentElement.dataset.theme === 'dark')
    const timer = window.setTimeout(sync, 0)
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', sync)
    return () => {
      window.clearTimeout(timer)
      mq.removeEventListener('change', sync)
    }
  }, [mode])

  useEffect(() => {
    // 距上次备份过久时提醒一次；在「偏好」里可设置天数或关闭
    const days = usePrefs.getState().backupReminderDays
    if (days <= 0) return
    const last = lastBackupAt()
    const overdue = last === null || Date.now() - last > days * 24 * 60 * 60 * 1000
    if (!overdue) return
    const timer = window.setTimeout(() => {
      notify.warning(
        '该备份数据了',
        last === null ? '还没有导出过备份，建议到「系统设置 → 数据备份」保存一份。'
          : `距上次备份已超过 ${days} 天，建议导出一份当前数据。`,
      )
    }, 2500)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    // 快捷键统一注册，设置面板会自动列出并允许用户重新绑定
    const offPalette = registerShortcut({
      id: 'app.command-palette',
      label: '打开命令面板',
      group: '全局',
      defaultCombo: 'mod+k',
      description: '快速跳转与执行功能',
      run: () => setPaletteOpen((v) => !v),
    })
    const offUndo = registerShortcut({
      id: 'app.undo-delete',
      label: '撤销上一次删除',
      group: '全局',
      defaultCombo: 'mod+z',
      description: '从回收站恢复最近删除的数据',
      run: () => {
        void undoLast().then((entry) => {
          if (!entry) return
          let name = '数据'
          try {
            name = (JSON.parse(entry.payload) as { title?: string }).title ?? '数据'
          } catch { /* 用默认名称 */ }
          notify.success('已撤销删除', `「${name}」已恢复到原位`)
        })
      },
    })
    return () => {
      offPalette()
      offUndo()
    }
  }, [])

  const current = modules.find((m) => location.pathname === `/${m.id}`)
  const title = location.pathname === '/' ? '首页' : (current?.name ?? 'Live')

  const cycleTheme = () => {
    const order: ThemeMode[] = ['light', 'dark', 'system']
    setMode(order[(order.indexOf(mode) + 1) % order.length])
  }

  return (
    <div className="app-shell">
      <Sidebar />
      <MobileNav />
      <div className="main-column">
        <header className="topbar">
          <div className="topbar-title">{title}</div>
          <div className="topbar-actions">
            <button className="icon-btn" onClick={cycleTheme} title="切换主题">
              <ThemeIcon size={18} strokeWidth={1.8} />
            </button>
            <button className="command-trigger" onClick={() => setPaletteOpen(true)}>
              <Command size={15} strokeWidth={1.8} />
              <span>快速跳转</span>
              <kbd>Ctrl K</kbd>
            </button>
          </div>
        </header>
        <main className="content">
          <div key={location.pathname} className="mx-anim mx-anim--page page-transition">
            <Outlet />
          </div>
        </main>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <NotifyHost />
      <ConfirmHost />
      <Suspense fallback={null}>{settingsLoaded && <SettingsPanel />}</Suspense>
    </div>
  )
}
