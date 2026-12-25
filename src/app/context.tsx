import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { errorMessage, watchPublic } from '../data/repository'
import type { Catalog, Settings } from '../domain/types'

interface EventState {
  catalog: Catalog | null
  settings: Settings | null
  error: string
}
const EventContext = createContext<EventState>({ catalog: null, settings: null, error: '' })
export const useEvent = () => useContext(EventContext)

export function EventProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<EventState>({ catalog: null, settings: null, error: '' })
  useEffect(() => {
    const timeout = window.setTimeout(() => setState(s => s.settings ? s : { ...s, error: 'Не удаётся подключиться к премии. Проверьте соединение и обновите страницу.' }), 12000)
    const unsubscribe = watchPublic(
      settings => setState(s => ({ ...s, settings, error: '' })),
      catalog => setState(s => ({ ...s, catalog, error: '' })),
      error => setState(s => ({ ...s, error: errorMessage(error) })),
    )
    return () => { clearTimeout(timeout); unsubscribe() }
  }, [])
  return <EventContext value={state}>{children}</EventContext>
}
