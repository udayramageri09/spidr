import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
// Variable font, self-hosted (brief §3: Overpass, open licence) -- one
// weight-range file covers the 400/600/800 weights used throughout instead
// of separate static files per weight.
import '@fontsource-variable/overpass'
import './index.css'
import { initTheme } from './lib/theme'
import App from './App.tsx'

initTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
