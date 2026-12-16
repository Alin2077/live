import { NotebookPen, Plus, BookOpen } from 'lucide-react'
import type { ModuleManifest } from '@/core/types'
import { lazyNamed } from '@/core/lazy'
import { searchNotes } from './search'

/**
 * 笔记日记模块清单：归入「记录」分组，补齐生活规划闭环的「留痕迹」环节。
 */
const manifest: ModuleManifest = {
  id: 'notes',
  name: '笔记日记',
  description: '把想法和日子都留下来',
  icon: NotebookPen,
  group: 'record',
  order: 5,
  page: lazyNamed(() => import('./NotesPage'), 'NotesPage'),
  widgets: [
    {
      id: 'notes-quick',
      title: '速记',
      icon: NotebookPen,
      order: 5,
      component: lazyNamed(() => import('./NotesWidget'), 'NotesWidget'),
    },
  ],
  commands: ({ navigate }) => [
    {
      id: 'notes-new',
      label: '新建笔记',
      group: '笔记',
      keywords: 'xinjian biji note diary add',
      icon: Plus,
      run: () => navigate('/notes?new=1'),
    },
    {
      id: 'notes-open',
      label: '打开笔记日记',
      group: '笔记',
      keywords: 'biji riji notes diary',
      icon: BookOpen,
      run: () => navigate('/notes'),
    },
  ],
  search: () => [searchNotes],
}

export default manifest
