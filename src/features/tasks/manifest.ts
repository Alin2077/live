import { ListTodo, Plus } from 'lucide-react'
import type { ModuleManifest } from '@/core/types'
import { lazyNamed } from '@/core/lazy'
import { searchTasks } from './search'

/**
 * 任务模块清单：整个功能接入系统的唯一声明。
 * 放好这个文件，内核自动完成导航、路由、首页卡片、命令面板装配。
 */
const manifest: ModuleManifest = {
  id: 'tasks',
  name: '任务',
  description: '记录并管理待办事项',
  icon: ListTodo,
  group: 'plan',
  order: 10,
  page: lazyNamed(() => import('./TaskPage'), 'TaskPage'),
  widgets: [
    {
      id: 'tasks-quick',
      title: '快速记录',
      icon: ListTodo,
      order: 10,
      span: 2,
      component: lazyNamed(() => import('./TaskWidget'), 'TaskWidget'),
    },
  ],
  commands: ({ navigate }) => [
    {
      id: 'tasks-new',
      label: '新建任务',
      group: '任务',
      keywords: 'xinjian renwu task add',
      icon: Plus,
      run: () => navigate('/tasks'),
    },
  ],
  // 贡献内容检索：任务标题可被全局搜索命中
  search: () => [searchTasks],
}

export default manifest
