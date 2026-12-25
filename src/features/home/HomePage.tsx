import { useState } from 'react'
import { useEvent } from '../../app/context'
import { Arrow, href, pad } from '../../app/ui'
import ornament from '../../assets/ornament.svg'
import { sorted } from '../../domain/types'

function Ornament() {
  const [swings, setSwings] = useState(0)
  return <div className="pine-art">
    <button className="ornament-button" type="button" onClick={() => setSwings(count => count + 1)}>
      <img key={swings} className={swings ? 'swing' : undefined} src={ornament} alt="" width={600} height={650} />
      <span>Качнуть игрушку <span aria-hidden="true">↗</span></span>
    </button>
    <span className="ornament-tag">Комсомольск-<br />на-Амуре</span>
  </div>
}

export function HomePage() {
  const { settings, catalog } = useEvent()
  const nominations = catalog ? sorted(catalog.nominations) : []
  const closed = settings?.open === false
  const waiting = closed && settings.closedAt === null
  return <main className="home-page">
    <section className="pine-hero" aria-labelledby="poster-title">
      <div className="pine-copy">
        <p className="eyebrow poster-status">{settings && <i className={`status-dot${settings.open ? ' open' : ''}`} aria-hidden="true" />}{waiting ? 'Голосование ещё не открыто' : closed ? 'Голосование завершено' : settings?.open ? 'Голосование открыто' : 'Новогодняя премия'}</p>
        <h1 id="poster-title">Голосование <em>2026.</em></h1>
        <p className="hero-lead">{waiting ? 'Дождитесь открытия голосования.' : closed ? 'Бюллетени больше не принимаются.' : 'Выберите участников в номинациях.'}</p>
        {!closed && <><a href={href('vote')} className="button primary hero-button">Голосовать<Arrow diagonal /></a><p className="hero-note">Без регистрации. Выбор можно изменить до закрытия голосования.</p></>}
      </div>
      <Ornament />
    </section>
    <section className="home-program" aria-labelledby="program-title">
      <div className="program-heading"><h2 id="program-title">Номинации</h2>{nominations.length > 0 && <span className="small muted">Всего: {nominations.length}</span>}</div>
      {nominations.length > 0
        ? <ul className="program-list">{nominations.map((n, i) => <li key={n.id}><span className="tiny-index" aria-hidden="true">{pad(i + 1)}</span><span>{n.title}</span></li>)}</ul>
        : <p className="muted">{catalog ? 'Номинации пока не добавлены.' : 'Список номинаций загружается…'}</p>}
    </section>
  </main>
}
