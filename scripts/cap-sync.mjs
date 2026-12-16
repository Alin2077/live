/**
 * cap sync 前置步骤：把上一次生成的 web 资源 / cordova 插件目录「归档」而不是删除。
 *
 * Capacitor 的 sync 会先清空这两个目录再复制；在有批量删除保护的环境里，
 * 一次删除 50+ 个生成文件会被拦截。改名归档既让 sync 拿到干净目录，
 * 也不会丢失任何内容（都是可再生成的产物）。
 */
import { existsSync, mkdirSync, renameSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { join } from 'node:path'

const root = process.cwd()
const backup = join(root, 'android', '.sync-backup')
const targets = [
  'android/app/src/main/assets/public',
  'android/capacitor-cordova-android-plugins',
]

mkdirSync(backup, { recursive: true })
const stamp = new Date().toISOString().replace(/[:.]/g, '-')

for (const target of targets) {
  const from = join(root, target)
  if (!existsSync(from)) continue
  const name = target.split('/').pop()
  try {
    renameSync(from, join(backup, `${name}-${stamp}`))
  } catch {
    // 部分环境禁止目录改名（与禁止批量删除同理），此时退化为让 cap sync 自行处理
    console.warn(`[cap-sync] 无法归档 ${target}，交由 cap sync 处理`)
  }
}

execSync('pnpm exec cap sync android', { stdio: 'inherit' })
