import { PieChart, PenLine } from 'lucide-react'
import type { ModuleManifest } from '@/core/types'
import { lazyNamed } from '@/core/lazy'
import { currentKey, periodOf, periodLabel } from './periodUtils'

/**
 * 周期复盘模块清单：归入「洞察」分组。
 * 纯汇总模块，不新建数据表，读取任务、日程、习惯、笔记、账目的数据。
 */
const manifest: ModuleManifest = {
  id: 'review',
  name: '周期复盘',
  description: '回头看一看，才知道接下来往哪走',
  icon: PieChart,
  group: 'insight',
  order: 5,
  page: lazyNamed(() => import('./ReviewPage'), 'ReviewPage'),
  widgets: [
    {
      id: 'review-week',
      title: '本周概览',
      icon: PieChart,
      order: 20,
      component: lazyNamed(() => import('./ReviewWidget'), 'ReviewWidget'),
    },
  ],
  commands: ({ navigate }) => [
    {
      id: 'review-open',
      label: '打开周期复盘',
      group: '复盘',
      keywords: 'fupan review weekly monthly insight',
      icon: PieChart,
      run: () => navigate('/review'),
    },
    {
      id: 'review-write',
      label: '写本月复盘',
      group: '复盘',
      keywords: 'xie fupan write review month',
      icon: PenLine,
      run: () => {
        const label = periodLabel(periodOf('month', currentKey('month')))
        navigate(`/notes?new=1&title=${encodeURIComponent(`${label} 复盘`)}`)
      },
    },
  ],
}

export default manifest
