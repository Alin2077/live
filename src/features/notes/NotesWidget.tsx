import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Plus } from 'lucide-react'
import { useNotes, sortNotes } from './store'
import { dateKey } from '@/features/calendar/dateUtils'

/** 首页卡片：一行速记 + 最近笔记 */
export function NotesWidget() {
  const { notes, load, add } = useNotes()
  const navigate = useNavigate()
  const [text, setText] = useState('')

  useEffect(() => {
    void load()
  }, [load])

  const recent = sortNotes(notes).slice(0, 4)

  const quickAdd = async () => {
    const t = text.trim()
    if (!t) return
    const note = await add({ title: t, content: '', date: dateKey(new Date()) })
    setText('')
    navigate(`/notes?focus=${note.id}`)
  }

  return (
    <div className="notes-widget">
      <div className="notes-quick-input">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void quickAdd() }}
          placeholder="快速记一笔，回车保存…"
        />
        <button onClick={() => void quickAdd()} disabled={!text.trim()} aria-label="保存速记"><Plus size={15} /></button>
      </div>
      {recent.length === 0 ? (
        <div className="quick-empty">还没有笔记，上面输入框记下第一条</div>
      ) : (
        <div className="quick-list">
          {recent.map((n) => (
            <button key={n.id} className="quick-row" onClick={() => navigate(`/notes?focus=${n.id}`)}>
              <span className="notes-widget-mood">{n.mood || '📝'}</span>
              <span className="notes-widget-title">{n.title || n.content.split('\n')[0] || '空笔记'}</span>
            </button>
          ))}
        </div>
      )}
      <button className="cal-widget-link" onClick={() => navigate('/notes')}>
        查看全部笔记 <ArrowRight size={13} />
      </button>
    </div>
  )
}
