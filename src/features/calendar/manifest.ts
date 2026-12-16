import { CalendarDays, Plus } from 'lucide-react'
import type { ModuleManifest } from '@/core/types'
import { lazyNamed } from '@/core/lazy'
import { searchEvents } from './search'
import { dateKey } from './dateUtils'

/**
 * 日程日历模块清单：与任务并列在「规划」分组。
 * 放好这个文件，内核自动完成导航、路由、首页卡片、命令面板、全局搜索装配。
 */
const manifest: ModuleManifest = {
  id: 'calendar',
  name: '日程日历',
  description: '把重要安排放进时间轴',
  icon: CalendarDays,
  group: 'plan',
  order: 5,
  page: lazyNamed(() => import('./CalendarPage'), 'CalendarPage'),
  widgets: [
    {
      id: 'calendar-today',
      title: '今日日程',
      icon: CalendarDays,
      order: 5,
      component: lazyNamed(() => import('./CalendarWidget'), 'CalendarWidget'),
    },
  ],
  commands: ({ navigate }) => [
    {
      id: 'calendar-new',
      label: '新建日程',
      group: '日程',
      keywords: 'xinjian richeng calendar event add',
      icon: Plus,
      run: () => navigate('/calendar'),
    },
    {
      id: 'calendar-today',
      label: '打开今日日历',
      group: '日程',
      keywords: 'jintai rili today calendar',
      icon: CalendarDays,
      run: () => navigate(`/calendar?date=${dateKey(new Date())}`),
    },
  ],
  search: () => [searchEvents],
}

export default manifest
