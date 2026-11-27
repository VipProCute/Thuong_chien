import { createRoot } from 'react-dom/client'
import { IconSprite } from '@tc/ui'
import '@tc/ui/styles.css'
import App from './App.js'

createRoot(document.getElementById('root')!).render(<><IconSprite /><App /></>)
