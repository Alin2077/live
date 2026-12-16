import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  NotebookPen, Plus, Search, Pin, Trash2, Tag, Bell, X, Check,
  CalendarDays, Save, Smile,
} from 'lucide-react'
import { useNotes, sortNotes } from './store'
import type { NoteRow } from '@/data/db'
import { useTags } from '@/system/tags'
import { useScheduleStore } from '@/system/scheduler'
import { notify, confirmDialog } from '@/system'
import { dateKey, fromDateKey } from '@/features/calendar/dateUtils'

/** 心情选项 */
const MOODS = [
  '😊', '😄', '🥰', '😌', '😐', '😔', '😢', '😤', '😡', '😴', '🤔', '😰',
]

interface Draft {
  title: string
  content: string
  date: string
  mood: string
}

function toDraft(note: NoteRow): Draft {
  return { title: note.title, content: note.content, date: note.date, mood: note.mood ?? '' }
}

/** 相对日期的可读标签 */
function dateLabel(date: string): string {
  const today = dateKey(new Date())
  if (date === today) return '今天'
  const d = fromDateKey(date)
  const yesterday = fromDateKey(today)
  yesterday.setDate(yesterday.getDate() - 1)
  if (date === dateKey(yesterday)) return '昨天'
  return new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(d)
}

/** 取正文摘要：优先首行，最多 60 字 */
function excerpt(content: string): string {
  const first = content.split('\n').find((l) => l.trim()) ?? ''
  return first.length > 60 ? `${first.slice(0, 60)}…` : first
}

