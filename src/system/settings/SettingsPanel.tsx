import { Suspense, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Settings2, Bell, MessageSquareWarning, Bug, ScrollText, Info, X, RotateCcw, Download,
  Database, Upload, Trash2, Keyboard, Undo2, AlertTriangle, Sparkles, Play, AlarmClock, Tags,
  SlidersHorizontal, Palette, RefreshCw, Wifi, Copy,
} from 'lucide-react'
import { useSettings, type Settings } from './store'
import { useNotifyStore, notify } from '../notify'
import { confirmDialog } from '../confirm'
import { handleException } from '../error'
import { useLogStore, logger, LEVEL_LABEL, type LogLevel } from '../logger'
import {
  createBackup, downloadBackup, readBackupFile, pickBackupFile, restoreBackup, backupSummary,
  type BackupFile, type RestoreMode,
} from '../backup'
import {
  listTrash, restoreEntry, purgeEntry, emptyTrash, describeEntry, type TrashEntry,
} from '../trash'
import {
  useShortcuts, listShortcuts, effectiveCombo, formatCombo, comboFromEvent, findConflicts,
} from '@/core/shortcuts'
import {
  usePrefs, CURRENCY_OPTIONS, CATEGORY_COLORS, dataStats, formatBytes,
  type CategoryType, type DataStats,
} from '../prefs'
import { lastBackupAt } from '../backup'
import { itemsWithTag, type LinkedItem } from '../links'
import { useTheme, type ThemeMode } from '@/core/theme'
import { isHandheld, isTauri, saveTextFile } from '@/core/platform'
import { lazyNamed } from '@/core/lazy'
import {
  checkForUpdate, currentVersion, installUpdate, openReleasePage,
  RELEASES_URL, type UpdateAvailability,
} from '@/core/updater'
import type { AutoUpdateMode } from '../prefs/store'
import { BrandMark } from '@/core/shell/Brand'
import { usePresence, useMotion, effectiveStyle, MOTION_STYLES } from '../motion'
import { useScheduleStore, REPEAT_LABEL, type RepeatRule } from '../scheduler'
import { useTags, TAG_COLORS } from '../tags'
import { useSync, DEFAULT_SYNC_PORT } from '../sync'
import type { NotifyType } from '../notify/types'

type Section = 'general' | 'prefs' | 'notify' | 'confirm' | 'error' | 'log' | 'motion' | 'schedule' | 'tags' | 'data' | 'sync' | 'trash' | 'shortcuts' | 'update' | 'about'

