import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

const root = createRoot(document.getElementById('root')!)
if (window.location.pathname === '/food/swiggy/callback') {
  const params = new URLSearchParams(window.location.search)
  history.replaceState(null, '', '/food/swiggy/callback')
  root.render(<p role="status" className="p-6">Checking Swiggy approval…</p>)
  void import('./lib/swiggy').then(({ finishSwiggy }) => finishSwiggy(params)).then(popup => {
    if (popup) window.close()
    window.location.replace('/food#checkout-sync')
  }).catch(() => {
    root.render(<main className="mx-auto max-w-md p-8 text-slate-900">
      <h1 className="text-xl font-bold">Swiggy connection incomplete</h1>
      <p className="my-4">Approval was cancelled or expired. Start again from Compario.</p>
      <a className="font-semibold text-emerald-700" href="/food#checkout-sync">Return to Food</a>
    </main>)
  })
} else root.render(
  <StrictMode>
    <App />
  </StrictMode>,
)
