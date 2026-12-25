import { readFile } from 'node:fs/promises'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, collection, getDoc, getDocs, setDoc, writeBatch, serverTimestamp } from 'firebase/firestore'

let env: RulesTestEnvironment
const publicCatalog = { revision: 1, nominations: {
  n: { id: 'n', title: 'Тест', archived: false, nominees: { a: { id: 'a', name: 'А' }, b: { id: 'b', name: 'Б' } } },
  second: { id: 'second', title: 'Вторая', archived: false, nominees: { c: { id: 'c', name: 'В' } } },
} }

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-komsa-rules', firestore: {
    host: '127.0.0.1', port: 8080, rules: await readFile('firestore.rules', 'utf8'),
  } })
})
afterAll(async () => { await env?.cleanup() })
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore()
    await Promise.all([
      setDoc(doc(db, 'settings/event'), { open: true, closedAt: null }),
      setDoc(doc(db, 'catalog/public'), publicCatalog),
      setDoc(doc(db, 'catalog/private'), { ...publicCatalog, secret: 'archive' }),
      setDoc(doc(db, 'admins/organizer'), { role: 'organizer' }),
      setDoc(doc(db, 'adminReveals/settings'), { overrides: { n: 'a' } }),
    ])
  })
})

function save(uid: string, answers: Record<string, string | null>, version = 1, revision = 1) {
  const db = env.authenticatedContext(uid).firestore()
  const batch = writeBatch(db)
  batch.set(doc(db, `ballots/${uid}`), { version, catalogRevision: revision, savedAt: serverTimestamp() })
  for (const [id, nomineeId] of Object.entries(answers)) {
    batch.set(doc(db, `ballots/${uid}/choices/${id}`), { nomineeId, version, savedAt: serverTimestamp() })
  }
  return batch.commit()
}

describe('доступ и сохранение Firestore', () => {
  it('открывает только публичные данные для посетителя', async () => {
    const db = env.unauthenticatedContext().firestore()
    await assertSucceeds(getDoc(doc(db, 'catalog/public')))
    await assertSucceeds(getDoc(doc(db, 'settings/event')))
    await assertFails(getDoc(doc(db, 'catalog/private')))
    await assertFails(getDoc(doc(db, 'adminReveals/settings')))
    await assertFails(getDocs(collection(db, 'ballots')))
  })
  it('хранившиеся ранее публичные итоги больше нельзя прочитать или обновить', async () => {
    const path = 'publicResults/current'
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore()
      const batch = writeBatch(db)
      batch.update(doc(db, 'settings/event'), { open: false })
      batch.set(doc(db, path), { revision: 1, currentId: 'n', items: { n: { stage: 'winner', rows: [{ name: 'А', votes: 1, rank: 1 }] } } })
      await batch.commit()
    })
    for (const ctx of [env.unauthenticatedContext(), env.authenticatedContext('voter-a'), env.authenticatedContext('organizer')]) {
      await assertFails(getDoc(doc(ctx.firestore(), path)))
    }
    await assertFails(setDoc(doc(env.authenticatedContext('organizer').firestore(), path), { items: {} }))
  })
  it('создаёт один собственный бюллетень и заменяет ответ с новой версией', async () => {
    await assertSucceeds(save('voter-a', { n: 'a' }))
    await assertSucceeds(save('voter-a', { n: 'b' }, 2))
    const db = env.authenticatedContext('voter-a').firestore()
    expect((await getDoc(doc(db, 'ballots/voter-a/choices/n'))).data()?.nomineeId).toBe('b')
    await assertFails(save('voter-a', { n: 'a' }, 2))
    await assertFails(getDoc(doc(env.authenticatedContext('other').firestore(), 'ballots/voter-a')))
    await assertFails(getDocs(collection(env.authenticatedContext('other').firestore(), 'ballots/voter-a/choices')))
  })
  it('запрещает подмену владельца и выдачу себе роли', async () => {
    const db = env.authenticatedContext('voter-a').firestore()
    await assertFails(setDoc(doc(db, 'ballots/someone-else'), { version: 1 }))
    await assertFails(setDoc(doc(db, 'admins/voter-a'), { role: 'organizer' }))
    await assertFails(setDoc(doc(db, 'settings/event'), { open: false }))
  })
  it('отклоняет чужие ID, устаревший каталог и ответ без атомарного заголовка', async () => {
    await assertFails(save('a', { n: 'c' }))
    await assertFails(save('a', { missing: 'a' }))
    await assertFails(save('a', { n: 'a' }, 1, 0))
    const db = env.authenticatedContext('a').firestore()
    await assertFails(setDoc(doc(db, 'ballots/a/choices/n'), { nomineeId: 'a', version: 1, savedAt: serverTimestamp() }))
    await assertSucceeds(save('a', { n: null }))
  })
  it('закрывает запись на уровне базы, включая уже начатое редактирование', async () => {
    await assertSucceeds(save('a', { n: 'a' }))
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'settings/event'), { open: false }))
    await assertFails(save('a', { n: 'b' }, 2))
    await assertFails(save('new', { n: 'a' }))
    await assertSucceeds(getDoc(doc(env.authenticatedContext('a').firestore(), 'ballots/a')))
  })
  it('сохраняет архивный ответ, если меняется другая номинация; позволяет явно заменить его', async () => {
    await assertSucceeds(save('a', { n: 'a' }))
    await env.withSecurityRulesDisabled(async ctx => {
      const updated = structuredClone(publicCatalog)
      delete (updated.nominations.n.nominees as Record<string, unknown>).a
      await setDoc(doc(ctx.firestore(), 'catalog/public'), updated)
    })
    await assertSucceeds(save('a', { second: 'c' }, 2))
    const db = env.authenticatedContext('a').firestore()
    expect((await getDoc(doc(db, 'ballots/a/choices/n'))).data()?.nomineeId).toBe('a')
    await assertFails(save('a', { n: 'a' }, 3))
    await assertSucceeds(save('a', { n: null }, 3))
  })
  it('организатор читает статистику, но роли не редактирует даже из админки', async () => {
    await assertSucceeds(save('a', { n: 'a' }))
    const db = env.authenticatedContext('organizer').firestore()
    await assertSucceeds(getDocs(collection(db, 'ballots')))
    await assertSucceeds(getDoc(doc(db, 'catalog/private')))
    await assertSucceeds(setDoc(doc(db, 'adminReveals/settings'), { overrides: {} }))
    await assertFails(setDoc(doc(db, 'admins/another'), { role: 'organizer' }))
  })
})