export function NotesPage() {
  const { notes, load, add, update, remove, togglePin } = useNotes()
  const tags = useTags()
  const schedules = useScheduleStore()
  const [params, setParams] = useSearchParams()

  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  /** 是否处于「新建草稿」态：只编辑不落库，保存后才创建笔记 */
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [dirty, setDirty] = useState(false)
  const [tagOpen, setTagOpen] = useState(false)
  const [remindOpen, setRemindOpen] = useState(false)
  const [remindWhen, setRemindWhen] = useState('')
  const draftIdRef = useRef<string | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void load()
    void tags.load()
    void schedules.load()
  }, [load, tags.load, schedules.load])

  const sorted = useMemo(() => sortNotes(notes), [notes])
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return sorted
    return sorted.filter((n) =>
      n.title.toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q),
    )
  }, [sorted, query])

  // 深链 ?focus= 打开指定笔记
  useEffect(() => {
    const focus = params.get('focus')
    if (focus && notes.some((n) => n.id === focus)) setSelectedId(focus)
  }, [params, notes])

  // 默认选中第一条（新建草稿时不抢焦点）。必须排在 ?new=1 之前：
  // 首次挂载带 ?new=1 时，本 effect 拿到的还是初始闭包，会先选中第一条，
  // 随后 ?new=1 的 openNewDraft 再把它纠正为草稿态。
  useEffect(() => {
    if (creating || selectedId || sorted.length === 0) return
    setSelectedId(sorted[0].id)
  }, [creating, selectedId, sorted])

  // 深链 ?new=1 进入新建草稿（不落库），可带 ?title= 预填标题（如从复盘页发起）
  useEffect(() => {
    if (params.get('new') !== '1') return
    setParams({}, { replace: true })
    openNewDraft(params.get('title') ?? '')
  }, [params, setParams])

  // 选中笔记变化时同步到编辑草稿；同一篇的外界更新不覆盖正在编辑的内容
  // 注意：这里只「加载」，不负责「清空」。清空由各操作（放弃草稿、切换、删除）显式处理，
  // 否则深链刚进入草稿态时，本 effect 拿到的是旧闭包值，会把新建草稿误清掉。
  useEffect(() => {
    if (creating || !selectedId) return
    if (draftIdRef.current === selectedId) return
    const note = notes.find((n) => n.id === selectedId)
    if (!note) return
    draftIdRef.current = selectedId
    setDraft(toDraft(note))
    setDirty(false)
    setTagOpen(false)
    setRemindOpen(false)
  }, [selectedId, notes, creating])

  const selected = notes.find((n) => n.id === selectedId) ?? null
  /** 新草稿至少要有标题或正文，才允许保存，避免生成空笔记 */
  const hasContent = Boolean(draft && (draft.title.trim() || draft.content.trim()))
  const canSave = creating ? hasContent : dirty

  const patchDraft = (patch: Partial<Draft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d))
    setDirty(true)
  }

  /** 点「新建」只进入草稿态，写完点保存才真正落库 */
  const openNewDraft = (title = '') => {
    setCreating(true)
    setSelectedId(null)
    draftIdRef.current = null
    setDraft({ title, content: '', date: dateKey(new Date()), mood: '' })
    setDirty(false)
    setQuery('')
    setTagOpen(false)
    setRemindOpen(false)
    setParams({}, { replace: true })
    setTimeout(() => titleRef.current?.focus(), 0)
  }

  /** 放弃还没保存的新草稿 */
  const discardDraft = async () => {
    if (hasContent) {
      const ok = await confirmDialog({
        title: '放弃草稿',
        message: '这篇还没保存，放弃后写的内容会丢失。',
        confirmText: '放弃',
        tone: 'warning',
      })
      if (!ok) return
    }
    setCreating(false)
    setDraft(null)
    setDirty(false)
    draftIdRef.current = null
    setSelectedId(null)
    setParams({}, { replace: true })
  }

  /** 切换笔记：草稿有内容时先确认，避免误丢 */
  const selectNote = async (id: string) => {
    if (creating && hasContent) {
      const ok = await confirmDialog({
        title: '放弃草稿',
        message: '当前新笔记还没保存，切换后会丢失，确定继续吗？',
        confirmText: '放弃并切换',
        tone: 'warning',
      })
      if (!ok) return
    }
    setCreating(false)
    setDraft(null)
    draftIdRef.current = null
    setSelectedId(id)
    setParams({ focus: id }, { replace: true })
  }

  const save = async () => {
    if (!draft) return
    const payload = {
      title: draft.title.trim(),
      content: draft.content,
      date: draft.date,
      mood: draft.mood || undefined,
    }
    if (creating) {
      if (!hasContent) return
      const note = await add(payload)
      setCreating(false)
      draftIdRef.current = note.id
      setSelectedId(note.id)
      setDirty(false)
      setParams({ focus: note.id }, { replace: true })
      notify.success('笔记已保存')
    } else {
      if (!selectedId) return
      await update(selectedId, payload)
      setDirty(false)
      notify.success('已保存')
    }
  }

  const deleteNote = async () => {
    if (!selected) return
    const ok = await confirmDialog({
      title: '删除笔记',
      message: `确定删除「${selected.title || excerpt(selected.content) || '无标题'}」吗？可从回收站恢复。`,
      tone: 'danger',
    })
    if (!ok) return
    const index = sorted.findIndex((n) => n.id === selected.id)
    await remove(selected.id)
    const rest = sorted.filter((n) => n.id !== selected.id)
    draftIdRef.current = null
    setDraft(null)
    setSelectedId(rest[Math.min(index, rest.length - 1)]?.id ?? null)
    setParams({}, { replace: true })
    notify.success('笔记已删除')
  }

  const setReminder = async () => {
    if (!selected || !remindWhen) return
    const dueAt = new Date(remindWhen).getTime()
    if (Number.isNaN(dueAt)) return
    await schedules.add({
      title: `笔记提醒：${selected.title || excerpt(selected.content) || '日记'}`,
      message: '记录一下此刻的想法吧',
      dueAt,
      repeat: 'none',
      source: { module: 'notes', entityId: selected.id },
    })
    setRemindOpen(false)
    setRemindWhen('')
    notify.success('提醒已设置')
  }

  const noteTags = selected
    ? tags.links
        .filter((l) => l.table === 'notes' && l.entityId === selected.id)
        .map((l) => tags.tags.find((t) => t.id === l.tagId))
        .filter((t): t is NonNullable<typeof t> => Boolean(t))
    : []

  return (
    <div className="page notes-page">
      <div className="page-head">
        <div>
          <h2>笔记日记</h2>
          <p>把想法和日子，都留下来</p>
        </div>
        <div className="stat-chip">{notes.length} 篇笔记</div>
      </div>

      <div className="notes-layout">
        {/* 左侧：笔记列表 */}
        <section className="notes-list-card">
          <div className="notes-list-head">
            <div className="notes-search">
              <Search size={15} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索笔记标题或正文"
              />
              {query && <button onClick={() => setQuery('')} aria-label="清空"><X size={13} /></button>}
            </div>
            <button className="notes-new-btn" onClick={() => openNewDraft()} title="新建笔记" aria-label="新建笔记">
              <Plus size={17} />
            </button>
          </div>

          <div className="notes-list">
            {creating && (
              <div className="note-item active note-item-draft">
                <div className="note-item-top">
                  <span className="note-item-title">{draft?.title || '新笔记'}</span>
                  <span className="note-item-draft-chip">草稿</span>
                </div>
                <div className="note-item-excerpt">{draft?.content.trim() ? excerpt(draft.content) : '还没写内容，保存后才会留下'}</div>
                <div className="note-item-meta"><span><CalendarDays size={11} /> {dateLabel(draft?.date ?? dateKey(new Date()))}</span></div>
              </div>
            )}
            {shown.length === 0 && !creating && (
              <div className="notes-empty">
                <NotebookPen size={24} strokeWidth={1.5} />
                {query ? '没有匹配的笔记' : '还没有笔记，点上方 + 开始记录'}
              </div>
            )}
            {shown.map((note) => {
              const active = note.id === selectedId
              const sum = excerpt(note.content) || '空笔记'
              return (
                <button
                  key={note.id}
                  className={`note-item ${active ? 'active' : ''}`}
                  onClick={() => void selectNote(note.id)}
                >
                  <div className="note-item-top">
                    <span className="note-item-title">{note.title || sum}</span>
                    {note.pinned && <Pin size={12} className="note-item-pin" fill="currentColor" />}
                  </div>
                  {note.title && <div className="note-item-excerpt">{sum}</div>}
                  <div className="note-item-meta">
                    <span><CalendarDays size={11} /> {dateLabel(note.date)}</span>
                    {note.mood && <span className="note-item-mood">{note.mood}</span>}
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        {/* 右侧：编辑器 */}
        <section className="notes-editor-card">
          {!draft ? (
            <div className="notes-editor-empty">
              <NotebookPen size={34} strokeWidth={1.4} />
              <p>选择左侧笔记，或新建一篇开始记录</p>
            </div>
          ) : (
            <div className="notes-editor">
              <div className="notes-editor-bar">
                <div className="notes-editor-status">
                  {creating ? (
                    <span className="note-dirty">新草稿 · 未保存</span>
                  ) : dirty ? (
                    <span className="note-dirty">未保存</span>
                  ) : (
                    <span className="note-saved"><Check size={12} /> 已保存</span>
                  )}
                </div>
                <div className="notes-editor-actions">
                  {/* 置顶 / 标签 / 提醒都依赖已存在的笔记，草稿态先隐藏 */}
                  {!creating && selected && (
                    <>
                      <button
                        className={`task-tool ${selected.pinned ? 'active' : ''}`}
                        onClick={() => void togglePin(selected.id)}
                        title={selected.pinned ? '取消置顶' : '置顶'}
                        aria-label="置顶"
                      ><Pin size={16} fill={selected.pinned ? 'currentColor' : 'none'} /></button>
                      <button
                        className={`task-tool ${tagOpen ? 'active' : ''}`}
                        onClick={() => { setTagOpen(!tagOpen); setRemindOpen(false) }}
                        title="打标签" aria-label="打标签"
                      ><Tag size={16} /></button>
                      <button
                        className={`task-tool ${remindOpen ? 'active' : ''}`}
                        onClick={() => { setRemindOpen(!remindOpen); setTagOpen(false) }}
                        title="设置提醒" aria-label="设置提醒"
                      ><Bell size={16} /></button>
                      <button className="task-tool" onClick={() => void deleteNote()} title="删除" aria-label="删除"><Trash2 size={16} /></button>
                    </>
                  )}
                  {creating && (
                    <button className="task-tool" onClick={() => void discardDraft()} title="放弃草稿" aria-label="放弃草稿"><X size={16} /></button>
                  )}
                  <button className="notes-save-btn" onClick={() => void save()} disabled={!canSave}>
                    <Save size={14} /> {creating ? '保存并创建' : '保存'}
                  </button>
                </div>
              </div>

              {tagOpen && selected && (
                <div className="note-popover">
                  {tags.tags.length === 0 && <span className="popover-hint">先在设置 → 标签里创建标签</span>}
                  {tags.tags.map((tag) => {
                    const on = noteTags.some((t) => t.id === tag.id)
                    return (
                      <button
                        key={tag.id}
                        className={`popover-tag ${on ? 'active' : ''}`}
                        onClick={() => {
                          if (on) void tags.untagEntity('notes', selected.id, tag.id)
                          else void tags.tagEntity('notes', selected.id, tag.id)
                        }}
                      >
                        <span className="tag-dot" style={{ background: tag.color }} />
                        {tag.name}{on && <Check size={12} />}
                      </button>
                    )
                  })}
                  <button className="popover-close" onClick={() => setTagOpen(false)}><X size={13} /></button>
                </div>
              )}

              {remindOpen && (
                <div className="note-popover">
                  <span className="popover-hint">提醒时间：</span>
                  <input type="datetime-local" className="schedule-input" value={remindWhen} onChange={(e) => setRemindWhen(e.target.value)} />
                  <button className="demo-btn" onClick={() => void setReminder()}>设置提醒</button>
                  <button className="popover-close" onClick={() => setRemindOpen(false)}><X size={13} /></button>
                </div>
              )}

              <div className="notes-editor-meta">
                <label className="note-date-field">
                  <CalendarDays size={13} />
                  <input type="date" value={draft.date} onChange={(e) => patchDraft({ date: e.target.value })} />
                </label>
                <div className="note-mood-picks">
                  <Smile size={14} className="note-mood-label" />
                  {MOODS.map((m) => (
                    <button
                      key={m}
                      className={`note-mood-pick ${draft.mood === m ? 'active' : ''}`}
                      onClick={() => patchDraft({ mood: draft.mood === m ? '' : m })}
                    >{m}</button>
                  ))}
                </div>
              </div>

              <input
                ref={titleRef}
                className="note-title-input"
                value={draft.title}
                onChange={(e) => patchDraft({ title: e.target.value })}
                placeholder="标题（可留空）"
              />
              <textarea
                className="note-content-input"
                value={draft.content}
                onChange={(e) => patchDraft({ content: e.target.value })}
                placeholder="写下此刻的想法、今天发生的事……"
              />

              {noteTags.length > 0 && (
                <div className="note-tags">
                  {noteTags.map((tag) => (
                    <span key={tag.id} className="event-tag" style={{ borderColor: tag.color, color: tag.color }}>{tag.name}</span>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
