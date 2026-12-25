import { initializeApp, getApps } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { root, projectId } from './runtime.mjs'

export async function seed() {
  // This script deliberately cannot address a production service.
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099'
  const app = getApps().find(a => a.name === 'local-seed') || initializeApp({ projectId }, 'local-seed')
  const db = getFirestore(app)
  const auth = getAuth(app)
  await mkdir(path.join(root, '.local'), { recursive: true })
  const credentialPath = path.join(root, '.local/organizer.json')
  let credentials
  try { credentials = JSON.parse(await readFile(credentialPath, 'utf8')) } catch {
    credentials = { login: 'organizer', password: `Komsa-${randomBytes(12).toString('base64url')}` }
    await writeFile(credentialPath, JSON.stringify(credentials, null, 2))
  }
  const email = `${credentials.login.toLowerCase()}@organizer.komsa.invalid`
  let user
  try { user = await auth.getUserByEmail(email) } catch (e) {
    if (e.code !== 'auth/user-not-found') throw e
    user = await auth.createUser({ email, password: credentials.password, displayName: 'Организатор' })
  }
  await db.doc(`admins/${user.uid}`).set({ role: 'organizer' })
  if (!(await db.doc('settings/event').get()).exists) {
    const people = [
      ['alina', 'Алина', ''], ['nikita', 'Никита', ''], ['masha', 'Маша', ''], ['ilya', 'Илья', ''],
    ]
    const definitions = [
      ['person', 'Человек года', 'Тот самый человек, без которого этот год был бы другим.'],
      ['soul', 'Душа компании', 'С кем обычный вечер становится историей.'],
      ['discovery', 'Открытие года', 'Кто удивил нас больше всего.'],
      ['moment', 'Момент года', 'Кому достаётся главная роль в наших воспоминаниях.'],
    ]
    const catalog = { revision: 1, nominations: Object.fromEntries(definitions.map(([id, title, description], order) => [id, {
      id, title, description, order, archived: false,
      nominees: Object.fromEntries(people.map(([personId, name, note], i) => [personId, {
        id: personId, name, note, photo: '', order: i, archived: false,
      }])),
    }])) }
    const batch = db.batch()
    batch.set(db.doc('settings/event'), { open: true, closedAt: null })
    batch.set(db.doc('catalog/private'), catalog)
    batch.set(db.doc('catalog/public'), catalog)
    batch.set(db.doc('adminReveals/settings'), { overrides: {} })
    await batch.commit()
    console.log('Созданы 4 примерные номинации. Их можно заменить в админке.')
  }
  console.log('Доступ организатора: .local/organizer.json')
  return { app, db, auth }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await seed()
  process.exit(0)
}
