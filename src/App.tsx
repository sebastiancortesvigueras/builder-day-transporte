import { useState } from 'react'
import { HashRouter, Link, Route, Routes } from 'react-router-dom'
import Intro from './components/Intro'
import Planner from './pages/Planner'
import Report from './pages/Report'

// La intro solo sale una vez por sesión y no en los enlaces directos (por ejemplo, el QR de reportes).
function shouldShowIntro() {
  try {
    if (sessionStorage.getItem('intro-seen')) return false
  } catch { /* sin almacenamiento: se muestra */ }
  return ['', '#', '#/'].includes(location.hash)
}

export default function App() {
  const [intro, setIntro] = useState(shouldShowIntro)
  const closeIntro = () => {
    try { sessionStorage.setItem('intro-seen', '1') } catch { /* no pasa nada */ }
    setIntro(false)
  }
  return (
    <HashRouter>
      {intro && <Intro onDone={closeIntro} />}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <Link to="/" className="font-semibold tracking-tight">
            Transporte inteligente <span className="text-slate-400">· CDMX</span>
          </Link>
          <span className="flex items-center gap-4">
            <button onClick={() => setIntro(true)} className="text-sm text-slate-500 hover:underline">
              Ver intro
            </button>
            <Link to="/reportar" className="text-sm font-medium text-blue-700 hover:underline">
              Reportar ocupación
            </Link>
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-5">
        <Routes>
          <Route path="/" element={<Planner />} />
          <Route path="/reportar" element={<Report />} />
        </Routes>
        <p className="mt-8 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Datos simulados: la red, los horarios y la ocupación base son de ejemplo. Los reportes de ocupación sí
          son de personas, en vivo.
        </p>
      </main>
    </HashRouter>
  )
}