const SECTIONS: { id: Section; label: string; icon: typeof Bell }[] = [
  { id: 'general', label: '通用', icon: Settings2 },
  { id: 'prefs', label: '偏好', icon: SlidersHorizontal },
  { id: 'notify', label: '通知', icon: Bell },
  { id: 'confirm', label: '确认框', icon: MessageSquareWarning },
  { id: 'error', label: '异常处理', icon: Bug },
  { id: 'log', label: '日志记录', icon: ScrollText },
  { id: 'motion', label: '动效', icon: Sparkles },
  { id: 'schedule', label: '提醒', icon: AlarmClock },
  { id: 'tags', label: '标签', icon: Tags },
  { id: 'data', label: '数据备份', icon: Database },
  { id: 'sync', label: '局域网同步', icon: Wifi },
  { id: 'trash', label: '回收站', icon: Trash2 },
  { id: 'shortcuts', label: '快捷键', icon: Keyboard },
  { id: 'update', label: '更新', icon: RefreshCw },
  { id: 'about', label: '关于', icon: Info },
]

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      className={`toggle ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
      role="switch"
      aria-checked={checked}
    >
      <span className="toggle-knob" />
    </button>
  )
}

function Row({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="setting-row">
      <div className="setting-row-text">
        <div className="setting-row-title">{title}</div>
        {desc && <div className="setting-row-desc">{desc}</div>}
      </div>
      <div className="setting-row-control">{children}</div>
    </div>
  )
}

const NOTIFY_LABEL: Record<NotifyType, string> = {
  success: '成功通知', error: '失败通知', warning: '警告通知',
}

function GeneralSection() {
  const cfg = useSettings()
  const reset = cfg.reset
  return (
    <div className="settings-section">
      <h3>通用</h3>
      <Row title="显示开发者工具" desc="在面板中展示异常测试与日志导出入口">
        <Toggle checked={cfg.showDevTools} onChange={(v) => cfg.update({ showDevTools: v })} />
      </Row>
      <div className="settings-danger-zone">
        <button
          className="btn-ghost danger"
          onClick={async () => {
            const ok = await confirmDialog({
              title: '恢复默认设置',
              message: '这会把所有系统配置恢复为初始值，不影响你的业务数据。',
              tone: 'warning',
              confirmText: '恢复默认',
            })
            if (ok) {
              reset()
              notify.success('已恢复默认设置')
            }
          }}
        >
          <RotateCcw size={14} /> 恢复默认设置
        </button>
      </div>
    </div>
  )
}

function PrefsSection() {
  const prefs = usePrefs()
  const theme = useTheme()
  const [stats, setStats] = useState<DataStats | null>(null)
  const [catType, setCatType] = useState<CategoryType>('expense')
  const [catName, setCatName] = useState('')
  const [catColor, setCatColor] = useState(CATEGORY_COLORS[0])
  const [catError, setCatError] = useState('')

  useEffect(() => {
    void dataStats().then(setStats)
  }, [])

  const customs = prefs.customCategories[catType]
  const last = lastBackupAt()

  const addCat = (e: React.FormEvent) => {
    e.preventDefault()
    const created = prefs.addCategory(catType, catName, catColor)
    if (!created) {
      setCatError(catName.trim() ? '已有同名分类' : '请输入分类名称')
      return
    }
    setCatName('')
    setCatError('')
    notify.success('分类已添加', created.name)
  }

  return (
    <div className="settings-section">
      <h3>偏好</h3>
      <p className="demo-hint">这些设置决定你的数据怎么被记录与展示，会随「数据备份」一起导出。</p>

      <div className="settings-subhead">外观与习惯</div>
      <Row title="主题" desc="也可以点右上角的图标快速切换">
        <select
          className="setting-select"
          value={theme.mode}
          onChange={(e) => theme.setMode(e.target.value as ThemeMode)}
        >
          <option value="light">浅色</option>
          <option value="dark">深色</option>
          <option value="system">跟随系统</option>
        </select>
      </Row>
      <Row title="货币符号" desc="记账、复盘与搜索中的金额显示">
        <select
          className="setting-select"
          value={prefs.currency}
          onChange={(e) => prefs.update({ currency: e.target.value })}
        >
          {CURRENCY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Row>
      <Row title="一周起始日" desc="影响日历、热力图与周复盘">
        <select
          className="setting-select"
          value={prefs.weekStart}
          onChange={(e) => prefs.update({ weekStart: Number(e.target.value) as 0 | 1 })}
        >
          <option value={1}>周一</option>
          <option value={0}>周日</option>
        </select>
      </Row>
      <Row title="日程默认提醒" desc="点日程的提醒图标时自动预填的提前量">
        <select
          className="setting-select"
          value={prefs.defaultRemindMinutes}
          onChange={(e) => prefs.update({ defaultRemindMinutes: Number(e.target.value) })}
        >
          <option value={0}>不预填</option>
          <option value={10}>提前 10 分钟</option>
          <option value={30}>提前 30 分钟</option>
          <option value={60}>提前 1 小时</option>
          <option value={1440}>提前 1 天</option>
        </select>
      </Row>
      <Row title="备份提醒" desc="距上次导出超过设定天数时，启动时提示一次">
        <select
          className="setting-select"
          value={prefs.backupReminderDays}
          onChange={(e) => prefs.update({ backupReminderDays: Number(e.target.value) })}
        >
          <option value={0}>关闭</option>
          <option value={7}>超过 7 天</option>
          <option value={14}>超过 14 天</option>
          <option value={30}>超过 30 天</option>
        </select>
      </Row>

      <div className="settings-subhead">自定义记账分类</div>
      <p className="demo-hint">在内置分类之外追加自己的分类；已记账的记录仍能正常显示。</p>
      <div className="setting-inline" style={{ marginBottom: 10 }}>
        <select className="setting-select" value={catType} onChange={(e) => setCatType(e.target.value as CategoryType)}>
          <option value="expense">支出分类</option>
          <option value="income">收入分类</option>
        </select>
      </div>
      <form className="schedule-form" onSubmit={addCat}>
        <div className="schedule-form-row">
          <input
            className="schedule-input"
            value={catName}
            onChange={(e) => { setCatName(e.target.value); setCatError('') }}
            placeholder="新分类名称，例如：宠物、房租补贴"
          />
          <button type="submit" className="primary-action"><Palette size={14} /> 添加</button>
        </div>
        <div className="tag-color-picks" style={{ marginTop: 8 }}>
          {CATEGORY_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`tag-color-pick ${catColor === c ? 'active' : ''}`}
              style={{ background: c }}
              onClick={() => setCatColor(c)}
              aria-label={`颜色 ${c}`}
            />
          ))}
        </div>
      </form>
      {catError && <div className="setting-error"><AlertTriangle size={14} /> {catError}</div>}
      <div className="tag-manage-list" style={{ marginTop: 10 }}>
        {customs.length === 0 && <div className="log-empty">还没有自定义分类</div>}
        {customs.map((cat) => (
          <div key={cat.id} className="tag-manage-row">
            <span className="tag-dot" style={{ background: cat.color }} />
            <input
              className="tag-name-input"
              value={cat.name}
              onChange={(e) => prefs.updateCategory(catType, cat.id, { name: e.target.value })}
              aria-label="分类名称"
            />
            <div className="tag-color-picks">
              {CATEGORY_COLORS.map((c) => (
                <button
                  key={c}
                  className={`tag-color-pick ${cat.color === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => prefs.updateCategory(catType, cat.id, { color: c })}
                  aria-label={`颜色 ${c}`}
                />
              ))}
            </div>
            <button
              className="log-tool danger"
              onClick={async () => {
                const ok = await confirmDialog({
                  title: '删除分类？',
                  message: `「${cat.name}」将被移除；已使用它的账目会显示为「其他」，账目本身不受影响。`,
                  tone: 'warning',
                  confirmText: '删除分类',
                })
                if (ok) {
                  prefs.removeCategory(catType, cat.id)
                  notify.success('分类已删除')
                }
              }}
            ><Trash2 size={13} /></button>
          </div>
        ))}
      </div>

      <div className="settings-subhead">数据概览</div>
      <div className="backup-preview">
        <div className="backup-meta">
          <span>{stats ? `${stats.tables} 张表 · ${stats.rows} 条记录` : '正在统计…'}</span>
          <span>{stats ? `约 ${formatBytes(stats.bytes)}` : ''}</span>
        </div>
        <div className="backup-tables">
          {stats?.byTable.filter((t) => t.count > 0).map((t) => (
            <span key={t.name} className="backup-table-tag">{t.name} · {t.count}</span>
          ))}
          {stats && stats.rows === 0 && <span className="log-empty">还没有任何记录</span>}
        </div>
        <div className="setting-row-desc" style={{ marginTop: 8 }}>
          上次导出备份：{last ? new Date(last).toLocaleString('zh-CN') : '从未导出'}
        </div>
      </div>

      <div className="settings-danger-zone">
        <button
          className="btn-ghost danger"
          onClick={async () => {
            const ok = await confirmDialog({
              title: '恢复默认偏好？',
              message: '主题、货币、周起始日与自定义分类将回到初始值，业务数据不受影响。',
              tone: 'warning',
              confirmText: '恢复默认',
            })
            if (ok) { prefs.reset(); notify.success('偏好已恢复默认') }
          }}
        ><RotateCcw size={14} /> 恢复默认偏好</button>
      </div>
    </div>
  )
}

function NotifySection() {
  const cfg = useSettings()
  return (
    <div className="settings-section">
      <h3>通知</h3>
      <Row title="通知位置" desc="新通知出现的位置">
        <select
          className="setting-select"
          value={cfg.notifyPosition}
          onChange={(e) => cfg.update({ notifyPosition: e.target.value as Settings['notifyPosition'] })}
        >
          <option value="top-right">右上角</option>
          <option value="bottom-right">右下角</option>
          <option value="top-center">顶部居中</option>
        </select>
      </Row>
      <Row title="默认停留时长" desc="设为 0 表示常驻，鼠标悬停自动暂停计时">
        <div className="setting-inline">
          <input
            className="setting-number"
            type="number"
            min="0"
            step="500"
            value={cfg.notifyDuration}
            onChange={(e) => cfg.update({ notifyDuration: Math.max(0, Number(e.target.value)) })}
          />
          <span className="setting-unit">毫秒</span>
        </div>
      </Row>
      <Row title="最多同时显示" desc="超出后移除最早的通知">
        <input
          className="setting-number"
          type="number"
          min="1"
          max="20"
          value={cfg.notifyMax}
          onChange={(e) => cfg.update({ notifyMax: Math.min(20, Math.max(1, Number(e.target.value))) })}
        />
      </Row>
      <Row title="自动消失" desc="关闭后通知需手动关闭">
        <Toggle checked={cfg.notifyAutoDismiss} onChange={(v) => cfg.update({ notifyAutoDismiss: v })} />
      </Row>
      <Row title="默认显示复制按钮" desc="单条通知可单独覆盖此设置">
        <Toggle checked={cfg.notifyShowCopy} onChange={(v) => cfg.update({ notifyShowCopy: v })} />
      </Row>

      <div className="settings-subhead">允许的通知类型</div>
      {(Object.keys(NOTIFY_LABEL) as NotifyType[]).map((type) => (
        <Row key={type} title={NOTIFY_LABEL[type]}>
          <Toggle
            checked={cfg.notifyEnabled[type]}
            onChange={(v) => cfg.setNotifyEnabled(type, v)}
          />
        </Row>
      ))}

      <div className="settings-demo">
        <div className="settings-subhead">样式预览</div>
        <button className="demo-btn success" onClick={() => notify.success('保存成功', '你的更改已经保存到本地。')}>成功</button>
        <button className="demo-btn warning" onClick={() => notify.warning('注意', '磁盘空间即将不足，请及时清理。')}>警告</button>
        <button
          className="demo-btn danger"
          onClick={() => notify.error('操作失败', '无法完成请求的操作，请稍后重试。', {
            detail: 'Error: NETWORK_TIMEOUT\n  at request (app.ts:128:11)\n  at retry (app.ts:231:5)',
          })}
        >
          失败（带详情/复制）
        </button>
        <button className="demo-btn" onClick={() => {
          const id = notify.progress('正在同步数据', 0)
          let p = 0
          const timer = setInterval(() => {
            p += 20
            useNotifyStore.getState().setProgress(id, p)
            if (p >= 100) clearInterval(timer)
          }, 400)
        }}>进度</button>
      </div>
    </div>
  )
}

