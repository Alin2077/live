import { CalendarHeart, Plus } from 'lucide-react'
import type { ModuleManifest } from '@/core/types'
import { lazyNamed } from '@/core/lazy'
import { searchMilestones } from './search'

/** 纪念日 / 倒计时模块清单：归入「规划」，让重要的日子提前可见 */
const manifest: ModuleManifest = {
  id: 'milestones',
  name: '纪念日',
  description: '生日、纪念日、倒计时，提前放在眼前',
  icon: CalendarHeart,
  group: 'plan',
  order: 20,
  page: lazyNamed(() => import('./MilestonesPage'), 'MilestonesPage'),
  widgets: [
    {
      id: 'milestones-upcoming',
      title: '快要到的日子',
      icon: CalendarHeart,
      order: 18,
      component: lazyNamed(() => import('./MilestonesWidget'), 'MilestonesWidget'),
    },
  ],
  commands: ({ navigate }) => [
    {
      id: 'milestones-new',
      label: '新建纪念日',
      group: '纪念日',
      keywords: 'jinianri shengri daojishi milestone birthday',
      icon: Plus,
      run: () => navigate('/milestones?new=1'),
    },
    {
      id: 'milestones-open',
      label: '打开纪念日',
      group: '纪念日',
      keywords: 'jinianri milestone countdown',
      icon: CalendarHeart,
      run: () => navigate('/milestones'),
    },
  ],
  search: () => [searchMilestones],
}

export default manifest
