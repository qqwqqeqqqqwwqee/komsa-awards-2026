import { Component, Suspense, lazy, type ReactNode } from 'react'
import { EventProvider } from './context'
import { Garland, HolidayControls, Snow, useHolidayPreference } from './Holiday'
import { Footer, Header, Loading, href } from './ui'
import { HomePage } from '../features/home/HomePage'

const VotePage = lazy(() => import('../features/vote/VotePage'))
const AdminPage = lazy(() => import('../features/admin/AdminPage'))

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (this.state.failed) return <main className="page-shell state-page"><p className="eyebrow">Комса Awards / 2026</p><h1>Что-то пошло не так</h1><p className="muted">Обновите страницу. Сохранённые голоса останутся на месте.</p><button className="button primary" onClick={() => location.reload()}>Обновить</button></main>
    return this.props.children
  }
}

export function App() {
  const [lights, setLights] = useHolidayPreference('lights', true)
  const [snow, setSnow] = useHolidayPreference('snow', false)
  const path = location.pathname.replace(import.meta.env.BASE_URL, '').replace(/^\/+|\/+$/g, '').replace(/\/index\.html$/, '')
  const route = path === 'index.html' ? '' : path
  const current = route === 'vote' || route === 'admin' ? route : undefined
  const festive = current !== 'admin'
  return <ErrorBoundary><EventProvider>
    <div className={`app ${current || 'home'}-app`}>
      <Header current={route === '' ? 'home' : current} />
      {festive && <Garland lit={lights} />}
      <Suspense fallback={<main className="page-shell"><Loading /></main>}>
      {route === '' ? <HomePage /> : route === 'vote' ? <VotePage /> : route === 'admin' ? <AdminPage /> : <main className="page-shell state-page"><p className="eyebrow">404</p><h1>Страница не найдена</h1><a className="button primary" href={href()}>На главную</a></main>}
      </Suspense>
      <Footer>{festive && <HolidayControls lights={lights} snow={snow} toggleLights={() => setLights(value => !value)} toggleSnow={() => setSnow(value => !value)} />}</Footer>
      {festive && snow && <Snow />}
    </div>
  </EventProvider></ErrorBoundary>
}