function ConfirmSection() {
  const cfg = useSettings()
  return (
    <div className="settings-section">
      <h3>确认框</h3>
      <Row title="显示详情区域" desc="确认框中带 detail 字段时展示可滚动详情">
        <Toggle checked={cfg.confirmShowDetail} onChange={(v) => cfg.update({ confirmShowDetail: v })} />
      </Row>
      <div className="settings-demo">
        <div className="settings-subhead">样式预览</div>
        <button className="demo-btn" onClick={async () => {
          const ok = await confirmDialog({ title: '普通确认', message: '这是一个普通的确认框，用于重要但非破坏性的操作。' })
          if (ok) notify.success('已确认', '你点击了确定')
        }}>普通确认</button>
        <button className="demo-btn danger" onClick={async () => {
          const ok = await confirmDialog({
            title: '删除这条数据？',
            message: '删除后无法恢复，请谨慎操作。',
            detail: '目标：示例数据 #1024\n影响范围：仅当前设备',
            tone: 'danger',
            confirmText: '确认删除',
          })
          if (ok) notify.success('已删除', '示例数据已移除')
        }}>危险确认</button>
        <button className="demo-btn warning" onClick={async () => {
          const ok = await confirmDialog({
            title: '清空所有记录',
            message: '这是不可撤销的操作。',
            tone: 'warning',
            requireText: '清空',
            confirmText: '我确认清空',
          })
          if (ok) notify.success('已清空', '日志记录已清空')
        }}>输入文字确认</button>
      </div>
    </div>
  )
}

function ErrorSection() {
  const cfg = useSettings()
  return (
    <div className="settings-section">
      <h3>异常处理</h3>
      <Row title="异常写入日志" desc="全局异常与未处理的 Promise 拒绝会记录到日志">
        <Toggle checked={cfg.errorLog} onChange={(v) => cfg.update({ errorLog: v })} />
      </Row>
      <Row title="异常弹通知" desc="出现异常时在右上角弹出可复制的失败通知">
        <Toggle checked={cfg.errorNotify} onChange={(v) => cfg.update({ errorNotify: v })} />
      </Row>
      {cfg.showDevTools && (
        <div className="settings-demo">
          <div className="settings-subhead">异常测试</div>
          <p className="demo-hint">下面的按钮会真实触发一次异常，用来验证捕获链路是否正常工作。</p>
          <button className="demo-btn danger" onClick={() => {
            handleException('模拟的运行时异常（来自设置面板测试）', 'Error: simulated failure\n  at SettingsPanel.tsx', 'demo')
          }}>触发全局异常</button>
          <button className="demo-btn danger" onClick={() => {
            Promise.reject(new Error('模拟的未处理 Promise 拒绝'))
          }}>触发未处理拒绝</button>
        </div>
      )}
    </div>
  )
}

const LEVELS: LogLevel[] = ['debug', 'info', 'warn', 'error']

function LogSection() {
  const { entries, paused, setMinLevel, setPaused, clear, exportText } = useLogStore()
  const cfg = useSettings()
  const [copied, setCopied] = useState(false)
  const filtered = entries.filter((e) => {
    const weight: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 }
    return weight[e.level] >= weight[cfg.logMinLevel]
  })

  const doExport = async () => {
    const text = exportText()
    if (!text) return
    await saveTextFile(
      `live-logs-${new Date().toISOString().slice(0, 10)}.txt`,
      text,
      'text/plain',
      [{ name: '文本文件', extensions: ['txt'] }],
    )
  }

  return (
    <div className="settings-section">
      <h3>日志记录</h3>
      <Row title="记录级别" desc="低于此级别的日志不写入">
        <select
          className="setting-select"
          value={cfg.logMinLevel}
          onChange={(e) => {
            const v = e.target.value as LogLevel
            cfg.update({ logMinLevel: v })
            setMinLevel(v)
          }}
        >
          {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}及以上</option>)}
        </select>
      </Row>
      <Row title="保留条数" desc="超出后丢弃最旧的记录">
        <input
          className="setting-number"
          type="number"
          min="20"
          max="5000"
          value={cfg.logLimit}
          onChange={(e) => {
            const v = Math.min(5000, Math.max(20, Number(e.target.value)))
            cfg.update({ logLimit: v })
            useLogStore.getState().setLimit(v)
          }}
        />
      </Row>
      <Row title="暂停记录" desc="临时停止写入日志">
        <Toggle checked={paused} onChange={setPaused} />
      </Row>

      <div className="log-toolbar">
        <span className="log-count">{filtered.length} 条记录</span>
        <button className="log-tool" onClick={() => void doExport()}><Download size={13} /> 导出</button>
        <button
          className="log-tool"
          onClick={async () => {
            const text = exportText()
            try {
              await navigator.clipboard.writeText(text)
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            } catch { /* 忽略 */ }
          }}
        >{copied ? '已复制' : '复制'}</button>
        <button
          className="log-tool danger"
          onClick={async () => {
            const ok = await confirmDialog({
              title: '清空日志？',
              message: '所有本地日志记录将被删除，此操作不可撤销。',
              tone: 'danger',
              confirmText: '清空日志',
            })
            if (ok) { clear(); notify.success('日志已清空') }
          }}
        >清空</button>
      </div>

      <div className="log-list">
        {filtered.length === 0 && <div className="log-empty">暂无日志记录</div>}
        {filtered.map((e) => (
          <div key={e.id} className={`log-item log-${e.level}`}>
            <div className="log-item-head">
              <span className="log-level">{LEVEL_LABEL[e.level]}</span>
              <span className="log-scope">{e.scope}</span>
              <span className="log-time">{new Date(e.timestamp).toLocaleTimeString('zh-CN')}</span>
            </div>
            <div className="log-message">{e.message}</div>
            {e.detail && <pre className="log-detail">{e.detail}</pre>}
          </div>
        ))}
      </div>
    </div>
  )
}

