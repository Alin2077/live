/**
 * 修正 tauri-action 生成的 latest.json：
 * 同时打 NSIS 与 MSI 两个包时，默认 key `windows-x86_64` 可能指向 MSI，
 * 而 `windows.installMode: passive` 只对 NSIS 生效。这里把默认 target
 * 明确指向 NSIS 安装包，并保留清单里的更新说明等其他字段。
 *
 * 用法：node scripts/updater-json.mjs <版本号> <tag>
 * 前置：latest.json 已下载到工作目录，NSIS 的 .sig 已在构建产物目录。
 */
import { readFileSync, writeFileSync } from 'node:fs'

const [version, tag] = process.argv.slice(2)
if (!version || !tag) {
  console.error('用法: node scripts/updater-json.mjs <版本号> <tag>')
  process.exit(1)
}

const exe = `Live_${version}_x64-setup.exe`
const sigPath = `src-tauri/target/release/bundle/nsis/${exe}.sig`
const manifestPath = 'latest.json'

const signature = readFileSync(sigPath, 'utf8').trim()
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const url = `https://github.com/Alin2077/live/releases/download/${tag}/${exe}`

manifest.platforms = manifest.platforms ?? {}
manifest.platforms['windows-x86_64'] = {
  signature,
  url: manifest.platforms['windows-x86_64-nsis']?.url ?? url,
}
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
console.log(`[updater-json] windows-x86_64 -> ${exe}`)
