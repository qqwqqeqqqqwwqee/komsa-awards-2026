import { test, expect, type Page } from '@playwright/test'
import { readFile, mkdir } from 'node:fs/promises'
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { createRequire } from 'node:module'

process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9100'
const app = initializeApp({ projectId: 'demo-komsa-e2e' }, 'e2e')
const db = getFirestore(app)
const auth = getAuth(app)
const password = 'Local-e2e-only-2026!'
let organizerUid: string, env: RulesTestEnvironment
// Run the official Auth Emulator in this worker, avoiding a second CLI process.
const { AuthEmulator } = createRequire(import.meta.url)('firebase-tools/lib/emulator/auth/index.js')
const testAuth = new AuthEmulator({ projectId: 'demo-komsa-e2e', host: '127.0.0.1', port: 9100 })

test.beforeAll(async () => {
  await testAuth.start()
  env = await initializeTestEnvironment({ projectId: 'demo-komsa-e2e', firestore: {
    host: '127.0.0.1', port: 8080, rules: await readFile('firestore.rules', 'utf8'),
  } })
  try { organizerUid = (await auth.getUserByEmail('organizer@organizer.komsa.invalid')).uid }
  catch { organizerUid = (await auth.createUser({ email: 'organizer@organizer.komsa.invalid', password })).uid }
  await mkdir('.local/screenshots', { recursive: true })
})
test.afterAll(async () => { await env?.cleanup(); await deleteApp(app); await testAuth.stop() })
test.beforeEach(async () => {
  await env.clearFirestore()
  const people = [['alina', 'Алина'], ['nikita', 'Никита'], ['masha', 'Маша'], ['ilya', 'Илья'], ['egor', 'Егор']]
  const definitions = [['person', 'Человек года'], ['soul', 'Душа компании'], ['discovery', 'Открытие года']]
  const catalog = { revision: 1, nominations: Object.fromEntries(definitions.map(([id, title], order) => [id, {
    id, title, description: 'Выберите того, кто сделал этот год особенным.', order, archived: false,
    nominees: Object.fromEntries(people.map(([pid, name], pOrder) => [pid, { id: pid, name, order: pOrder, note: '', photo: '', archived: false }])),
  }])) }
  const batch = db.batch()
  batch.set(db.doc(`admins/${organizerUid}`), { role: 'organizer' })
  batch.set(db.doc('settings/event'), { open: true, closedAt: null })
  batch.set(db.doc('catalog/private'), catalog)
  batch.set(db.doc('catalog/public'), catalog)
  batch.set(db.doc('adminReveals/settings'), { overrides: {} })
  await batch.commit()
})

