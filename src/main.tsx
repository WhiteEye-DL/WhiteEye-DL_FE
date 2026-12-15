import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './styles/tokens.css'
import App from './App'
import { capturePresenterKey } from './app/identity'

capturePresenterKey() // 주소의 ?presenter= 값을 이 탭에 옮기고 주소창에서 지운다(공개 체험 서버의 발표자)

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
