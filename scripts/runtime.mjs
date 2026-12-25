import { existsSync } from 'node:fs'
import { mkdir, writeFile, readdir, readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const projectId = 'demo-komsa-awards'

export async function javaEnvironment() {
  const system = spawnSync('java', ['-version'], { encoding: 'utf8', windowsHide: true })
  const major = Number((system.stderr + system.stdout).match(/version "(\d+)/)?.[1] || 0)
  if (major >= 25) return process.env
  const tools = path.join(root, '.tools')
  await mkdir(tools, { recursive: true })
  let javaFolder = (await readdir(tools)).find(name => name.startsWith('jdk-25') && existsSync(path.join(tools, name, 'bin/java.exe')))
  if (!javaFolder) {
    console.log('Подготавливаем Java 25 в .tools (системная Java остаётся прежней)…')
    const metadata = await fetch('https://api.adoptium.net/v3/assets/latest/25/hotspot?architecture=x64&image_type=jdk&os=windows&vendor=eclipse', { signal: AbortSignal.timeout(30000) })
    if (!metadata.ok) throw new Error(`Adoptium: ${metadata.status}`)
    const assets = await metadata.json()
    const archive = assets[0]?.binary?.package
    if (!archive?.link || !archive?.checksum) throw new Error('Не удалось получить официальный Java runtime.')
    const zip = path.join(tools, 'java25.zip')
    let buffer = existsSync(zip) ? await readFile(zip) : null
    if (!buffer || createHash('sha256').update(buffer).digest('hex') !== archive.checksum) {
      const response = await fetch(archive.link, { signal: AbortSignal.timeout(600000) })
      if (!response.ok) throw new Error(`Java download: ${response.status}`)
      buffer = Buffer.from(await response.arrayBuffer())
      if (createHash('sha256').update(buffer).digest('hex') !== archive.checksum) throw new Error('Java checksum mismatch')
      await writeFile(zip, buffer)
    }
    const expanded = spawnSync('tar.exe', ['-xf', zip, '-C', tools], { stdio: 'inherit', windowsHide: true })
    if (expanded.status !== 0) throw new Error('Не удалось распаковать Java.')
    javaFolder = (await readdir(tools)).find(name => name.startsWith('jdk-25') && existsSync(path.join(tools, name, 'bin/java.exe')))
  }
  if (!javaFolder) throw new Error('Java runtime not found')
  const javaHome = path.join(tools, javaFolder)
  return { ...process.env, JAVA_HOME: javaHome, PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH}` }
}

export async function waitFor(url, timeout = 120000) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    try { if ((await fetch(url)).ok) return } catch { /* service starting */ }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error(`Не дождались сервиса: ${url}`)
}
