import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import {
  collection, collectionGroup, doc, getDocFromServer, getDocsFromServer,
  onSnapshot, runTransaction, serverTimestamp,
  type QuerySnapshot, type DocumentData,
} from 'firebase/firestore'
import { ensureVisitor, organizerAuth, organizerDb, organizerPersistence, publicDb } from './firebase'
import type { Answers, Ballot, Catalog, Settings } from '../domain/types'
import { publicCatalog } from '../domain/election'

type OnError = (error: Error) => void

export function watchPublic(
  onSettings: (settings: Settings) => void,
  onCatalog: (catalog: Catalog) => void,
  onError: OnError,
) {
  const unsubs = [
    onSnapshot(doc(publicDb, 'settings/event'), snap => {
      if (snap.exists()) onSettings(snap.data() as Settings)
      else onError(new Error('Подготовка премии ещё не закончена. Попробуйте чуть позже.'))
    }, onError),
    onSnapshot(doc(publicDb, 'catalog/public'), snap => { if (snap.exists()) onCatalog(snap.data() as Catalog) }, onError),
  ]
  return () => unsubs.forEach(unsub => unsub())
}

export async function loadBallot(): Promise<Ballot> {
  const user = await ensureVisitor()
  const [header, choices] = await Promise.all([
    getDocFromServer(doc(publicDb, `ballots/${user.uid}`)),
    getDocsFromServer(collection(publicDb, `ballots/${user.uid}/choices`)),
  ])
  return {
    uid: user.uid, version: header.data()?.version || 0, updatedAt: header.data()?.savedAt?.toMillis() || 0,
    answers: Object.fromEntries(choices.docs.map(snap => [snap.id, snap.data().nomineeId])),
  }
}

export async function saveBallot(draft: Answers, expectedVersion: number, expectedCatalogRevision: number): Promise<Ballot> {
  const user = await ensureVisitor()
  const headerRef = doc(publicDb, `ballots/${user.uid}`)
  await runTransaction(publicDb, async tx => {
    const [settings, catalogDoc, header] = await Promise.all([
      tx.get(doc(publicDb, 'settings/event')), tx.get(doc(publicDb, 'catalog/public')), tx.get(headerRef),
    ])
    if (!settings.data()?.open) throw new Error('Голосование уже закрыто. Бюллетень изменить нельзя.')
    const catalog = catalogDoc.data() as Catalog
    if (catalog.revision !== expectedCatalogRevision) throw new Error('Список номинаций изменился. Проверьте ответы ещё раз.')
    const version = header.data()?.version || 0
    if (version !== expectedVersion) throw new Error('Бюллетень изменился в другой вкладке. Обновите страницу перед отправкой.')
    if (Object.keys(catalog.nominations).some(id => draft[id] === undefined)) throw new Error('Остались номинации без ответа. Выберите участника или пропустите их.')
    // Archived nominations may remain in a local draft. Leave their stored
    // answers untouched and send only nominations that are currently active.
    const activeIds = Object.keys(draft).filter(id => !!catalog.nominations[id])
    const stored = await Promise.all(activeIds.map(async id => ({ id, snap: await tx.get(doc(publicDb, `ballots/${user.uid}/choices/${id}`)) })))
    const changes = stored.filter(({ id, snap }) => !snap.exists() || snap.data()?.nomineeId !== draft[id])
    for (const { id } of changes) {
      const nomination = catalog.nominations[id]
      if (!nomination || (draft[id] !== null && !nomination.nominees[draft[id]!])) {
        throw new Error('Один из выбранных участников сейчас в архиве. Выберите другого или пропустите номинацию.')
      }
    }
    tx.set(headerRef, { version: version + 1, catalogRevision: catalog.revision, savedAt: serverTimestamp() })
    for (const { id } of changes) tx.set(doc(publicDb, `ballots/${user.uid}/choices/${id}`), {
      nomineeId: draft[id], version: version + 1, savedAt: serverTimestamp(),
    })
  })
  document.cookie = `komsa-ballot=1; Max-Age=31536000; Path=${import.meta.env.BASE_URL}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`
  return loadBallot()
}

