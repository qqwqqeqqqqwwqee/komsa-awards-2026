import { useEffect, useState, type FormEvent } from 'react'
import { useEvent } from '../../app/context'
import { Arrow, Confirm, Loading, Mark, Message, pad } from '../../app/ui'
import { errorMessage, login, logout, setVoting, watchOrganizer, watchOrganizerAuth } from '../../data/repository'
import { sorted, type Ballot, type Catalog } from '../../domain/types'
import { CatalogEditor } from './CatalogEditor'
import { Statistics } from './Statistics'

export type RunAction = (task: () => Promise<void>, success?: string) => Promise<boolean>

export default function AdminPage() {
  const { settings, error: connectionError } = useEvent()
  const [authorized, setAuthorized] = useState<boolean | null>(null)
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [ballots, setBallots] = useState<Ballot[] | null>(null)
  const [overrides, setOverrides] = useState<Record<string, string> | null>(null)
  const [view, setView] = useState<'stats' | 'catalog'>('stats')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmVoting, setConfirmVoting] = useState(false)

  useEffect(() => watchOrganizerAuth(setAuthorized, e => setError(errorMessage(e))), [])
  useEffect(() => {
    if (!authorized) { setCatalog(null); setBallots(null); setOverrides(null); return }
    return watchOrganizer(setCatalog, setBallots, setOverrides, e => setError(errorMessage(e)))
  }, [authorized])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 5000)
    return () => clearTimeout(timer)
  }, [notice])

  const run: RunAction = async (task, success = '') => {
    if (busy) return false
    setBusy(true); setError(''); setNotice('')
    try { await task(); setNotice(success); return true }
    catch (e) { setError(errorMessage(e)); return false }
    finally { setBusy(false) }
  }
  const submitLogin = async (event: FormEvent) => {
    event.preventDefault()
    if (await run(() => login(username, password))) setPassword('')
  }

  if (authorized === null) return <main className="page-shell"><Loading label="Проверяем доступ…" /></main>
  if (!authorized) return <main className="page-shell login-page"><div className="login-intro"><p className="eyebrow">Комса Awards / 2026</p><h1>Кабинет организатора</h1><Mark className="login-mark" /></div><form className="login-form" onSubmit={submitLogin}><h2>Вход</h2><label>Логин<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={username} onChange={e => setUsername(e.target.value)} /></label><label>Пароль<input name="password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>{(error || connectionError) && <Message error>{error || connectionError}</Message>}<button className="button primary" disabled={busy}>{busy ? 'Входим…' : 'Войти'}<Arrow /></button><p className="small muted">Если забыли пароль, обратитесь к тому, кто настраивал премию.</p></form></main>
  if (!catalog || !ballots || !settings || !overrides) return <main className="page-shell">{error || connectionError ? <Message error>{error || connectionError}</Message> : <Loading label="Загружаем кабинет…" />}</main>

  const waiting = !settings.open && settings.closedAt === null
  return <main className="page-shell admin-page"><div className="admin-title"><div><p className="eyebrow">Комса Awards / 2026</p><h1>Кабинет организатора</h1></div><button className="text-link muted" disabled={busy} onClick={() => run(logout)}>Выйти ↗</button></div>
    <div className="admin-overview"><div><span className="metric-label">Бюллетеней</span><strong data-testid="ballot-count">{pad(ballots.length)}</strong></div><div><span className="metric-label">Номинаций</span><strong>{pad(sorted(catalog.nominations).filter(n => !n.archived).length)}</strong></div><div className="voting-status"><span className="metric-label">Голосование</span><span><i className={`status-dot ${settings.open ? 'open' : ''}`} />{waiting ? 'Ещё не открыто' : settings.open ? 'Открыто' : 'Закрыто'}</span><button className="text-link" disabled={busy} onClick={() => setConfirmVoting(true)}>{waiting ? 'Открыть голосование' : settings.open ? 'Закрыть голосование' : 'Открыть снова'} ↗</button></div></div>
    <nav className="admin-tabs" aria-label="Разделы кабинета">{([['stats', 'Статистика'], ['catalog', 'Номинации и участники']] as const).map(([id, title]) => <button key={id} aria-current={view === id ? 'page' : undefined} onClick={() => { setView(id); setError(''); setNotice('') }}>{title}</button>)}</nav>
    {(error || connectionError) && <Message error>{error || connectionError}</Message>}{notice && <Message>{notice}</Message>}
    <fieldset className="admin-workspace" disabled={busy} aria-busy={busy}>
      {view === 'stats' && <Statistics catalog={catalog} ballots={ballots} overrides={overrides} open={settings.open} run={run} />}
      {view === 'catalog' && <CatalogEditor catalog={catalog} ballots={ballots} run={run} busy={busy} />}
    </fieldset>
    {busy && <div className="saving-indicator" role="status">Сохраняем…</div>}
    {confirmVoting && <Confirm busy={busy} title={waiting ? 'Открыть голосование?' : settings.open ? 'Завершить голосование?' : 'Открыть голосование снова?'} confirmText={settings.open ? 'Закрыть голосование' : 'Открыть голосование'} onCancel={() => setConfirmVoting(false)} onConfirm={async () => { await run(() => setVoting(!settings.open), waiting ? 'Голосование открыто.' : settings.open ? 'Голосование закрыто.' : 'Голосование снова открыто.'); setConfirmVoting(false) }}><p>{settings.open ? 'Участники больше не смогут отправлять или менять ответы.' : 'Участники смогут отправлять и менять ответы.'}</p></Confirm>}
  </main>
}