function MotionSection() {
  const motion = useMotion()
  const [previewKey, setPreviewKey] = useState(0)
  const applied = effectiveStyle(motion)

  return (
    <div className="settings-section">
      <h3>动效</h3>
      <p className="demo-hint">选择一种风格，设置面板开关、页面切换、分区切换会统一应用。改动即时生效，无需重启。</p>

      <div className="settings-subhead">动画风格</div>
      <div className="motion-styles">
        {MOTION_STYLES.map((s) => (
          <button
            key={s.id}
            className={`motion-style-card ${motion.style === s.id ? 'active' : ''}`}
            onClick={() => motion.setStyle(s.id)}
          >
            <span className={`motion-style-demo motion-style-demo--${s.id}`}>
              <span />
            </span>
            <span className="motion-style-name">{s.label}</span>
            <span className="motion-style-desc">{s.desc}</span>
          </button>
        ))}
      </div>
      {applied !== motion.style && (
        <div className="motion-note">
          当前系统启用了「减少动态效果」，实际以无动画显示。可在下方关闭跟随。
        </div>
      )}

      <div className="settings-subhead">动画时长</div>
      <Row title="持续时长" desc={`${motion.duration} 毫秒 · 数值越大越舒缓`}>
        <div className="setting-inline">
          <input
            type="range"
            min="60"
            max="800"
            step="20"
            value={motion.duration}
            onChange={(e) => motion.setDuration(Number(e.target.value))}
            className="motion-range"
          />
          <span className="setting-unit">{motion.duration}ms</span>
        </div>
      </Row>

      <div className="settings-subhead">应用范围</div>
      <Row title="设置面板开关" desc="打开与关闭设置面板时的进出动画">
        <Toggle checked={motion.animatePanel} onChange={(v) => motion.setAnchor('animatePanel', v)} />
      </Row>
      <Row title="页面切换" desc="在首页与各功能之间切换时的动画">
        <Toggle checked={motion.animatePage} onChange={(v) => motion.setAnchor('animatePage', v)} />
      </Row>
      <Row title="分区切换" desc="设置面板内左侧分区切换时的动画">
        <Toggle checked={motion.animateSection} onChange={(v) => motion.setAnchor('animateSection', v)} />
      </Row>
      <Row title="跟随系统减少动态" desc="系统开启减少动态效果时强制使用无动画">
        <Toggle checked={motion.respectSystem} onChange={motion.setRespectSystem} />
      </Row>

      <div className="settings-demo">
        <div className="settings-subhead">预览</div>
        <p className="demo-hint">点下面的按钮，观察左侧内容区按当前风格与时长播放一次进场动画。</p>
        <button className="demo-btn" onClick={() => setPreviewKey((k) => k + 1)}>
          <Play size={13} /> 播放一次
        </button>
        <div key={previewKey} className="motion-preview mx-anim">
          <Sparkles size={16} /> 动效预览内容
        </div>
      </div>
    </div>
  )
}

