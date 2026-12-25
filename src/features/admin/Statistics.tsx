import { pad, percent, votesLabel } from '../../app/ui'
import { setTie } from '../../data/repository'
import { tally } from '../../domain/election'
import type { Ballot, Catalog } from '../../domain/types'
import type { RunAction } from './AdminPage'

export function Statistics({ catalog, ballots, overrides, open, run }: {
  catalog: Catalog; ballots: Ballot[]; overrides: Record<string, string>; open: boolean; run: RunAction
}) {
  const results = tally(catalog, ballots, open ? undefined : overrides)
  return <section className="statistics">
    <div className="admin-section-heading"><div><h2>Подсчёт голосов</h2><p className="muted">Проценты — от действительных голосов в каждой номинации.</p></div>{open && <span className="small muted">Обновляется автоматически</span>}</div>
    {!results.length && <p className="empty-state">Пока нет активных номинаций. Добавьте первую в соседнем разделе.</p>}
    <div className="statistics-grid">{results.map((n, i) => <article className="stat-nomination" key={n.id}>
      <div className="stat-heading"><span className="tiny-index">{pad(i + 1)}</span><h3>{n.title}</h3><span className="small muted">{votesLabel(n.valid)}</span></div>
      {!open && n.valid === 0 && <p className="small muted stat-empty">Нет действительных голосов.</p>}
      <div className="stat-rows">{n.rows.map(row => <div key={row.id} className="stat-row">
        <div>
          <span className="stat-person"><span className="stat-rank" data-leading={row.rank === 1 || undefined}><span className="sr-only">{row.rank ? 'Место ' : 'Без места'}</span><span aria-hidden={row.rank === 0 || undefined}>{row.rank || '—'}</span></span><span>{row.name}</span></span>
          <strong>{row.votes}<span> / {percent(row.percent)}</span></strong>
        </div>
        <div className="stat-track" aria-hidden="true"><span style={{ width: `${row.percent}%` }} /></div>
      </div>)}</div>
      <div className="stat-foot"><span>Пропуски <b>{n.skipped}</b></span><span>Без ответа <b>{n.unanswered}</b></span><span>В архиве <b>{n.archived}</b></span></div>
      {!open && n.tiedLeaders.length > 1 && <label className="tie-control">Решение при ничьей
        <select value={n.override || ''} onChange={event => {
          const nomineeId = event.currentTarget.value || null
          void run(() => setTie(n.id, nomineeId), 'Решение по ничьей сохранено.')
        }}>
          <option value="">Совместное первое место</option>
          {n.tiedLeaders.map(id => <option value={id} key={id}>{catalog.nominations[n.id].nominees[id].name}</option>)}
        </select>
      </label>}
    </article>)}</div>
    {open && ballots.length === 0 && <p className="small muted">Первые голоса появятся здесь после отправки бюллетеней.</p>}
  </section>
}
