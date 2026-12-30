import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Headings only, Vietnamese included; each look loads just its own.
import '@fontsource/alegreya/latin-700.css'
import '@fontsource/alegreya/vietnamese-700.css'
import '@fontsource/lexend/latin-700.css'
import '@fontsource/lexend/vietnamese-700.css'
import '@fontsource/patrick-hand/latin-400.css'
import '@fontsource/patrick-hand/vietnamese-400.css'
import App from './App'
import './index.css'
import { startCloud } from './lib/cloud'
import { startProgressAutoFlush } from './services/drive/progressSync'

startCloud()
startProgressAutoFlush()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
