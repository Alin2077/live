import { Flame, Plus } from 'lucide-react'
import type { ModuleManifest } from '@/core/types'
import { lazyNamed } from '@/core/lazy'
import { searchHabits } from './search'

/**
 * 习惯打卡模块清单：与任务、日程并列在「规划」分组。
 */
const manifest: ModuleManifest = {
  id: 'habits',
  name: '习惯打卡',
  description: '把想坚持的事变成日常',
  icon: Flame,
  group: 'plan',
  order: 15,
  page: lazyNamed(() => import('./HabitPage'), 'HabitPage'),
  widgets: [
    {
      id: 'habits-today',
      title: '今日打卡',
      icon: Flame,
      order: 15,
      component: lazyNamed(() => import('./HabitWidget'), 'HabitWidget'),
    },
  ],
  commands: ({ navigate }) => [
    {
      id: 'habits-new',
      label: '新建习惯',
      group: '习惯',
      keywords: 'xinjian xiguan habit add',
      icon: Plus,
      run: () => navigate('/habits'),
    },
    {
      id: 'habits-checkin',
      label: '今日打卡',
      group: '习惯',
      keywords: 'daka checkin today habit',
      icon: Flame,
      run: () => navigate('/habits'),
    },
  ],
  search: () => [searchHabits],
}

export default manifest
