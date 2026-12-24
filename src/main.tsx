import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { reloadForNewPages } from './utils/freshPages.ts'
import { keepInstallOffer } from './utils/install.ts'
import { registerServiceWorker } from './utils/registerServiceWorker.ts'

keepInstallOffer()
reloadForNewPages()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

registerServiceWorker()
