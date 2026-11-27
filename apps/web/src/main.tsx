import { createRoot } from 'react-dom/client'
import { IconSprite } from '@tc/ui'
import '@tc/ui/styles.css'
import App from './App.tsx'
import TesterPanel from './tester/TesterPanel.tsx'

const tester = new URL(location.href).searchParams.get('tester') === '1'
createRoot(document.getElementById('root')!).render(<><IconSprite />{tester ? <TesterPanel /> : <App />}</>)
