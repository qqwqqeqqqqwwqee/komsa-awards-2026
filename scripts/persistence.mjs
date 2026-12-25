import { mkdir, readFile, writeFile, readdir, lstat, rm, rename } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { root, projectId } from './runtime.mjs'

const snapshots = path.resolve(root, '.local/snapshots')
const pointer = path.join(root, '.local/backup-latest.json')
const validSnapshot = name => /^snapshot-\d+$/.test(name) && path.dirname(path.resolve(snapshots, name)) === snapshots

export async function latestBackup() {
  try {
    const { name } = JSON.parse(await readFile(pointer, 'utf8'))
    if (validSnapshot(name) && existsSync(path.join(snapshots, name, 'firebase-export-metadata.json'))) return path.join(snapshots, name)
  } catch { /* first startup */ }
  const legacy = path.join(root, '.local/emulator-data')
  return existsSync(path.join(legacy, 'firebase-export-metadata.json')) ? legacy : null
}

async function request(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error(`Backup ${response.status}: ${await response.text()}`)
  return response.json()
}

export async function saveBackup() {
  const name = `snapshot-${Date.now()}`
  const destination = path.resolve(snapshots, name)
  if (!validSnapshot(name)) throw new Error('Invalid local backup path')
  await mkdir(path.join(destination, 'auth_export'), { recursive: true })
  // These are the same local export endpoints used by firebase-tools. Writing to
  // the final snapshot avoids its directory-rename race with Windows file locks.
  await request(`http://127.0.0.1:8080/emulator/v1/projects/${projectId}:export`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      database: `projects/${projectId}/databases/(default)`, export_directory: destination, export_name: 'firestore_export',
    }),
  })
  const [accounts, config] = await Promise.all([
    request(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:batchGet?maxResults=-1`, { headers: { Authorization: 'Bearer owner' } }),
    request(`http://127.0.0.1:9099/emulator/v1/projects/${projectId}/config`, { headers: { Authorization: 'Bearer owner' } }),
  ])
  await Promise.all([
    writeFile(path.join(destination, 'auth_export/accounts.json'), JSON.stringify(accounts)),
    writeFile(path.join(destination, 'auth_export/config.json'), JSON.stringify(config)),
  ])
  await writeFile(path.join(destination, 'firebase-export-metadata.json'), JSON.stringify({
    version: '16.0.1',
    firestore: { version: '1.23.0', path: 'firestore_export', metadata_file: 'firestore_export/firestore_export.overall_export_metadata' },
    auth: { version: '16.0.1', path: 'auth_export' },
  }, null, 2))
  await writeFile(`${pointer}.tmp`, JSON.stringify({ name, savedAt: new Date().toISOString() }))
  await rename(`${pointer}.tmp`, pointer)
  const entries = (await readdir(snapshots)).filter(validSnapshot).sort().slice(0, -3)
  for (const entry of entries) {
    const target = path.resolve(snapshots, entry)
    // Verify each absolute target and reject links before recursive deletion.
    if (path.dirname(target) !== snapshots || (await lstat(target)).isSymbolicLink()) throw new Error('Unsafe backup cleanup path')
    await rm(target, { recursive: true, force: true })
  }
  return destination
}
