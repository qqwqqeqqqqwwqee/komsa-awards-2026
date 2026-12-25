import type { ReactNode } from 'react'

export const href = (route = '') => `${import.meta.env.BASE_URL}${route ? `${route}/` : ''}`
export const pad = (n: number) => String(n).padStart(2, '0')
export const percent = (n: number) => `${new Intl.NumberFormat('ru', { maximumFractionDigits: 1 }).format(n)}%`
export const votesLabel = (n: number) => {
  const abs = Math.abs(n) % 100, unit = abs % 10
  return `${n} ${abs > 10 && abs < 20 ? 'голосов' : unit === 1 ? 'голос' : unit >= 2 && unit <= 4 ? 'голоса' : 'голосов'}`
}
export function Arrow({ diagonal = false }: { diagonal?: boolean }) {
  return <svg className={diagonal ? 'arrow diagonal' : 'arrow'} viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 12h15M13 5l7 7-7 7" stroke="currentColor" strokeWidth="1.5" /></svg>
}
export function Mark({ className = '' }: { className?: string }) {
  return <svg className={`mark ${className}`} viewBox="0 0 80 80" aria-hidden="true"><path fill="currentColor" d="M40 0 48 29 80 40 49 49 40 80 30 49 0 40 29 30Z" /></svg>
}
export function Portrait({ name, photo, className = '' }: { name: string; photo?: string; className?: string }) {
  return <span className={`portrait ${className}`} aria-hidden="true">
    {photo ? <img key={photo} src={photo} alt="" loading="lazy" onError={event => { event.currentTarget.style.display = 'none' }} /> : null}
    <span>{name.split(/\s+/).slice(0, 2).map(s => s[0]).join('')}</span>
  </span>
}
export function Header({ current }: { current?: 'home' | 'vote' | 'admin' }) {
  return <header className="site-header">
    <a href={href()} className="wordmark" aria-label="Комса Awards — главная"><span className="wordmark-name">комса<Mark /></span><span className="wordmark-year">Awards / 2026</span></a>
    <nav aria-label="Основная навигация">
      <a href={href()} className="nav-home" aria-current={current === 'home' ? 'page' : undefined}>Премия</a>
      <a href={href('vote')} aria-current={current === 'vote' ? 'page' : undefined}>Голосование</a>
    </nav>
    <span className="header-city">Комсомольск-<br />на-Амуре</span>
  </header>
}
export function Footer({ children }: { children?: ReactNode }) {
  return <footer className="site-footer"><span>Комса Awards · 2026</span>{children}<a href={href('admin')}>Организатору <span aria-hidden="true">↗</span></a></footer>
}
export function Message({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={error ? 'message error' : 'message'} role={error ? 'alert' : 'status'}>{children}</div>
}
export function Loading({ label = 'Подключаемся…' }: { label?: string }) {
  return <div className="loading" role="status"><span className="loading-line" />{label}</div>
}
export function Confirm({ title, children, confirmText = 'Подтвердить', busy, onConfirm, onCancel }: {
  title: string; children: ReactNode; confirmText?: string; busy: boolean; onConfirm: () => void; onCancel: () => void
}) {
  return <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget && !busy) onCancel() }}>
    <section className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
      <p className="eyebrow">Подтверждение</p><h2 id="confirm-title">{title}</h2><div className="muted">{children}</div>
      <div className="button-row"><button autoFocus className="button" disabled={busy} onClick={onCancel}>Отмена</button><button className="button primary" disabled={busy} onClick={onConfirm}>{busy ? 'Подождите…' : confirmText}</button></div>
    </section>
  </div>
}