function ScheduleSection() {
  const store = useScheduleStore()
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [when, setWhen] = useState('')
  const [repeat, setRepeat] = useState<RepeatRule>('none')
  const [testSeconds, setTestSeconds] = useState(5)

  useEffect(() => {
    void store.load()
  }, [store.load])

  const addSchedule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !when) return
    const dueAt = new Date(when).getTime()
    if (Number.isNaN(dueAt)) return
    await store.add({ title: title.trim(), message: message.trim() || undefined, dueAt, repeat })
    setTitle('')
    setMessage('')
    setWhen('')
    setRepeat('none')
    notify.success('提醒已创建')
  }

  const fireTest = async () => {
    const dueAt = Date.now() + testSeconds * 1000
    await store.add({ title: '测试提醒', message: `${testSeconds} 秒前设置的测试提醒`, dueAt })
    notify.success('测试提醒已设置', `${testSeconds} 秒后会收到通知`)
  }

  const formatDue = (ts: number) =>
    new Date(ts).toLocaleString('zh-CN', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    })

  return (
    <div className="settings-section">
      <h3>提醒调度</h3>
      <p className="demo-hint">到点后自动弹出通知。支持仅一次、每天、每周重复；应用关闭期间错过的提醒会在重新打开时补发。</p>

      <div className="settings-subhead">新建提醒</div>
      <form className="schedule-form" onSubmit={addSchedule}>
        <input
          className="schedule-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="提醒标题，例如：喝水、周报"
        />
        <input
          className="schedule-input"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="备注（可选）"
        />
        <div className="schedule-form-row">
          <input
            className="schedule-input"
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
          <select className="setting-select" value={repeat} onChange={(e) => setRepeat(e.target.value as RepeatRule)}>
            {(Object.keys(REPEAT_LABEL) as RepeatRule[]).map((r) => (
              <option key={r} value={r}>{REPEAT_LABEL[r]}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="primary-action"><AlarmClock size={14} /> 添加提醒</button>
      </form>

      <div className="settings-demo">
        <div className="settings-subhead">快速测试</div>
        <p className="demo-hint">设一个几秒后的提醒，验证通知链路是否正常。</p>
        <div className="setting-inline">
          <input
            className="setting-number"
            type="number"
            min="1"
            max="120"
            value={testSeconds}
            onChange={(e) => setTestSeconds(Math.max(1, Math.min(120, Number(e.target.value))))}
          />
          <span className="setting-unit">秒后</span>
          <button className="demo-btn" onClick={() => void fireTest()}><Play size={13} /> 发一条测试提醒</button>
        </div>
      </div>

      <div className="settings-subhead">提醒列表（{store.schedules.length}）</div>
      <div className="log-list">
        {store.schedules.length === 0 && <div className="log-empty">还没有提醒</div>}
        {store.schedules.map((s) => (
          <div key={s.id} className={`trash-item ${s.enabled ? '' : 'schedule-disabled'}`}>
            <div className="trash-head">
              <span className="trash-title">{s.title}</span>
              <span className="log-scope">{REPEAT_LABEL[s.repeat]}</span>
              <span className="log-time">{formatDue(s.dueAt)}</span>
            </div>
            {s.message && <div className="setting-row-desc" style={{ marginTop: 5 }}>{s.message}</div>}
            <div className="trash-actions">
              <button
                className="log-tool"
                onClick={() => void store.toggle(s.id, !s.enabled)}
              >{s.enabled ? '暂停' : '启用'}</button>
              <button
                className="log-tool danger"
                onClick={() => void store.remove(s.id)}
              ><Trash2 size={13} /> 删除</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function TagSection() {
  const tags = useTags()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [viewTagId, setViewTagId] = useState<string | null>(null)
  const [linkedItems, setLinkedItems] = useState<LinkedItem[]>([])

  useEffect(() => {
    void tags.load()
  }, [tags.load])

  useEffect(() => {
    if (!viewTagId) { setLinkedItems([]); return }
    void itemsWithTag(viewTagId).then(setLinkedItems)
  }, [viewTagId, tags.links])

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const created = await tags.add(name)
    if (created) {
      setName('')
      notify.success('标签已创建', created.name)
    } else if (name.trim()) {
      notify.warning('标签已存在', '请使用不同的名称')
    }
  }

  const usageCount = (tagId: string) => tags.links.filter((l) => l.tagId === tagId).length

  return (
    <div className="settings-section">
      <h3>标签</h3>
      <p className="demo-hint">标签可跨模块使用：给任务等任意内容打上同一个标签，就能把它们串联起来。打标入口在各功能页面内。</p>

      <form className="schedule-form" onSubmit={add}>
        <div className="schedule-form-row">
          <input
            className="schedule-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="新标签名称"
          />
          <button type="submit" className="primary-action">创建标签</button>
        </div>
      </form>

      <div className="settings-subhead">全部标签（{tags.tags.length}）</div>
      <div className="tag-manage-list">
        {tags.tags.length === 0 && <div className="log-empty">还没有标签</div>}
        {tags.tags.map((tag) => (
          <div key={tag.id} className="tag-manage-row">
            <span className="tag-dot" style={{ background: tag.color }} />
            <input
              className="tag-name-input"
              value={tag.name}
              onChange={(e) => void tags.update(tag.id, { name: e.target.value })}
              aria-label="标签名称"
            />
            <div className="tag-color-picks">
              {TAG_COLORS.map((c) => (
                <button
                  key={c}
                  className={`tag-color-pick ${tag.color === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => void tags.update(tag.id, { color: c })}
                  aria-label={`颜色 ${c}`}
                />
              ))}
            </div>
            <span className="log-count">{usageCount(tag.id)} 处使用</span>
            <button
              className="log-tool danger"
              onClick={async () => {
                const ok = await confirmDialog({
                  title: '删除标签？',
                  message: `「${tag.name}」将从所有内容上移除，内容本身不受影响。`,
                  tone: 'warning',
                  confirmText: '删除标签',
                })
                if (ok) {
                  await tags.remove(tag.id)
                  notify.success('标签已删除')
                }
              }}
            ><Trash2 size={13} /></button>
          </div>
        ))}
      </div>

      <div className="settings-subhead">按标签查看内容</div>
      <p className="demo-hint">同一个标签下的任务、日程、习惯、笔记、账目与目标会一起列出，点一条可跳到对应页面。</p>
      <select
        className="setting-select"
        value={viewTagId ?? ''}
        onChange={(e) => setViewTagId(e.target.value || null)}
      >
        <option value="">选择一个标签</option>
        {tags.tags.map((tag) => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
      </select>
      {viewTagId && (
        <div className="log-list tag-link-list">
          {linkedItems.length === 0 && <div className="log-empty">这个标签下还没有内容</div>}
          {linkedItems.map((item) => (
            <button key={item.id} className="tag-link-row" onClick={() => navigate(item.path)}>
              <span className="tag-link-group">{item.group}</span>
              <span className="tag-link-title">{item.title}</span>
              <span className="tag-link-go">查看</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function DataSection() {
  const [includeSettings, setIncludeSettings] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [pending, setPending] = useState<BackupFile | null>(null)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<RestoreMode>('merge')
  const [restoreSettings, setRestoreSettings] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const summary = pending ? backupSummary(pending) : null

  const doExport = async () => {
    setExporting(true)
    try {
      const backup = await createBackup(includeSettings)
      const saved = await downloadBackup(backup)
      if (!saved) return // 用户在保存对话框里取消了
      logger.info('导出数据备份', 'backup')
      notify.success('备份已导出', `共 ${backupSummary(backup).rows} 条记录`)
    } catch (err) {
      handleException(`导出备份失败：${err instanceof Error ? err.message : String(err)}`, undefined, 'backup')
    } finally {
      setExporting(false)
    }
  }

  const onFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    try {
      setPending(await readBackupFile(file))
    } catch (err) {
      setPending(null)
      setError(err instanceof Error ? err.message : '读取备份文件失败')
    }
  }

  const doPickFile = async () => {
    if (!isTauri()) { fileRef.current?.click(); return }
    setError('')
    try {
      const backup = await pickBackupFile()
      if (backup) setPending(backup)
    } catch (err) {
      setPending(null)
      setError(err instanceof Error ? err.message : '读取备份文件失败')
    }
  }

  const doRestore = async () => {
    if (!pending) return
    const ok = await confirmDialog({
      title: mode === 'replace' ? '确认覆盖现有数据？' : '确认合并备份数据？',
      message: mode === 'replace'
        ? '当前所有数据将被备份内容替换，此操作不可撤销。建议先导出一份当前备份。'
        : '备份中的数据会按主键写入，同 id 的记录将被备份内容覆盖，其余数据保留。',
      tone: mode === 'replace' ? 'danger' : 'warning',
      confirmText: '开始恢复',
    })
    if (!ok) return
    setRestoring(true)
    try {
      const result = await restoreBackup(pending, { mode, restoreSettings })
      const total = Object.values(result.counts).reduce((sum, n) => sum + n, 0)
      logger.info(`恢复备份完成，写入 ${total} 条记录`, 'backup')
      notify.success('恢复完成', `已写入 ${total} 条记录`)
      setPending(null)
    } catch (err) {
      handleException(`恢复备份失败：${err instanceof Error ? err.message : String(err)}`, undefined, 'backup')
    } finally {
      setRestoring(false)
    }
  }

  return (
    <div className="settings-section">
      <h3>数据备份与恢复</h3>
      <p className="demo-hint">备份包含所有功能表的数据（以后新增功能会自动纳入），可导出保存到本机，或在误删、换设备后导入还原。</p>

      <div className="settings-subhead">导出备份</div>
      <Row title="包含系统设置" desc="通知、确认框、日志等配置一并写入备份">
        <Toggle checked={includeSettings} onChange={setIncludeSettings} />
      </Row>
      <button className="primary-action" onClick={doExport} disabled={exporting}>
        <Download size={14} /> {exporting ? '正在导出…' : '导出备份文件'}
      </button>

      <div className="settings-subhead">导入恢复</div>
      <input ref={fileRef} type="file" accept="application/json,.json" onChange={onFileChange} hidden />
      <button className="primary-action" onClick={() => void doPickFile()}>
        <Upload size={14} /> 选择备份文件
      </button>
      {error && <div className="setting-error"><AlertTriangle size={14} /> {error}</div>}
      {pending && summary && (
        <div className="backup-preview">
          <div className="backup-preview-head">备份摘要</div>
          <div className="backup-meta">
            <span>导出时间：{summary.date}</span>
            <span>{summary.tables} 张表 · {summary.rows} 条记录</span>
          </div>
          <div className="backup-tables">
            {Object.entries(pending.tables).map(([name, rows]) => (
              <span key={name} className="backup-table-tag">{name} · {rows.length}</span>
            ))}
          </div>
          <Row title="恢复方式" desc="合并保留现有数据，覆盖则完全还原到备份状态">
            <select className="setting-select" value={mode} onChange={(e) => setMode(e.target.value as RestoreMode)}>
              <option value="merge">合并</option>
              <option value="replace">覆盖</option>
            </select>
          </Row>
          <Row title="同时恢复系统设置" desc="用备份中的配置覆盖当前设置">
            <Toggle checked={restoreSettings} onChange={setRestoreSettings} />
          </Row>
          <button className="primary-action danger" onClick={doRestore} disabled={restoring}>
            <RotateCcw size={14} /> {restoring ? '正在恢复…' : '确认恢复'}
          </button>
        </div>
      )}
    </div>
  )
}

function TrashSection() {
  const [items, setItems] = useState<TrashEntry[]>([])
  const [loading, setLoading] = useState(true)

  const refresh = async () => {
    try {
      setItems(await listTrash())
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    void refresh()
  }, [])

  return (
    <div className="settings-section">
      <h3>回收站</h3>
      <p className="demo-hint">删除的数据会先进入回收站，可随时恢复。按 Ctrl / ⌘ + Z 可撤销最近一次删除（撤销记录仅在当前会话有效，刷新后仍可从回收站恢复）。</p>
      <div className="log-toolbar">
        <span className="log-count">{items.length} 条已删除记录</span>
        <button className="log-tool" onClick={() => void refresh()}><RotateCcw size={13} /> 刷新</button>
        <button
          className="log-tool danger"
          onClick={async () => {
            if (!items.length) return
            const ok = await confirmDialog({
              title: '清空回收站？',
              message: `${items.length} 条记录将被彻底删除，无法再恢复。`,
              tone: 'danger',
              confirmText: '彻底清空',
            })
            if (ok) {
              await emptyTrash()
              await refresh()
            }
          }}
        ><Trash2 size={13} /> 清空</button>
      </div>
      <div className="log-list">
        {!loading && items.length === 0 && <div className="log-empty">回收站是空的</div>}
        {items.map((entry) => {
          const { title, tableLabel } = describeEntry(entry)
          return (
            <div key={entry.id} className="trash-item">
              <div className="trash-head">
                <span className="trash-title">{title}</span>
                <span className="log-scope">{tableLabel}</span>
                <span className="log-time">{new Date(entry.deletedAt).toLocaleString('zh-CN')}</span>
              </div>
              <div className="trash-actions">
                <button
                  className="log-tool"
                  onClick={async () => {
                    if (await restoreEntry(entry.id)) await refresh()
                  }}
                ><Undo2 size={13} /> 恢复</button>
                <button
                  className="log-tool danger"
                  onClick={async () => {
                    await purgeEntry(entry.id)
                    await refresh()
                  }}
                ><Trash2 size={13} /> 彻底删除</button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function ShortcutsSection() {
  const shortcutsState = useShortcuts()
  const [capturing, setCapturing] = useState<string | null>(null)
  const [captureError, setCaptureError] = useState('')
  const shortcuts = listShortcuts()
  const conflicts = findConflicts()
  void shortcutsState.version

  useEffect(() => {
    if (!capturing) return
    const onKey = (event: KeyboardEvent) => {
      // 捕获阶段拦截，避免按键同时触发真实快捷键或关闭设置面板
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') {
        setCapturing(null)
        setCaptureError('')
        return
      }
      const combo = comboFromEvent(event)
      if (!combo.includes('+')) {
        setCaptureError('请使用带 Ctrl / Alt / Shift 的组合键')
        return
      }
      useShortcuts.getState().rebind(capturing, combo)
      setCapturing(null)
      setCaptureError('')
      notify.success('快捷键已更新', formatCombo(combo))
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [capturing])

  return (
    <div className="settings-section">
      <h3>快捷键</h3>
      <p className="demo-hint">所有功能都可注册自己的快捷键，这里统一查看与修改。点击「修改」后按下新的组合键即可绑定。</p>
      <div className="log-toolbar">
        <span className="log-count">{shortcuts.length} 个快捷键</span>
        <button
          className="log-tool"
          onClick={async () => {
            const ok = await confirmDialog({
              title: '恢复默认快捷键？',
              message: '所有自定义绑定将被清除。',
              tone: 'warning',
              confirmText: '恢复默认',
            })
            if (ok) {
              useShortcuts.getState().resetAll()
              notify.success('快捷键已恢复默认')
            }
          }}
        ><RotateCcw size={13} /> 全部重置</button>
      </div>
      {captureError && <div className="setting-error"><AlertTriangle size={14} /> {captureError}</div>}
      {conflicts.map((c) => (
        <div key={c.combo} className="setting-error">
          <AlertTriangle size={14} /> {formatCombo(c.combo)} 存在冲突，命中时以先注册者为准
        </div>
      ))}
      <div className="shortcut-list">
        {shortcuts.map((s) => {
          const conflict = conflicts.find((c) => c.ids.includes(s.id))
          const customized = !!shortcutsState.bindings[s.id]
          return (
            <div className="shortcut-row" key={s.id}>
              <div className="shortcut-info">
                <div className="shortcut-label">{s.label}{conflict && <span className="shortcut-warn">冲突</span>}</div>
                <div className="setting-row-desc">{s.group}{s.description ? ` · ${s.description}` : ''}</div>
              </div>
              {capturing === s.id ? (
                <span className="shortcut-capturing">请按下组合键…</span>
              ) : (
                <kbd className="shortcut-key">{formatCombo(effectiveCombo(s.id))}</kbd>
              )}
              <div className="shortcut-actions">
                <button
                  className="log-tool"
                  onClick={() => {
                    if (capturing === s.id) {
                      setCapturing(null)
                    } else {
                      setCaptureError('')
                      setCapturing(s.id)
                    }
                  }}
                >{capturing === s.id ? '取消' : '修改'}</button>
                {customized && (
                  <button
                    className="log-tool"
                    onClick={() => useShortcuts.getState().resetBinding(s.id)}
                  >重置</button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function UpdateSection() {
  const prefs = usePrefs()
  const [version, setVersion] = useState('…')
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState<UpdateAvailability | null>(null)
  const [installing, setInstalling] = useState(false)
  const [percent, setPercent] = useState(0)

  useEffect(() => { void currentVersion().then(setVersion) }, [])

  const doCheck = async () => {
    setChecking(true)
    setResult(null)
    setPercent(0)
    try { setResult(await checkForUpdate()) } finally { setChecking(false) }
  }

  const doInstall = async () => {
    setInstalling(true)
    setPercent(0)
    try {
      await installUpdate(({ downloaded, total }) => {
        setPercent(total ? Math.min(100, Math.round((downloaded / total) * 100)) : 0)
      })
      notify.success('更新已安装', '安装程序启动后应用会自动重启')
    } catch (e) {
      notify.error('更新失败', e instanceof Error ? e.message : String(e))
    } finally { setInstalling(false) }
  }

  const tagUrl = result?.available
    ? `${RELEASES_URL}/tag/${encodeURIComponent(result.version)}`
    : RELEASES_URL

  return (
    <div className="settings-section">
      <h3>应用更新</h3>
      <Row title="当前版本" desc="桌面版取安装包版本，网页 / 安卓取构建版本">
        <strong className="update-version">v{version}</strong>
      </Row>
      <Row title="启动时自动检查" desc="只访问 GitHub Releases，不上传任何本地数据">
        <select
          className="setting-select"
          value={prefs.autoUpdate}
          onChange={(e) => prefs.update({ autoUpdate: e.target.value as AutoUpdateMode })}
        >
          <option value="off">关闭</option>
          <option value="notify">检查并提示（推荐）</option>
          <option value="auto">自动下载并安装</option>
        </select>
      </Row>
      <div className="setting-inline" style={{ marginTop: 14 }}>
        <button className="primary-action" onClick={() => void doCheck()} disabled={checking || installing}>
          <RefreshCw size={14} /> {checking ? '检查中…' : '检查更新'}
        </button>
        <button className="btn-ghost" onClick={() => openReleasePage()}>发布页</button>
      </div>

      {result?.error && (
        <div className="setting-error" style={{ marginTop: 12 }}>
          <AlertTriangle size={14} /> 检查失败：{result.error}
        </div>
      )}
      {result && !result.error && !result.available && (
        <div className="update-ok">当前已是最新版本</div>
      )}
      {result?.available && (
        <>
          <div className="settings-subhead">发现新版本 {result.version}</div>
          {result.date && <p className="demo-hint">发布于 {new Date(result.date).toLocaleString('zh-CN')}</p>}
          {result.notes && <pre className="update-notes">{result.notes.slice(0, 1200)}</pre>}
          {installing && (
            <div className="update-progress">
              <div className="update-progress-track">
                <div className="update-progress-bar" style={{ width: `${percent}%` }} />
              </div>
              <span>{percent}%</span>
            </div>
          )}
          <div className="setting-inline" style={{ marginTop: 10 }}>
            {result.mode === 'tauri' ? (
              <button className="primary-action" onClick={() => void doInstall()} disabled={installing}>
                {installing ? '正在更新…' : '立即更新并重启'}
              </button>
            ) : (
              <button className="primary-action" onClick={() => openReleasePage(tagUrl)}>前往下载新版本</button>
            )}
          </div>
          {result.mode === 'external' && (
            <p className="demo-hint" style={{ marginTop: 8 }}>
              网页版刷新即可用新版；安卓需下载 APK 后手动安装。
            </p>
          )}
        </>
      )}
      <div className="about-note" style={{ marginTop: 16 }}>
        桌面版更新包由 Tauri 签名校验，清单来自 {RELEASES_URL}/latest/download/latest.json。
      </div>
    </div>
  )
}

// 二维码面板体积不小（生成与解码库），用的时候才加载。
// 顶层调用必须标 PURE：否则打包器会认为它有副作用，把整个设置面板拖进主包。
const QrSendPanel = /*#__PURE__*/ lazyNamed<React.ComponentType>(() => import('../sync/qr/QrSendPanel'), 'QrSendPanel')
const QrReceivePanel = /*#__PURE__*/ lazyNamed<React.ComponentType>(() => import('../sync/qr/QrReceivePanel'), 'QrReceivePanel')

function SyncSection() {
  const sync = useSync()
  const desktop = isTauri()
  const [host, setHost] = useState('')
  const [port, setPort] = useState(String(DEFAULT_SYNC_PORT))
  const [pin, setPin] = useState('')
  const [name, setName] = useState(sync.deviceName)

  useEffect(() => { void sync.refreshHost() }, [])

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify.success('已复制', text)
    } catch {
      notify.warning('复制失败', '请手动选中地址复制')
    }
  }

  const when = (ts: number) => (ts > 0 ? new Date(ts).toLocaleString('zh-CN') : '从未同步')

  const pair = async () => {
    const ok = await sync.pairAndSync(host, Number(port) || DEFAULT_SYNC_PORT, pin)
    if (ok) {
      setPin('')
      notify.success('配对成功', '已完成第一次全量同步')
    }
  }

  const result = sync.lastResult

  return (
    <div className="settings-section">
      <h3>局域网同步</h3>
      <p className="demo-hint">
        两台设备连同一个 WiFi 就能互通数据，不需要云端，也不产生外网流量。
        桌面端当主机，手机端当客户端；同一台设备需要保持应用在前台才会同步。
      </p>

      <Row title="本机名称" desc="同步时对方看到的名字">
        <input
          className="setting-input"
          value={name}
          maxLength={24}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => sync.setDeviceName(name)}
        />
      </Row>

      {desktop ? (
        <>
          <div className="settings-subhead">这台电脑（主机）</div>
          <Row
            title="同步服务"
            desc={sync.hostRunning
              ? `正在监听 ${sync.hostPort} 端口，手机端可随时连接`
              : '开启后手机端才能连上来；关闭应用窗口服务即停止'}
          >
            {sync.hostRunning ? (
              <button className="btn-ghost" onClick={() => void sync.stopHost()} disabled={sync.busy}>
                停止
              </button>
            ) : (
              <button className="primary-action" onClick={() => void sync.startHost()} disabled={sync.busy}>
                <Wifi size={14} /> {sync.busy ? '开启中…' : '开启同步服务'}
              </button>
            )}
          </Row>

          {sync.hostRunning && (
            <>
              <Row title="配对码" desc="手机端首次连接时输入，配对后不再需要">
                <div className="setting-inline">
                  <strong className="sync-pin">{sync.pin}</strong>
                  <button className="btn-ghost" onClick={() => sync.regeneratePin()}>换一个</button>
                </div>
              </Row>
              <Row title="地址" desc="手机端「地址」里填下面任意一个">
                <div className="setting-inline">
                  {sync.hostIps.length === 0 && <span className="setting-unit">未检测到局域网地址</span>}
                  {sync.hostIps.map((ip) => (
                    <button
                      key={ip}
                      className="sync-address"
                      onClick={() => void copy(`${ip}:${sync.hostPort}`)}
                      title="点击复制"
                    >
                      {ip}:{sync.hostPort} <Copy size={12} />
                    </button>
                  ))}
                </div>
              </Row>

              <div className="settings-subhead">已配对设备</div>
              {sync.clients.length === 0 ? (
                <p className="demo-hint">还没有设备配对。在手机端打开「设置 → 局域网同步」，填上面的地址和配对码。</p>
              ) : (
                <div className="sync-list">
                  {sync.clients.map((c) => (
                    <div className="sync-device" key={c.token}>
                      <div className="sync-device-info">
                        <div className="sync-device-name">{c.name}</div>
                        <div className="sync-device-meta">
                          配对于 {new Date(c.pairedAt).toLocaleString('zh-CN')} · 上次同步 {when(c.lastSyncAt)}
                        </div>
                      </div>
                      <button className="btn-ghost danger" onClick={() => sync.revokeClient(c.token)}>
                        移除
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="about-note">
                首次开启时 Windows 会弹出防火墙提示，请选择「允许访问」，否则手机端连不上。
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <div className="settings-subhead">连接桌面端</div>
          <Row title="地址" desc="桌面端「局域网同步」里显示的 IP，不含端口">
            <input
              className="setting-input"
              placeholder="192.168.1.10"
              value={host}
              onChange={(e) => setHost(e.target.value)}
            />
          </Row>
          <Row title="端口" desc={`默认 ${DEFAULT_SYNC_PORT}，与桌面端保持一致`}>
            <input
              className="setting-number"
              value={port}
              inputMode="numeric"
              onChange={(e) => setPort(e.target.value.replace(/[^\d]/g, ''))}
            />
          </Row>
          <Row title="配对码" desc="桌面端显示的 6 位数字">
            <input
              className="setting-input"
              placeholder="6 位数字"
              value={pin}
              inputMode="numeric"
              maxLength={6}
              onChange={(e) => setPin(e.target.value.replace(/[^\d]/g, ''))}
            />
          </Row>
          <div className="setting-inline" style={{ marginTop: 12 }}>
            <button className="primary-action" onClick={() => void pair()} disabled={sync.busy}>
              <Wifi size={14} /> {sync.busy ? '连接中…' : '配对并同步'}
            </button>
            {sync.hosts.length > 0 && (
              <button className="btn-ghost" onClick={() => void sync.syncNow()} disabled={sync.busy}>
                <RefreshCw size={14} /> 立即同步
              </button>
            )}
          </div>

          {sync.hosts.length > 0 && (
            <>
              <div className="settings-subhead">已配对的桌面</div>
              <div className="sync-list">
                {sync.hosts.map((h) => (
                  <div className="sync-device" key={h.id}>
                    <div className="sync-device-info">
                      <div className="sync-device-name">{h.name}</div>
                      <div className="sync-device-meta">
                        {h.host}:{h.port} · 上次同步 {when(h.lastSyncAt)}
                      </div>
                    </div>
                    <div className="setting-inline">
                      <button
                        className="btn-ghost"
                        onClick={() => void sync.syncNow(h.id)}
                        disabled={sync.busy}
                      >
                        同步
                      </button>
                      <button className="btn-ghost danger" onClick={() => sync.removeHost(h.id)}>
                        移除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="setting-inline" style={{ marginTop: 10 }}>
                <button
                  className="btn-ghost"
                  onClick={() => { sync.requestFullResync(); void sync.syncNow() }}
                  disabled={sync.busy}
                >
                  全量重新同步
                </button>
              </div>
            </>
          )}
        </>
      )}

      {sync.lastError && (
        <div className="setting-error" style={{ marginTop: 12 }}>
          <AlertTriangle size={14} /> {sync.lastError}
        </div>
      )}
      {result && !sync.lastError && (
        <div className="sync-result">
          最近一次同步（{new Date(result.at).toLocaleString('zh-CN')}
          {result.full ? ' · 全量' : ' · 增量'}）：
          新增 {result.inserted} · 更新 {result.updated} · 删除 {result.deleted} · 跳过 {result.skipped}
          <br />
          发出 {result.sent} 条，收到 {result.received} 条
          {Math.abs(result.skewMs) > 60_000 && (
            <div className="sync-warn">
              两台设备时间相差 {Math.round(Math.abs(result.skewMs) / 1000)} 秒，
              冲突时可能判断错先后，建议先校准系统时间。
            </div>
          )}
        </div>
      )}
      <div className="about-note" style={{ marginTop: 16 }}>
        同步只交换任务、日程、习惯、笔记、记账、目标、纪念日等业务数据；
        主题、货币、分类等偏好与系统设置各设备独立。删除会同步到另一端，请谨慎批量清理。
      </div>

      <Suspense fallback={<div className="demo-hint" style={{ marginTop: 16 }}>二维码组件加载中…</div>}>
        {!isHandheld() && <QrSendPanel />}
        {isHandheld() && <QrReceivePanel />}
      </Suspense>
    </div>
  )
}

function AboutSection() {
  return (
    <div className="settings-section">
      <h3>关于 Live</h3>
      <div className="about-card">
        <div className="about-logo"><BrandMark /></div>
        <div>
          <div className="about-title">生活规划 · 内核骨架</div>
          <div className="about-sub">版本 0.1.0 · 本地优先，数据只在你设备上</div>
        </div>
      </div>
      <div className="about-list">
        {[
          ['技术栈', 'Vite · React · TypeScript · Dexie(IndexedDB) · Zustand'],
          ['架构', '应用外壳 + 可插拔功能模块 + 共享基础设施'],
          ['数据存储', 'IndexedDB，位于当前浏览器/设备本地'],
          ['命令面板', 'Ctrl / Cmd + K 快速跳转与操作'],
        ].map(([title, desc]) => (
          <div className="about-info-row" key={title}>
            <span className="about-info-title">{title}</span>
            <span className="about-info-desc">{desc}</span>
          </div>
        ))}
      </div>
      <div className="about-note">
        提示：系统服务（通知、确认框、异常、日志）都放在 src/system/ 下，任意功能模块可直接调用其命令式 API。
      </div>
    </div>
  )
}

const SECTION_COMPONENTS: Record<Section, () => React.JSX.Element> = {
  general: GeneralSection,
  prefs: PrefsSection,
  notify: NotifySection,
  confirm: ConfirmSection,
  error: ErrorSection,
  log: LogSection,
  motion: MotionSection,
  schedule: ScheduleSection,
  tags: TagSection,
  data: DataSection,
  sync: SyncSection,
  trash: TrashSection,
  shortcuts: ShortcutsSection,
  update: UpdateSection,
  about: AboutSection,
}

export function SettingsPanel() {
  const { panelOpen, setPanelOpen } = useSettings()
  const [section, setSection] = useState<Section>('general')
  const { mounted, closing } = usePresence(panelOpen)

  useEffect(() => {
    if (!panelOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPanelOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panelOpen, setPanelOpen])

  if (!mounted) return null
  const Active = SECTION_COMPONENTS[section]
  const exitClass = closing ? 'is-closing' : ''

  return (
    <div
      className={`settings-backdrop ${exitClass}`}
      onMouseDown={() => setPanelOpen(false)}
    >
      <div
        className={`settings-panel mx-anim mx-anim--panel ${exitClass}`}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="settings-header">
          <div className="settings-header-title">
            <Settings2 size={18} strokeWidth={1.8} />
            <strong>系统设置</strong>
          </div>
          <button className="icon-btn" onClick={() => setPanelOpen(false)} aria-label="关闭设置">
            <X size={17} />
          </button>
        </div>
        <div className="settings-body">
          <nav className="settings-nav">
            {SECTIONS.map((s) => {
              const Icon = s.icon
              return (
                <button
                  key={s.id}
                  className={`settings-nav-item ${section === s.id ? 'active' : ''}`}
                  onClick={() => setSection(s.id)}
                  title={s.label}
                  aria-label={s.label}
                >
                  <Icon size={16} strokeWidth={1.8} />
                  <span>{s.label}</span>
                </button>
              )
            })}
          </nav>
          <div className="settings-content">
            <div key={section} className="mx-anim mx-anim--section">
              <Active />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

