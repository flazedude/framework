import { createRoot } from 'react-dom/client'
import App from './App'
import { initialProject } from './storage'
import './style.css'

const root = createRoot(document.getElementById('root')!)
initialProject().then(initial => root.render(<App initial={initial} />))
import './board.css'
