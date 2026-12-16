import { Target, Plus, BookOpen } from 'lucide-react'
import type { ModuleManifest } from '@/core/types'
import { lazyNamed } from '@/core/lazy'
import { searchGoals } from './search'

/**
 * 目标 / OKR 模块清单：归入「规划」分组并排在最前，
 * 补齐生活规划闭环的「定方向」环节。
 */
const manifest: ModuleManifest = {
  id: 'goals',
  name: '目标 / OKR',
  description: '先定方向，再把日子往这儿过',
  icon: Target,
  group: 'plan',
  order: 1,
  page: lazyNamed(() => import('./GoalsPage'), 'GoalsPage'),
  widgets: [
    {
      id: 'goals-overview',
      title: '目标进度',
      icon: Target,
      order: 2,
      component: lazyNamed(() => import('./GoalsWidget'), 'GoalsWidget'),
    },
  ],
  commands: ({ navigate }) => [
    {
      id: 'goals-new',
      label: '新建目标',
      group: '目标',
      keywords: 'xinjian mubiao okr goal add',
      icon: Plus,
      run: () => navigate('/goals?new=1'),
    },
    {
      id: 'goals-open',
      label: '打开目标 / OKR',
      group: '目标',
      keywords: 'mubiao okr goal kr',
      icon: BookOpen,
      run: () => navigate('/goals'),
    },
  ],
  search: () => [searchGoals],
}

export default manifest
