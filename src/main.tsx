import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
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
