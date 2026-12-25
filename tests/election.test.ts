import { describe, expect, it } from 'vitest'
import type { Answers, Ballot, Catalog, Nominee } from '../src/domain/types'
import { mergeAnswers, publicCatalog, tally } from '../src/domain/election'

const nominee = (id: string, order = 0): Nominee => ({ id, order, name: id, photo: '', note: '', archived: false })
const catalog = (): Catalog => ({ revision: 1, nominations: {
  n: { id: 'n', title: 'Номинация', description: '', order: 0, archived: false,
    nominees: Object.fromEntries(['a', 'b', 'c', 'd', 'e'].map((id, i) => [id, nominee(id, i)])) },
} })
const ballots = (ids: (string | null | undefined)[]): Ballot[] => ids.map((id, i): Ballot => ({
  uid: String(i), version: 1, updatedAt: 0, answers: id === undefined ? {} : { n: id },
}))

describe('бюллетени и рейтинг', () => {
  it('изменение ответа заменяет голос и сохраняет остальные ответы, включая архивные', () => {
    const previous: Answers = { n: 'a', old: 'archived' }
    const updated = mergeAnswers(previous, { n: 'b' })
    expect(updated).toEqual({ n: 'b', old: 'archived' })
    expect(tally(catalog(), [{ ...ballots(['a'])[0], answers: updated }])[0].rows[0]).toMatchObject({ id: 'b', votes: 1 })
  })
  it('отличает пропуск от новой незаполненной номинации', () => {
    const result = tally(catalog(), ballots(['a', null, undefined]))[0]
    expect(result).toMatchObject({ valid: 1, skipped: 1, unanswered: 1, archived: 0 })
    expect(result.rows[0].percent).toBe(100)
  })
  it('архив исключает голоса из процентов и восстановление возвращает их', () => {
    const c = catalog()
    c.nominations.n.nominees.a.archived = true
    const votes = ballots(['a', 'b', 'a'])
    expect(tally(c, votes)[0]).toMatchObject({ valid: 1, archived: 2, archivedVotes: { a: 2 } })
    expect(tally(c, votes)[0].rows.some(row => row.id === 'a')).toBe(false)
    expect(tally(c, votes)[0].rows[0].percent).toBe(100)
    c.nominations.n.nominees.a.archived = false
    expect(tally(c, votes)[0].rows[0]).toMatchObject({ id: 'a', votes: 2 })
  })
  it('замена архивного выбора или явный пропуск не воскрешает старый голос', () => {
    const c = catalog()
    c.nominations.n.nominees.a.archived = true
    const votes = ballots(['a', 'a'])
    votes[0].answers = mergeAnswers(votes[0].answers, { n: 'b' })
    votes[1].answers = mergeAnswers(votes[1].answers, { n: null })
    c.nominations.n.nominees.a.archived = false
    expect(tally(c, votes)[0].rows.find(row => row.id === 'a')?.votes).toBe(0)
    expect(tally(c, votes)[0].skipped).toBe(1)
  })
  it('публичный каталог скрывает архив и сохраняет постоянные ID', () => {
    const c = catalog()
    c.nominations.n.nominees.a.archived = true
    c.nominations.old = { ...c.nominations.n, id: 'old', archived: true }
    const visible = publicCatalog(c)
    expect(Object.keys(visible.nominations)).toEqual(['n'])
    expect(visible.nominations.n.nominees.a).toBeUndefined()
    expect(visible.nominations.n.nominees.b.id).toBe('b')
    expect(c.nominations.n.nominees.a).toBeDefined()
  })
  it('переименование, новая номинация и архив всей номинации не портят голоса', () => {
    const c = catalog()
    c.nominations.n.nominees.a.name = 'Новое имя'
    c.nominations.new = { ...c.nominations.n, id: 'new' }
    expect(tally(c, ballots(['a']))[0].rows[0].name).toBe('Новое имя')
    expect(tally(c, ballots(['a'])).find(n => n.id === 'new')?.unanswered).toBe(1)
    c.nominations.n.archived = true
    expect(tally(c, ballots(['a'])).some(n => n.id === 'n')).toBe(false)
  })
  it('даёт совместные места 1,1,3; нули не награждаются', () => {
    const result = tally(catalog(), ballots(['a', 'a', 'b', 'b', 'c']))[0]
    expect(result.rows.map(r => r.rank)).toEqual([1, 1, 3, 0, 0])
    expect(result.tiedLeaders).toEqual(['a', 'b'])
  })
  it('позволяет выбрать только одного из равных лидеров', () => {
    const votes = ballots(['a', 'b', 'c'])
    expect(tally(catalog(), votes, { n: 'b' })[0].rows.slice(0, 3).map(r => [r.id, r.rank]))
      .toEqual([['b', 1], ['a', 2], ['c', 2]])
    expect(tally(catalog(), ballots(['a', 'a', 'b']), { n: 'b' })[0].override).toBeNull()
  })
})
