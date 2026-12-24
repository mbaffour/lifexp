import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { keepInstallOffer } from './utils/install.ts'
import { registerServiceWorker } from './utils/registerServiceWorker.ts'

keepInstallOffer()
// A page fetched after a new version went out may be gone. Loading again gets the new one.
window.addEventListener('vite:preloadError', () => {
  if (sessionStorage.getItem('reloaded')) return
  sessionStorage.setItem('reloaded', '1')
  window.location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

registerServiceWorker()
