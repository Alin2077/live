/**
 * 发版时统一版本号：package.json / tauri.conf.json / Cargo.toml / android/app/build.gradle。
 * 用法：node scripts/bump-version.mjs 0.1.1
 * 幂等：版本号已是目标值时只跳过；Android 的 versionCode 每次 +1。
 */
import { readFileSync, writeFileSync } from 'node:fs'

const version = (process.argv[2] ?? '').replace(/^v/, '')
if (!/^\d+\.\d+\.\d+([-+.][\w.-]+)?$/.test(version)) {
  console.error('用法: node scripts/bump-version.mjs <版本号>，例如 0.1.1')
  process.exit(1)
}

function edit(path, regex, repl) {
  const before = readFileSync(path, 'utf8')
  if (!regex.test(before)) {
    console.error(`[bump] 未匹配到版本字段: ${path}`)
    process.exitCode = 1
    return
  }
  const after = before.replace(regex, repl)
  if (after !== before) writeFileSync(path, after)
  console.log(`[bump] ${path} -> ${version}${after === before ? ' (unchanged)' : ''}`)
}

edit('package.json', /("version"\s*:\s*")[^"]+(")/, `$1${version}$2`)
edit('src-tauri/tauri.conf.json', /("version"\s*:\s*")[^"]+(")/, `$1${version}$2`)
edit('src-tauri/Cargo.toml', /(^version\s*=\s*")[^"]+(")/m, `$1${version}$2`)

{
  const path = 'android/app/build.gradle'
  let s = readFileSync(path, 'utf8')
  if (!/versionName\s+"[^"]+"/.test(s) || !/versionCode\s+\d+/.test(s)) {
    console.error(`[bump] 未匹配到版本字段: ${path}`)
    process.exitCode = 1
  } else {
    s = s.replace(/(versionName\s+")[^"]+(")/, `$1${version}$2`)
    s = s.replace(/(versionCode\s+)(\d+)/, (_, prefix, code) => `${prefix}${Number(code) + 1}`)
    writeFileSync(path, s)
    console.log(`[bump] ${path} -> ${version}`)
  }
}

console.log(`[bump] 完成，版本 ${version}`)
