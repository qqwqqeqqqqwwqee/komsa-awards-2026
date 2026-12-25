import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { root, waitFor, projectId } from './runtime.mjs'
import { seed } from './seed.mjs'
import { saveBackup } from './persistence.mjs'

await mkdir(path.join(root, '.local'), { recursive: true })
await writeFile(path.join(root, '.local/dev.pid'), String(process.pid))
const children = []
const launch = args => {
  const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env, RAYON_NUM_THREADS: '2', UV_THREADPOOL_SIZE: '2', NODE_OPTIONS: process.env.NODE_OPTIONS || '--max-old-space-size=256' }, stdio: 'inherit', windowsHide: true })
  children.push(child)
  child.on('exit', code => { if (code && !stopping) { console.error(`Сервис завершился: ${code}`); shutdown() } })
  return child
}
let stopping = false, exporting = false
async function exportData() {
  if (exporting) return
  exporting = true
  try { await saveBackup() }
  finally { exporting = false }
}
async function shutdown() {
  if (stopping) return
  stopping = true
  clearInterval(backup)
  try { await exportData() } catch { /* report child errors above */ }
  for (const child of children.reverse()) {
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    else child.kill('SIGTERM')
  }
  process.exit(0)
}
let backup
let existing = false
try { existing = (await fetch('http://127.0.0.1:4400/emulators')).ok } catch { /* start below */ }
if (!existing) launch([path.join(root, 'scripts/emulators.mjs')])
await waitFor('http://127.0.0.1:4400/emulators', 300000)
await waitFor('http://127.0.0.1:9099/')
// Auth starts listening before it imports accounts. The configured Emulator UI
// starts after the import, so seeding cannot race the restored organizer.
if (!existing) await waitFor('http://127.0.0.1:4000/')
await seed()
launch([path.join(root, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', '5173', '--strictPort'])
backup = setInterval(() => { exportData().catch(error => console.error('Локальная резервная копия не создана:', error.message)) }, 30000)
await exportData()
console.log('\nКомса Awards → http://localhost:5173/\nАдминка → http://localhost:5173/admin/\n')
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
