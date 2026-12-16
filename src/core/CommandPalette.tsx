import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, CornerDownLeft, Loader2, FileSearch } from 'lucide-react'
import { allCommands, modules } from './registry'
import type { CommandDescriptor, SearchContext, SearchHit } from './types'
import { useSearch } from '@/system/search'

type Item =
  | { kind: 'command'; data: CommandDescriptor }
  | { kind: 'hit'; data: SearchHit }

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const { results, searching, setQuery: doSearch, clear: clearSearch } = useSearch()

  const commands = useMemo<CommandDescriptor[]>(() => {
    const base: CommandDescriptor[] = [
      {
        id: 'nav-home',
        label: '前往首页',
        group: '导航',
        keywords: 'home shouye',
        run: () => navigate('/'),
      },
      ...modules.map((mod) => ({
        id: `nav-${mod.id}`,
        label: `前往「${mod.name}」`,
        group: '导航',
        keywords: mod.name,
        icon: mod.icon,
        run: () => navigate(`/${mod.id}`),
      })),
    ]
    return [...base, ...allCommands({ navigate })]
  }, [navigate])

  const q = query.trim().toLowerCase()
  const filteredCommands = useMemo(() => {
    if (!q) return commands
    return commands.filter((c) =>
      `${c.label} ${c.keywords ?? ''} ${c.group}`.toLowerCase().includes(q),
    )
  }, [commands, q])

  // 把命令与搜索命中合并成一个可键盘导航的列表：命令在前，内容在后
  const items = useMemo<Item[]>(() => {
    const cmdItems: Item[] = q
      ? filteredCommands.map((data) => ({ kind: 'command' as const, data }))
      : []
    const hitItems: Item[] = results.map((data) => ({ kind: 'hit' as const, data }))
    if (!q) {
      // 无查询词时，显示全部命令作为默认建议
      return commands.map((data) => ({ kind: 'command' as const, data }))
    }
    return [...cmdItems, ...hitItems]
  }, [q, filteredCommands, results, commands])

  useEffect(() => {
    if (open) {
      setQuery('')
      setActive(0)
      clearSearch()
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open, clearSearch])

  useEffect(() => setActive(0), [query, results])

  useEffect(() => {
    if (!open) return
    const ctx: SearchContext = { navigate }
    doSearch(query, ctx)
  }, [query, navigate, doSearch, open])

  if (!open) return null

  const runItem = (item: Item) => {
    if (item.kind === 'command') {
      item.data.run()
    } else {
      item.data.run({ navigate })
    }
    onClose()
  }

  const labelOf = (item: Item) => (item.kind === 'command' ? item.data.label : item.data.title)
  const groupOf = (item: Item) => (item.kind === 'command' ? item.data.group : item.data.group)
  const iconOf = (item: Item) => (item.kind === 'command' ? item.data.icon : item.data.icon)

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-search">
          <Search size={18} strokeWidth={1.8} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActive((i) => Math.min(i + 1, items.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActive((i) => Math.max(i - 1, 0))
              } else if (e.key === 'Enter' && items[active]) {
                e.preventDefault()
                runItem(items[active])
              } else if (e.key === 'Escape') {
                e.stopPropagation()
                onClose()
              }
            }}
            placeholder="搜索功能与内容、快速跳转…"
          />
          {searching && <Loader2 size={15} className="spin palette-spinner" />}
          <kbd>Esc</kbd>
        </div>

        <div className="palette-list">
          {items.length === 0 && !searching && (
            <div className="palette-empty">没有匹配的功能或内容</div>
          )}
          {items.map((item, i) => {
            const Icon = iconOf(item)
            const isHit = item.kind === 'hit'
            return (
              <button
                key={`${item.kind}-${item.data.id}`}
                className={`palette-item ${i === active ? 'active' : ''}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => runItem(item)}
              >
                <span className="palette-item-icon">
                  {Icon ? <Icon size={17} /> : isHit ? <FileSearch size={17} /> : <Search size={17} />}
                </span>
                <span className="palette-item-label">
                  {labelOf(item)}
                  {isHit && item.data.subtitle && (
                    <span className="palette-item-sub">{item.data.subtitle}</span>
                  )}
                </span>
                <span className="palette-item-group">{groupOf(item)}</span>
                {i === active && <CornerDownLeft size={14} className="palette-enter" />}
              </button>
            )
          })}
        </div>

        <div className="palette-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><kbd>↵</kbd> 执行</span>
          <span>{items.length} 项</span>
        </div>
      </div>
    </div>
  )
}
