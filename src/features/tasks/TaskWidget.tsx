import { useEffect, useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { useTasks } from './store'

/** 首页卡片：快速添加 + 今日待办速览 */
export function TaskWidget() {
  const { tasks, load, add, toggle } = useTasks()
  const [draft, setDraft] = useState('')

  useEffect(() => {
    void load()
  }, [load])

  const active = tasks.filter((t) => !t.done).slice(0, 4)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!draft.trim()) return
    await add(draft)
    setDraft('')
  }

  return (
    <div className="quick-task">
      <form className="quick-add" onSubmit={submit}>
        <Plus size={16} strokeWidth={2} />
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="快速记一件事…"
        />
      </form>
      {active.length === 0 ? (
        <div className="quick-empty">今天没有待办，先享受清爽的状态</div>
      ) : (
        <div className="quick-list">
          {active.map((task) => (
            <button key={task.id} className="quick-row" onClick={() => void toggle(task.id)}>
              <span className="quick-check"><Check size={12} strokeWidth={2.4} /></span>
              <span>{task.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
