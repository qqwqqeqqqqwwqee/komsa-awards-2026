import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './styles/main.css'
import './styles/public.css'
import './styles/admin.css'

createRoot(document.getElementById('root')!).render(<App />)
