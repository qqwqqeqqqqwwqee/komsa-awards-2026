import { useEffect, useRef, useState } from 'react'
import { useEvent } from '../../app/context'
import { Arrow, Loading, Mark, Message, Portrait, href, pad } from '../../app/ui'
import { errorMessage, loadBallot, saveBallot } from '../../data/repository'
import { mergeAnswers } from '../../domain/election'
import { sorted, type Answers, type Ballot } from '../../domain/types'

interface DraftStorage { uid: string; baseVersion: number; answers: Answers }
const draftKey = 'komsa-awards-draft-v1'

export default function VotePage() {
  const { catalog, settings, error: connectionError } = useEvent()
  const [ballot, setBallot] = useState<Ballot | null>(null)
  const [draft, setDraft] = useState<Answers>({})
  const [screen, setScreen] = useState<'steps' | 'review' | 'done'>('steps')
  const [step, setStep] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const nominations = catalog ? sorted(catalog.nominations) : []
  const nomination = nominations[Math.min(step, nominations.length - 1)]
  const eventReady = settings !== null
  const waiting = settings?.open === false && settings.closedAt === null

  useEffect(() => {
    if (!eventReady || waiting) return
    let active = true
    setError('')
    loadBallot().then(saved => {
      if (!active) return
      let stored: DraftStorage | null = null
      try { stored = JSON.parse(localStorage.getItem(draftKey) || 'null') } catch { /* ignore invalid local draft */ }
      setBallot(saved)
      const hasDraft = stored?.uid === saved.uid && stored.baseVersion === saved.version
      setDraft(hasDraft ? mergeAnswers(saved.answers, stored!.answers) : saved.answers)
      setScreen(saved.version && !hasDraft ? 'done' : 'steps')
    }).catch(e => { if (active) setError(errorMessage(e)) })
    return () => { active = false }
  }, [attempt, eventReady, waiting])

  useEffect(() => {
    if (ballot && screen !== 'done') {
      try { localStorage.setItem(draftKey, JSON.stringify({ uid: ballot.uid, baseVersion: ballot.version, answers: draft })) } catch { /* private storage can be full */ }
    }
  }, [draft, ballot, screen])
  useEffect(() => { setStep(s => Math.min(s, Math.max(0, nominations.length - 1))) }, [nominations.length])
  useEffect(() => { headingRef.current?.focus({ preventScroll: true }) }, [step, screen])

  const choose = (value: string | null) => { if (nomination) { setDraft(d => ({ ...d, [nomination.id]: value })); setError('') } }
  const advance = () => {
    if (step >= nominations.length - 1) setScreen('review')
    else setStep(s => s + 1)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const submit = async () => {
    if (!ballot || !catalog) return
    setBusy(true); setError('')
    try {
      const saved = await saveBallot(draft, ballot.version, catalog.revision)
      setBallot(saved); setDraft(saved.answers); setScreen('done')
      localStorage.removeItem(draftKey)
    } catch (e) { setError(errorMessage(e)) }
    finally { setBusy(false) }
  }

  if (connectionError || (!ballot && error)) return <main className="page-shell state-page"><Message error>{connectionError || error}</Message><button className="button" onClick={() => { setAttempt(n => n + 1); if (connectionError) location.reload() }}>Попробовать ещё раз</button></main>
  if (waiting) return <main className="page-shell state-page"><h1>Голосование ещё не открыто</h1><p className="state-description">Дождитесь открытия голосования.</p><a className="button" href={href()}>На главную</a></main>
  if (!ballot || !catalog || !settings) return <main className="page-shell"><Loading label="Открываем ваш бюллетень…" /></main>
  if (screen === 'done' || !settings.open) {
    const added = nominations.filter(n => ballot.answers[n.id] === undefined).length
    return <main className="page-shell state-page ballot-done"><div className="done-symbol" aria-hidden="true">{ballot.version ? '✓' : <Mark />}</div>
      <p className="eyebrow">Ваш бюллетень / 2026</p><h1 ref={headingRef} tabIndex={-1}>{ballot.version ? 'Вы уже проголосовали' : 'Голосование завершено'}</h1>
      <p className="state-description">{settings.open ? 'Ответы сохранены. Их можно изменить до закрытия голосования.' : ballot.version ? 'Ваши ответы сохранены. Голосование завершено.' : 'Бюллетени больше не принимаются.'}</p>
      {settings.open && added > 0 && <Message>У вас {added} {added === 1 ? 'номинация без ответа' : 'номинации без ответа'}. Можно дополнить бюллетень.</Message>}
      <div className="button-row">{settings.open && <button className="button primary" onClick={() => { setScreen('steps'); setStep(0) }}>Изменить бюллетень <Arrow /></button>}<a className="text-link" href={href()}>На главную <Arrow diagonal /></a></div>
      <p className="small muted">Один бюллетень в этом браузере.</p>
    </main>
  }
  if (!nominations.length) return <main className="page-shell state-page"><h1>Номинаций пока нет</h1><p className="state-description">Список появится после того, как организатор добавит номинации.</p></main>

  if (screen === 'review') {
    const missing = nominations.filter(n => draft[n.id] === undefined)
    return <main className="page-shell review-page"><div className="section-heading"><p className="eyebrow">Последний шаг</p><h1 ref={headingRef} tabIndex={-1}>Всё верно?</h1><p className="muted">Проверьте ответы перед отправкой. Нажмите на строку, чтобы изменить выбор.</p></div>
      <div className="review-list">{nominations.map((n, i) => <button key={n.id} onClick={() => { setStep(i); setScreen('steps') }}><span className="tiny-index">{pad(i + 1)}</span><span><span className="review-title">{n.title}</span><strong>{draft[n.id] === undefined ? 'Нужен ответ или пропуск' : draft[n.id] === null ? 'Пропущено' : n.nominees[draft[n.id]!]?.name || 'Сохранённый выбор в архиве'}</strong></span><span className="review-edit">Изменить ↗</span></button>)}</div>
      {missing.length > 0 && <Message>Список обновился: заполните новые номинации или пропустите их.</Message>}
      {error && <Message error>{error}</Message>}
      <div className="vote-actions"><button className="button" disabled={busy} onClick={() => { setScreen('steps'); setStep(nominations.length - 1) }}>← Назад</button><button className="button primary" disabled={busy || missing.length > 0} onClick={submit}>{busy ? 'Сохраняем…' : ballot.version ? 'Сохранить изменения' : 'Отправить бюллетень'}<Arrow /></button></div>
      <p className="small muted">До закрытия голосования можно будет вернуться и изменить ответы.</p>
    </main>
  }

  const selected = draft[nomination.id]
  const archivedSelection = typeof selected === 'string' && !nomination.nominees[selected]
  const nominees = sorted(nomination.nominees)
  const choiceCount = Math.min(nominees.length, 5)
  return <main className="page-shell vote-page"><aside className="vote-aside"><p className="eyebrow">Бюллетень</p><h2>Номинации</h2><div className="vote-progress" aria-hidden="true"><span style={{ width: `${(step + 1) / nominations.length * 100}%` }} /></div><div className="vote-index">{nominations.map((n, i) => <button key={n.id} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}><span aria-hidden="true">{pad(i + 1)}</span><span>{n.title}</span><span className="index-check" aria-hidden="true">{draft[n.id] !== undefined ? '✓' : ''}</span></button>)}</div></aside>
    <section className="vote-content"><p className="eyebrow vote-kicker">Номинация {step + 1} из {nominations.length}</p><h1 ref={headingRef} tabIndex={-1}>{nomination.title}</h1><p className="vote-description">{nomination.description || 'Выберите одного участника или пропустите номинацию.'}</p>
      {archivedSelection && <Message>Ваш прошлый выбор сейчас в архиве. Он сохранится, если вы не выберете другого участника или пропуск.</Message>}
      <fieldset className={`choices choices-count-${choiceCount}`}><legend className="sr-only">{nomination.title}</legend>{nominees.map(p => <label key={p.id} className={`choice ${selected === p.id ? 'selected' : ''}`}><input type="radio" name={nomination.id} value={p.id} checked={selected === p.id} onChange={() => choose(p.id)} /><span className="choice-visual"><Portrait name={p.name} photo={p.photo} /><span className="choice-radio" aria-hidden="true">{selected === p.id ? '✓' : '+'}</span></span><span className="choice-info"><strong>{p.name}</strong>{p.note && <span>{p.note}</span>}</span></label>)}</fieldset>
      {!Object.keys(nomination.nominees).length && <Message>Участников ещё добавляют. Пока эту номинацию можно пропустить.</Message>}
      <button className={`skip-button ${selected === null ? 'is-skipped' : ''}`} onClick={() => choose(null)}>{selected === null ? '✓ Номинация пропущена' : 'Пропустить номинацию'}</button>
      {error && <Message error>{error}</Message>}
      <div className="vote-actions"><button className="button back-button" disabled={step === 0} onClick={() => setStep(s => s - 1)}>← Назад</button><button className="button primary" disabled={selected === undefined} onClick={advance}>{step === nominations.length - 1 ? 'Проверить ответы' : 'Далее'}<Arrow /></button></div><p className="vote-save-note">Ответы отправятся только после вашей проверки.</p>
    </section>
  </main>
}