async function signIn(page: Page) {
  await page.goto('/admin/')
  await page.getByLabel('Логин', { exact: true }).fill('organizer')
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Статистика', exact: true })).toBeVisible()
}
async function fillBallot(page: Page, people: (string | null)[], editing = false) {
  await page.goto('/vote/')
  if (editing) await page.getByRole('button', { name: 'Изменить бюллетень' }).click()
  for (let i = 0; i < people.length; i++) {
    if (people[i] === null) await page.getByRole('button', { name: /Пропустить номинацию|Номинация пропущена/ }).click()
    else await page.getByRole('radio', { name: people[i]!, exact: false }).check()
    await page.getByRole('button', { name: i === people.length - 1 ? 'Проверить ответы' : 'Далее', exact: true }).click()
  }
  await expect(page.getByRole('heading', { name: 'Всё верно?' })).toBeVisible()
  await page.getByRole('button', { name: editing ? 'Сохранить изменения' : 'Отправить бюллетень', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Вы уже проголосовали' })).toBeVisible()
}

test('до первого открытия гости ждут, затем бюллетень открывается без перезагрузки', async ({ page, browser }) => {
  await db.doc('settings/event').set({ open: false, closedAt: null })
  const visitor = await browser.newPage()
  await visitor.goto('/')
  await expect(visitor.getByText('Голосование ещё не открыто', { exact: true })).toBeVisible()
  await expect(visitor.getByRole('link', { name: 'Голосовать', exact: true })).toHaveCount(0)
  await visitor.goto('/vote/')
  await expect(visitor.getByRole('heading', { name: 'Голосование ещё не открыто' })).toBeVisible()

  await signIn(page)
  await page.getByRole('button', { name: 'Открыть голосование', exact: false }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Открыть голосование', exact: true }).click()
  await expect(visitor.getByRole('heading', { name: 'Человек года' })).toBeVisible()
  await visitor.close()
})

test('архивирование целой номинации не блокирует незавершённый бюллетень', async ({ page, browser }) => {
  await page.goto('/vote/')
  await page.getByRole('radio', { name: /Алина/ }).check()
  await page.getByRole('button', { name: 'Далее', exact: true }).click()
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await signIn(admin)
  await admin.getByRole('button', { name: 'Номинации и участники' }).click()
  await admin.getByTestId('nomination-person').getByRole('button', { name: 'В архив', exact: true }).first().click()
  await admin.getByRole('button', { name: 'Перенести в архив' }).click()
  await expect(page.getByRole('heading', { name: 'Открытие года', exact: true })).toBeVisible()
  await page.getByRole('radio', { name: /Маша/ }).check()
  await page.getByRole('button', { name: 'Проверить ответы' }).click()
  await page.getByRole('button', { name: /Душа компании/ }).click()
  await page.getByRole('radio', { name: /Никита/ }).check()
  await page.getByRole('button', { name: 'Далее', exact: true }).click()
  await page.getByRole('button', { name: 'Проверить ответы' }).click()
  await page.getByRole('button', { name: 'Отправить бюллетень' }).click()
  await expect(page.getByRole('heading', { name: 'Вы уже проголосовали' })).toBeVisible()
  const headers = await db.collection('ballots').get()
  expect(headers.size).toBe(1)
  const answers = await headers.docs[0].ref.collection('choices').get()
  expect(answers.docs.map(doc => doc.id).sort()).toEqual(['discovery', 'soul'])
  await adminContext.close()
})

test('голосование, замена ответа, живая правка и архив сохраняют один бюллетень', async ({ browser, page }) => {
  const issues: string[] = []
  page.on('pageerror', e => issues.push(e.message))
  await fillBallot(page, ['Алина', null, 'Никита'])
  expect((await page.context().cookies()).some(c => c.name === 'komsa-ballot')).toBe(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Вы уже проголосовали' })).toBeVisible()
  // Same browser holds a separate organizer identity, without replacing its voter.
  const admin = await page.context().newPage()
  await signIn(admin)
  await expect(admin.getByTestId('ballot-count')).toHaveText('01')
  await fillBallot(page, ['Никита', null, 'Маша'], true)
  await expect(admin.getByTestId('ballot-count')).toHaveText('01')
  const secondContext = await browser.newContext()
  const second = await secondContext.newPage()
  await fillBallot(second, ['Алина', 'Никита', 'Илья'])
  await expect(admin.getByTestId('ballot-count')).toHaveText('02')
  await admin.getByRole('button', { name: 'Номинации и участники' }).click()
  await admin.getByTestId('nominee-person-nikita').getByRole('button', { name: 'В архив', exact: true }).click()
  await admin.getByRole('button', { name: 'Перенести в архив' }).click()
  await expect(admin.getByTestId('nominee-person-nikita')).toHaveCount(0)
  await page.getByRole('button', { name: 'Изменить бюллетень' }).click()
  await expect(page.getByText('Ваш прошлый выбор сейчас в архиве.', { exact: false })).toBeVisible()
  await expect(page.getByRole('radio', { name: /Никита/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Далее', exact: true }).click()
  await page.getByRole('radio', { name: /Маша/ }).check()
  await page.getByRole('button', { name: 'Далее', exact: true }).click()
  await page.getByRole('button', { name: 'Проверить ответы' }).click()
  await page.getByRole('button', { name: 'Сохранить изменения' }).click()
  await expect(page.getByRole('heading', { name: 'Вы уже проголосовали' })).toBeVisible()
  await admin.getByRole('button', { name: 'Показать архив (1)' }).click()
  await expect(admin.getByTestId('nominee-person-nikita')).toContainText('1 голосов сохранено')
  await admin.getByTestId('nominee-person-nikita').getByRole('button', { name: 'Вернуть', exact: true }).click()
  await expect(admin.getByTestId('nominee-person-nikita')).not.toContainText('В архиве')
  await admin.getByTestId('nomination-person').getByRole('button', { name: 'Изменить', exact: true }).first().click()
  await admin.getByLabel('Название номинации').fill('Герой года')
  await admin.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(admin.getByTestId('nomination-person').getByRole('heading', { name: 'Герой года' })).toBeVisible()
  await admin.getByRole('button', { name: '+ Номинация', exact: true }).click()
  await admin.getByLabel('Название номинации').fill('Новая номинация')
  await admin.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(admin.getByRole('heading', { name: 'Новая номинация' })).toBeVisible()
  await page.getByRole('button', { name: 'Изменить бюллетень' }).click()
  await expect(page.getByRole('heading', { name: 'Герой года' })).toBeVisible()
  await expect(page.getByRole('radio', { name: /Никита/ })).toBeChecked()
  const docs = await db.collection('ballots').get()
  expect(docs.size).toBe(2)
  expect(issues).toEqual([])
  await secondContext.close()
})

test('возврат целой номинации и добавление на проверке сохраняют ответы', async ({ page, browser }) => {
  await fillBallot(page, ['Алина', 'Никита', 'Маша'])
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await signIn(admin)
  await admin.getByRole('button', { name: 'Номинации и участники' }).click()
  const firstNomination = admin.getByTestId('nomination-person')
  await firstNomination.getByRole('button', { name: 'В архив', exact: true }).first().click()
  await admin.getByRole('button', { name: 'Перенести в архив' }).click()
  await expect(firstNomination).toHaveCount(0)
  await fillBallot(page, ['Илья', null], true)
  await admin.getByRole('button', { name: 'Показать архив (1)' }).click()
  await expect(firstNomination).toContainText('Сохранено голосов: 1')
  await firstNomination.getByRole('button', { name: 'Вернуть', exact: true }).click()
  await page.getByRole('button', { name: 'Изменить бюллетень' }).click()
  await expect(page.getByRole('radio', { name: /Алина/ })).toBeChecked()
  await page.getByRole('button', { name: 'Далее', exact: true }).click()
  await expect(page.getByRole('radio', { name: /Илья/ })).toBeChecked()
  await page.getByRole('button', { name: 'Далее', exact: true }).click()
  await page.getByRole('button', { name: 'Проверить ответы' }).click()
  await admin.getByRole('button', { name: '+ Номинация', exact: true }).click()
  await admin.getByLabel('Название номинации').fill('За кулисами')
  await admin.getByRole('button', { name: 'Сохранить', exact: true }).click()
  const added = admin.locator('.catalog-nomination').filter({ has: admin.getByRole('heading', { name: 'За кулисами', exact: true }) })
  await expect(added).toBeVisible()
  await page.getByRole('button', { name: /За кулисами/ }).waitFor()
  await expect(page.getByRole('button', { name: 'Сохранить изменения' })).toBeDisabled()
  await added.getByRole('button', { name: '+ Добавить участника', exact: true }).click()
  await admin.getByLabel('Имя участника', { exact: true }).fill('Саша')
  await admin.getByLabel('Подпись', { exact: true }).fill('Всегда рядом')
  await admin.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(added).toContainText('Саша')
  await page.getByRole('button', { name: /За кулисами/ }).click()
  await page.getByRole('radio', { name: /Саша/ }).check()
  await page.getByRole('button', { name: 'Проверить ответы' }).click()
  await page.getByRole('button', { name: 'Сохранить изменения' }).click()
  await expect(page.getByRole('heading', { name: 'Вы уже проголосовали' })).toBeVisible()
  const headers = await db.collection('ballots').get()
  expect(headers.size).toBe(1)
  const answers = await headers.docs[0].ref.collection('choices').get()
  expect(answers.size).toBe(4)
  expect(Object.fromEntries(answers.docs.filter(doc => ['person', 'soul', 'discovery'].includes(doc.id)).map(doc => [doc.id, doc.data().nomineeId])))
    .toEqual({ person: 'alina', soul: 'ilya', discovery: null })
  await adminContext.close()
})

test('закрытие блокирует начатую правку, повторное открытие позволяет её закончить', async ({ page, browser }) => {
  await fillBallot(page, ['Алина', null, 'Маша'])
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await signIn(admin)
  await page.getByRole('button', { name: 'Изменить бюллетень' }).click()
  await page.getByRole('radio', { name: /Никита/ }).check()
  await admin.getByRole('button', { name: 'Закрыть голосование', exact: false }).click()
  await admin.getByRole('alertdialog').getByRole('button', { name: 'Закрыть голосование', exact: true }).click()
  await expect(page.getByText('Ваши ответы сохранены. Голосование завершено.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Далее', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Изменить бюллетень' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'На главную', exact: true })).toBeVisible()
  await admin.getByRole('button', { name: /Открыть снова/ }).click()
  await admin.getByRole('alertdialog').getByRole('button', { name: 'Открыть голосование', exact: true }).click()
  await expect(admin.getByText('Голосование снова открыто.', { exact: true })).toBeVisible()
  const header = (await db.collection('ballots').get()).docs[0]
  expect((await header.ref.collection('choices').doc('person').get()).data()?.nomineeId).toBe('alina')
  await expect(page.getByRole('radio', { name: /Никита/ })).toBeChecked()
  await page.getByRole('button', { name: 'Далее', exact: true }).click()
  await page.getByRole('button', { name: 'Далее', exact: true }).click()
  await page.getByRole('button', { name: 'Проверить ответы' }).click()
  await page.getByRole('button', { name: 'Сохранить изменения' }).click()
  await expect(page.getByRole('heading', { name: 'Вы уже проголосовали' })).toBeVisible()
  expect((await header.ref.collection('choices').doc('person').get()).data()?.nomineeId).toBe('nikita')
  await adminContext.close()
})

test('новая ссылка на фото заменяет ранее недоступное изображение', async ({ page, browser }) => {
  await page.route('https://photos.example.test/**', async route => {
    if (route.request().url().endsWith('/broken.png')) await route.fulfill({ status: 404, body: '' })
    else await route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#c2d3db"/></svg>' })
  })
  await Promise.all(['catalog/private', 'catalog/public'].map(path => db.doc(path).update({ 'nominations.person.nominees.alina.photo': 'https://photos.example.test/broken.png' })))
  await page.goto('/vote/')
  const photo = page.locator('.choice').filter({ has: page.getByRole('radio', { name: /Алина/ }) }).locator('img')
  await expect(photo).toHaveCount(1)
  await expect(photo).toBeHidden()
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await signIn(admin)
  await admin.getByRole('button', { name: 'Номинации и участники' }).click()
  await admin.getByTestId('nominee-person-alina').getByRole('button', { name: 'Изменить', exact: true }).click()
  await admin.getByLabel('Ссылка на фото', { exact: false }).fill('https://photos.example.test/working.svg')
  await admin.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(photo).toHaveAttribute('src', 'https://photos.example.test/working.svg')
  await expect(photo).toBeVisible()
  await expect.poll(() => photo.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(40)
  await adminContext.close()
})

test('устаревшая вкладка не перезаписывает новый голос', async ({ page }) => {
  await fillBallot(page, ['Алина', null, 'Маша'])
  await page.getByRole('button', { name: 'Изменить бюллетень' }).click()
  await page.getByRole('radio', { name: /Илья/ }).check()
  await page.getByRole('button', { name: 'Далее', exact: true }).click()
  await page.getByRole('button', { name: 'Далее', exact: true }).click()
  await page.getByRole('button', { name: 'Проверить ответы' }).click()
  const other = await page.context().newPage()
  // Both pages now edit version 1 using the same persistent voter identity.
  await other.goto('/vote/')
  for (const [index, person] of ['Никита', 'Алина', 'Егор'].entries()) {
    await other.getByRole('radio', { name: person, exact: false }).check()
    await other.getByRole('button', { name: index === 2 ? 'Проверить ответы' : 'Далее', exact: true }).click()
  }
  await other.getByRole('button', { name: 'Сохранить изменения' }).click()
  await expect(other.getByRole('heading', { name: 'Вы уже проголосовали' })).toBeVisible()
  await page.getByRole('button', { name: 'Сохранить изменения' }).click()
  await expect(page.getByRole('alert')).toContainText('Бюллетень изменился в другой вкладке')
  const headers = await db.collection('ballots').get()
  expect(headers.size).toBe(1)
  expect(headers.docs[0].data().version).toBe(2)
  expect((await headers.docs[0].ref.collection('choices').doc('person').get()).data()?.nomineeId).toBe('nikita')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Вы уже проголосовали' })).toBeVisible()
  await page.getByRole('button', { name: 'Изменить бюллетень' }).click()
  await expect(page.getByRole('radio', { name: /Никита/ })).toBeChecked()
})

test('устаревший редактор организатора не затирает свежие изменения', async ({ page }) => {
  await signIn(page)
  await page.getByRole('button', { name: 'Номинации и участники' }).click()
  await page.getByTestId('nomination-person').getByRole('button', { name: 'Изменить', exact: true }).first().click()
  await page.getByLabel('Название номинации').fill('Правка из старой вкладки')
  const other = await page.context().newPage()
  await signIn(other)
  await other.getByRole('button', { name: 'Номинации и участники' }).click()
  await other.getByTestId('nomination-person').getByRole('button', { name: 'Изменить', exact: true }).first().click()
  await other.getByLabel('Название номинации').fill('Сохранённая правка')
  await other.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(other.getByRole('heading', { name: 'Сохранённая правка', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Список уже изменён в другой вкладке')
  expect((await db.doc('catalog/private').get()).data()?.nominations.person.title).toBe('Сохранённая правка')
  await expect(page.getByLabel('Название номинации')).toHaveValue('Правка из старой вкладки')
})

test('после закрытия места, голоса и проценты остаются в кабинете', async ({ browser, page }) => {
  const ids = ['alina', 'alina', 'alina', 'alina', 'nikita', 'nikita', 'masha', 'masha', 'ilya', 'egor']
  const batch = db.batch()
  ids.forEach((id, i) => {
    batch.set(db.doc(`ballots/fixture-${i}`), { version: 1, catalogRevision: 1, savedAt: Timestamp.now() })
    batch.set(db.doc(`ballots/fixture-${i}/choices/person`), { nomineeId: id, version: 1, savedAt: Timestamp.now() })
  })
  await batch.commit()
  await signIn(page)
  await expect(page.getByTestId('ballot-count')).toHaveText('10')
  await page.getByRole('button', { name: 'Закрыть голосование', exact: false }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Закрыть голосование', exact: true }).click()
  await expect(page.getByText('Голосование закрыто.', { exact: true })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Разделы кабинета' }).getByRole('button')).toHaveText(['Статистика', 'Номинации и участники'])
  const category = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Человек года' }) })
  const first = category.locator('.stat-row').first()
  await expect(first).toContainText('Алина')
  await expect(first.getByText('4 / 40%', { exact: true })).toBeVisible()
  await expect(category.locator('.stat-rank')).toHaveText(['Место 1', 'Место 2', 'Место 2', 'Место 4', 'Место 4'])
  await page.screenshot({ path: '.local/screenshots/admin-desktop.png', fullPage: true, animations: 'disabled' })

  const visitorContext = await browser.newContext()
  const visitor = await visitorContext.newPage()
  await visitor.goto('/')
  await expect(visitor.getByText('Голосование завершено', { exact: true })).toBeVisible()
  await expect(visitor.getByRole('link', { name: 'Голосовать', exact: true })).toHaveCount(0)
  await expect(visitor.getByRole('link', { name: 'Итоги', exact: true })).toHaveCount(0)
  await visitor.getByRole('link', { name: 'Голосование', exact: true }).click()
  await expect(visitor.getByRole('heading', { name: 'Голосование завершено' })).toBeVisible()
  await expect(visitor.getByRole('link', { name: /итог/i })).toHaveCount(0)
  await visitor.goto('/results/')
  await expect(visitor.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible()
  await expect(visitor.getByRole('link', { name: 'На главную', exact: true })).toBeVisible()
  await visitor.goto('/admin/')
  await expect(visitor.getByLabel('Логин', { exact: true })).toBeVisible()
  await expect(visitor.getByRole('heading', { name: 'Подсчёт голосов' })).toHaveCount(0)
  await visitorContext.close()
})

test('кабинет показывает совместные места и сохраняет частное решение при ничьей', async ({ page }) => {
  const batch = db.batch()
  for (const [index, nomineeId] of ['alina', 'nikita'].entries()) {
    batch.set(db.doc(`ballots/shared-${index}`), { version: 1, catalogRevision: 1, savedAt: Timestamp.now() })
    batch.set(db.doc(`ballots/shared-${index}/choices/soul`), { nomineeId, version: 1, savedAt: Timestamp.now() })
  }
  await batch.commit()
  await signIn(page)
  const category = (name: string) => page.getByRole('article').filter({ has: page.getByRole('heading', { name }) })
  const soul = category('Душа компании')
  const tie = soul.getByLabel('Решение при ничьей')
  await expect(tie).toHaveCount(0)
  await page.getByRole('button', { name: 'Закрыть голосование', exact: false }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Закрыть голосование', exact: true }).click()
  await expect(category('Человек года').getByText('Нет действительных голосов.')).toBeVisible()
  await expect(soul.locator('.stat-rank').filter({ hasText: 'Место 1' })).toHaveCount(2)
  await expect(tie).toHaveValue('')
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Рейтинг с ничьей, ${width}px`).toBe(true)
  }
  await tie.selectOption('nikita')
  await expect(page.getByText('Решение по ничьей сохранено.', { exact: true })).toBeVisible()
  await expect(soul.locator('.stat-row').first()).toContainText('Никита')
  await expect(soul.locator('.stat-rank').nth(1)).toHaveText('Место 2')
  await page.reload()
  await expect(tie).toHaveValue('nikita')
  await tie.selectOption('')
  await expect(page.getByText('Решение по ничьей сохранено.', { exact: true })).toBeVisible()
  await expect(soul.locator('.stat-rank').filter({ hasText: 'Место 1' })).toHaveCount(2)
})

test('длинные названия и псевдонимы помещаются в публичных страницах и кабинете', async ({ page, browser }) => {
  const title = 'Самаянеожиданнаяноминациядлянезабываемоговечера'
  const name = 'Участниксоченьдлиннымпсевдонимом'
  await Promise.all(['catalog/private', 'catalog/public'].map(path => db.doc(path).update({
    'nominations.person.title': title,
    'nominations.person.description': 'Описаниеноминациибезпробелов'.repeat(4),
    'nominations.person.nominees.alina.name': name,
    'nominations.person.nominees.alina.note': 'Подписькучастникубезпробелов'.repeat(3),
  })))
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await signIn(admin)
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await admin.setViewportSize({ width, height: 900 })
    for (const route of ['/', '/vote/']) {
      await page.goto(route)
      const nominationTitle = route === '/'
        ? page.getByRole('region', { name: 'Номинации', exact: true }).getByText(title, { exact: true })
        : page.getByRole('heading', { name: title, exact: true })
      await expect(nominationTitle).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${route}, ${width}px`).toBe(true)
    }
    for (const tab of ['Статистика', 'Номинации и участники']) {
      await admin.getByRole('button', { name: tab, exact: true }).click()
      expect(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tab}, ${width}px`).toBe(true)
    }
  }
  await adminContext.close()
})

test('мобильный кабинет не выходит за ширину экрана', async ({ page }) => {
  await signIn(page)
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 })
    for (const tab of ['Статистика', 'Номинации и участники']) {
      await page.getByRole('button', { name: tab, exact: true }).click()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tab}, ${width}px`).toBe(true)
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Номинации и участники', exact: true }).click()
  await page.screenshot({ path: '.local/screenshots/admin-catalog-mobile.png', fullPage: true, animations: 'disabled' })
  await page.getByRole('button', { name: '+ Номинация', exact: true }).click()
  await expect(page.getByLabel('Название номинации')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Выйти', exact: false }).click()
  await expect(page.getByLabel('Логин', { exact: true })).toBeVisible()
})

test('прямые адреса и вёрстка на телефоне и широком экране', async ({ page }) => {
  const issues: string[] = []
  page.on('pageerror', e => issues.push(e.message))
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Голосование 2026.' })).toBeVisible()
  await expect(page.getByText('Голосование открыто', { exact: true })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: '.local/screenshots/home-desktop.png', fullPage: true })
  for (const width of [320, 390, 768, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    for (const route of ['/', '/vote/', '/admin']) {
      await page.goto(route)
      await expect(page.locator('h1')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      if (route === '/') await expect(page.getByRole('link', { name: 'Голосовать', exact: true })).toBeInViewport()
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByText('Голосование открыто', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Номинации', exact: true }).getByRole('listitem')).toHaveCount(3)
  await page.screenshot({ path: '.local/screenshots/home-mobile.png', fullPage: true })
  await page.goto('/vote/')
  await expect(page.getByRole('radio', { name: /Алина/ })).toBeVisible()
  await page.screenshot({ path: '.local/screenshots/vote-mobile.png', fullPage: true })
  await page.goto('/admin/')
  await expect(page.getByLabel('Логин', { exact: true })).toBeVisible()
  await page.screenshot({ path: '.local/screenshots/login-mobile.png', fullPage: true })
  expect(issues).toEqual([])
})
