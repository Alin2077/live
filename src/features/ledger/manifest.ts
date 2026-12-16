import { Wallet, Plus } from 'lucide-react'
import type { ModuleManifest } from '@/core/types'
import { lazyNamed } from '@/core/lazy'
import { searchLedger } from './search'

/**
 * 记账理财模块清单：归入「记录」分组，补齐生活规划闭环的「留痕迹」环节。
 */
const manifest: ModuleManifest = {
  id: 'ledger',
  name: '记账理财',
  description: '每一笔都算数，看清钱去了哪',
  icon: Wallet,
  group: 'record',
  order: 10,
  page: lazyNamed(() => import('./LedgerPage'), 'LedgerPage'),
  widgets: [
    {
      id: 'ledger-month',
      title: '本月账目',
      icon: Wallet,
      order: 10,
      component: lazyNamed(() => import('./LedgerWidget'), 'LedgerWidget'),
    },
  ],
  commands: ({ navigate }) => [
    {
      id: 'ledger-new',
      label: '记一笔',
      group: '账目',
      keywords: 'jizhang jiyibi add expense record',
      icon: Plus,
      run: () => navigate('/ledger?new=1'),
    },
    {
      id: 'ledger-open',
      label: '打开记账',
      group: '账目',
      keywords: 'jizhang ledger finance money',
      icon: Wallet,
      run: () => navigate('/ledger'),
    },
  ],
  search: () => [searchLedger],
}

export default manifest
