import { Settings2 } from 'lucide-react'
import { useSettings } from './store'

/** 左下角入口按钮，与功能导航视觉上分开；保持轻量，避免把设置面板拉进主包 */
export function SettingsEntry() {
  const setPanelOpen = useSettings((s) => s.setPanelOpen)
  return (
    <button className="settings-entry" onClick={() => setPanelOpen(true)} title="系统设置">
      <Settings2 size={17} strokeWidth={1.9} />
      <span>系统设置</span>
      <span className="settings-entry-badge">SYS</span>
    </button>
  )
}
