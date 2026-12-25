import { useState, type FormEvent } from 'react'
import { Confirm, Portrait, pad } from '../../app/ui'
import { saveCatalog } from '../../data/repository'
import { sorted, type Ballot, type Catalog, type Nomination, type Nominee } from '../../domain/types'
import type { RunAction } from './AdminPage'

type EditForm = { kind: 'nomination'; nomination: Nomination } | { kind: 'nominee'; nominationId: string; nominee: Nominee }
interface ArchiveTarget { nominationId: string; nomineeId?: string; name: string }

export function CatalogEditor({ catalog, ballots, run, busy }: { catalog: Catalog; ballots: Ballot[]; run: RunAction; busy: boolean }) {
  const [edit, setEdit] = useState<EditForm | null>(null)
  const [showArchive, setShowArchive] = useState(false)
  const [archive, setArchive] = useState<ArchiveTarget | null>(null)
  const [formRevision, setFormRevision] = useState(catalog.revision)
  const nominations = sorted(catalog.nominations)
  const startEdit = (form: EditForm) => { setFormRevision(catalog.revision); setEdit(structuredClone(form)) }
  const persist = (next: Catalog, success = 'Список сохранён.') => run(() => saveCatalog(next), success)
  const archiveOrRestore = async (target: ArchiveTarget, archived: boolean) => {
    const next = structuredClone(catalog)
    const n = next.nominations[target.nominationId]
    if (target.nomineeId) n.nominees[target.nomineeId].archived = archived
    else n.archived = archived
    await persist(next, archived ? 'Перенесено в архив. Голоса сохранены.' : 'Восстановлено вместе с голосами.')
    setArchive(null)
  }
  const countFor = (nominationId: string, nomineeId?: string) => ballots.filter(b => nomineeId ? b.answers[nominationId] === nomineeId : typeof b.answers[nominationId] === 'string').length
  const move = (nominationId: string, direction: number, nomineeId?: string) => {
    const next = structuredClone(catalog)
    const list = (nomineeId ? sorted(next.nominations[nominationId].nominees) : sorted(next.nominations)).filter(item => !item.archived)
    const index = list.findIndex(item => item.id === (nomineeId || nominationId))
    if (!list[index + direction]) return
    ;[list[index], list[index + direction]] = [list[index + direction], list[index]]
    list.forEach((item, i) => { item.order = i })
    return persist(next)
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!edit) return
    const next = structuredClone(catalog)
    next.revision = formRevision
    if (edit.kind === 'nomination') {
      const previous = next.nominations[edit.nomination.id]
      next.nominations[edit.nomination.id] = { ...edit.nomination, title: edit.nomination.title.trim(), description: edit.nomination.description.trim(), nominees: previous?.nominees || {} }
    } else {
      const photo = edit.nominee.photo.trim()
      if (photo && !/^https:\/\//i.test(photo)) { document.getElementById('edit-photo')?.focus(); return }
      next.nominations[edit.nominationId].nominees[edit.nominee.id] = { ...edit.nominee, name: edit.nominee.name.trim(), note: edit.nominee.note.trim(), photo }
    }
    if (await persist(next)) setEdit(null)
  }
  const archivedCount = nominations.filter(n => n.archived).length + nominations.reduce((s, n) => s + Object.values(n.nominees).filter(p => p.archived).length, 0)

  return <section className="catalog-editor"><div className="admin-section-heading"><div><h2>Кто в списке</h2><p className="muted">Состав можно менять во время голосования. Старые ответы сохранятся.</p></div><button className="button primary" onClick={() => startEdit({ kind: 'nomination', nomination: { id: `n_${crypto.randomUUID()}`, title: '', description: '', order: nominations.length, archived: false, nominees: {} } })}>+ Номинация</button></div>
    <div className="catalog-tools"><button className="text-link" aria-pressed={showArchive} onClick={() => setShowArchive(v => !v)}>{showArchive ? 'Скрыть архив' : 'Показать архив'} ({archivedCount})</button></div>
    {edit && <form className="edit-form" onSubmit={submit}><div className="edit-form-title"><h3>{edit.kind === 'nomination' ? 'Номинация' : 'Участник'}</h3><button type="button" className="text-link" onClick={() => setEdit(null)}>Закрыть ×</button></div>
      {edit.kind === 'nomination' ? <><label>Название номинации<input autoFocus required maxLength={100} value={edit.nomination.title} onChange={e => setEdit({ ...edit, nomination: { ...edit.nomination, title: e.target.value } })} /></label><label>Описание<textarea maxLength={400} rows={2} value={edit.nomination.description} onChange={e => setEdit({ ...edit, nomination: { ...edit.nomination, description: e.target.value } })} /></label></> : <><div className="form-columns"><label>Имя участника<input autoFocus required maxLength={80} value={edit.nominee.name} onChange={e => setEdit({ ...edit, nominee: { ...edit.nominee, name: e.target.value } })} /></label><label>Подпись<input maxLength={120} value={edit.nominee.note} onChange={e => setEdit({ ...edit, nominee: { ...edit.nominee, note: e.target.value } })} /></label></div><label>Ссылка на фото <span className="muted">(необязательно, https://)</span><input id="edit-photo" type="url" pattern="https://.*" maxLength={2000} value={edit.nominee.photo} onChange={e => setEdit({ ...edit, nominee: { ...edit.nominee, photo: e.target.value } })} /></label><p className="small muted">Фото можно добавить позже. Пока покажем инициалы.</p></>}
      <div className="button-row"><button className="button primary" disabled={busy || (edit.kind === 'nomination' ? !edit.nomination.title.trim() : !edit.nominee.name.trim())}>{busy ? 'Сохраняем…' : 'Сохранить'}</button><button type="button" className="text-link" onClick={() => setEdit(null)}>Отмена</button></div>
    </form>}
    <div className="catalog-list">{nominations.filter(n => showArchive || !n.archived).map((n, i) => <article className={`catalog-nomination ${n.archived ? 'archived' : ''}`} key={n.id} data-testid={`nomination-${n.id}`}><header><span className="tiny-index">{pad(i + 1)}</span><div><h3>{n.title}{n.archived && <span className="archive-label">В архиве</span>}</h3><p className="small muted">{n.description || 'Без описания'}{n.archived ? ` · Сохранено голосов: ${countFor(n.id)}` : ''}</p></div><div className="row-actions"><button className="icon-button" title="Номинация выше" aria-label={`Поднять ${n.title}`} onClick={() => move(n.id, -1)}>↑</button><button className="icon-button" title="Номинация ниже" aria-label={`Опустить ${n.title}`} onClick={() => move(n.id, 1)}>↓</button><button className="text-link" onClick={() => startEdit({ kind: 'nomination', nomination: n })}>Изменить</button>{n.archived ? <button className="text-link" onClick={() => archiveOrRestore({ nominationId: n.id, name: n.title }, false)}>Вернуть</button> : <button className="text-link subtle" onClick={() => setArchive({ nominationId: n.id, name: n.title })}>В архив</button>}</div></header>
      <div className="catalog-nominees">{sorted(n.nominees).filter(p => showArchive || !p.archived).map(p => <div className={`catalog-person ${p.archived ? 'archived-person' : ''}`} key={p.id} data-testid={`nominee-${n.id}-${p.id}`}><Portrait name={p.name} photo={p.photo} /><div className="person-name"><strong>{p.name}</strong><span className="small muted">{p.archived ? `В архиве · ${countFor(n.id, p.id)} голосов сохранено` : p.note}</span></div><div className="row-actions"><button className="icon-button" aria-label={`Поднять ${p.name}`} onClick={() => move(n.id, -1, p.id)}>↑</button><button className="icon-button" aria-label={`Опустить ${p.name}`} onClick={() => move(n.id, 1, p.id)}>↓</button><button className="text-link" onClick={() => startEdit({ kind: 'nominee', nominationId: n.id, nominee: p })}>Изменить</button>{p.archived ? <button className="text-link" onClick={() => archiveOrRestore({ nominationId: n.id, nomineeId: p.id, name: p.name }, false)}>Вернуть</button> : <button className="text-link subtle" onClick={() => setArchive({ nominationId: n.id, nomineeId: p.id, name: p.name })}>В архив</button>}</div></div>)}</div>
      {!n.archived && <button className="text-link add-person" onClick={() => startEdit({ kind: 'nominee', nominationId: n.id, nominee: { id: `p_${crypto.randomUUID()}`, name: '', note: '', photo: '', order: Object.keys(n.nominees).length, archived: false } })}>+ Добавить участника</button>}
    </article>)}</div>
    {!nominations.length && <p className="empty-state">Начните с первой номинации, затем добавьте участников.</p>}
    {archive && <Confirm title={`В архив: ${archive.name}?`} confirmText="Перенести в архив" busy={busy} onCancel={() => setArchive(null)} onConfirm={() => archiveOrRestore(archive, true)}><p>Запись исчезнет из голосования. Её голоса сохранятся, но не будут участвовать в подсчёте до восстановления.</p></Confirm>}
  </section>
}
