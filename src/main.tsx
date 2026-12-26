import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import './hub.css'
import App from './App.tsx'
import { loadCardAliases } from './lib/cardAliases'

void loadCardAliases() // カード名の読み・ニックネーム（検索用）を、裏で読み込む

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)