export async function login(username: string, password: string) {
  const normalized = username.trim().toLowerCase()
  if (!/^[a-z0-9._-]{1,50}$/.test(normalized)) throw new Error('Проверьте логин и пароль.')
  await organizerPersistence
  const result = await signInWithEmailAndPassword(organizerAuth, `${normalized}@organizer.komsa.invalid`, password)
  const role = await getDocFromServer(doc(organizerDb, `admins/${result.user.uid}`))
  if (!role.exists() || role.data().role !== 'organizer') {
    await signOut(organizerAuth)
    throw new Error('У аккаунта нет доступа организатора.')
  }
}
export const logout = () => signOut(organizerAuth)
export function watchOrganizerAuth(callback: (authorized: boolean) => void, onError: OnError) {
  return onAuthStateChanged(organizerAuth, async user => {
    if (!user) { callback(false); return }
    try {
      const role = await getDocFromServer(doc(organizerDb, `admins/${user.uid}`))
      callback(role.exists() && role.data().role === 'organizer')
    } catch (error) { callback(false); onError(error as Error) }
  })
}

function combineBallots(headers: QuerySnapshot<DocumentData>, choices: QuerySnapshot<DocumentData>): Ballot[] {
  const ballots = new Map<string, Ballot>(headers.docs.map(s => [s.id, {
    uid: s.id, version: s.data().version, updatedAt: s.data().savedAt?.toMillis() || 0, answers: {},
  }]))
  for (const choice of choices.docs) {
    const owner = choice.ref.parent.parent?.id
    if (owner && ballots.has(owner)) ballots.get(owner)!.answers[choice.id] = choice.data().nomineeId
  }
  return [...ballots.values()]
}

export function watchOrganizer(
  onCatalog: (catalog: Catalog) => void,
  onBallots: (ballots: Ballot[]) => void,
  onOverrides: (overrides: Record<string, string>) => void,
  onError: OnError,
) {
  let headers: QuerySnapshot<DocumentData> | null = null, choices: QuerySnapshot<DocumentData> | null = null
  const emit = () => { if (headers && choices) onBallots(combineBallots(headers, choices)) }
  const unsubs = [
    onSnapshot(doc(organizerDb, 'catalog/private'), snap => { if (snap.exists()) onCatalog(snap.data() as Catalog) }, onError),
    onSnapshot(collection(organizerDb, 'ballots'), snap => { headers = snap; emit() }, onError),
    onSnapshot(collectionGroup(organizerDb, 'choices'), snap => { choices = snap; emit() }, onError),
    onSnapshot(doc(organizerDb, 'adminReveals/settings'), snap => onOverrides(snap.data()?.overrides || {}), onError),
  ]
  return () => unsubs.forEach(unsub => unsub())
}

export async function saveCatalog(next: Catalog) {
  await runTransaction(organizerDb, async tx => {
    const current = await tx.get(doc(organizerDb, 'catalog/private'))
    if (current.data()?.revision !== next.revision) throw new Error('Список уже изменён в другой вкладке. Откройте редактор заново.')
    const catalog: Catalog = { ...next, revision: next.revision + 1 }
    tx.set(doc(organizerDb, 'catalog/private'), catalog)
    tx.set(doc(organizerDb, 'catalog/public'), publicCatalog(catalog))
  })
}

export async function setVoting(open: boolean) {
  await runTransaction(organizerDb, async tx => {
    const ref = doc(organizerDb, 'settings/event')
    const settings = (await tx.get(ref)).data() as Settings
    if (settings.open === open) return
    tx.update(ref, { open, closedAt: open ? null : Date.now() })
  })
}

export async function setTie(nominationId: string, nomineeId: string | null) {
  await runTransaction(organizerDb, async tx => {
    const ref = doc(organizerDb, 'adminReveals/settings')
    const [settings, privateSettings] = await Promise.all([tx.get(doc(organizerDb, 'settings/event')), tx.get(ref)])
    if (settings.data()?.open !== false) throw new Error('Сначала закройте голосование.')
    const overrides = { ...privateSettings.data()?.overrides }
    if (nomineeId) overrides[nominationId] = nomineeId
    else delete overrides[nominationId]
    tx.set(ref, { overrides })
  })
}

export function errorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code
  if (code?.startsWith('auth/')) {
    if (code === 'auth/network-request-failed') return 'Не удалось подключиться. Проверьте соединение и попробуйте ещё раз.'
    if (code === 'auth/too-many-requests') return 'Слишком много попыток. Подождите немного и попробуйте ещё раз.'
    return 'Не удалось войти. Проверьте логин и пароль.'
  }
  if (code === 'permission-denied') return 'Доступ к действию закрыт. Обновите страницу и проверьте состояние голосования.'
  if (code === 'unavailable' || code === 'deadline-exceeded') return 'Нет связи с сервером. Изменения не отправлены — попробуйте ещё раз.'
  return error instanceof Error ? error.message : 'Не получилось выполнить действие. Попробуйте ещё раз.'
}
