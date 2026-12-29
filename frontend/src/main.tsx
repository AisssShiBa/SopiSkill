import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './handoff/fonts.css'
import './handoff/katex-selfhosted.css'
import './handoff/globals.css'
import './index.css'
import App from './App'
import { AuthProvider } from './features/auth/AuthProvider'
import { submitQuestionAttempt } from './features/learning/api'
import { attachOfflineQuizAutoSync } from './shared/offline/quizOfflineQueue'
import { registerPwaServiceWorker } from './shared/offline/registerServiceWorker'

void registerPwaServiceWorker()
attachOfflineQuizAutoSync(submitQuestionAttempt)

createRoot(document.getElementById('root')!).render(
  <StrictMode><AuthProvider><App /></AuthProvider></StrictMode>,
)
