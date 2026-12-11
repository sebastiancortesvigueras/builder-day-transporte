import { HashRouter, Link, Route, Routes } from 'react-router-dom'
import Planner from './pages/Planner'
import Report from './pages/Report'

export default function App() {
  return (
    <HashRouter>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <Link to="/" className="font-semibold tracking-tight">
            Transporte inteligente <span className="text-slate-400">· CDMX</span>
          </Link>
          <Link to="/reportar" className="text-sm font-medium text-blue-700 hover:underline">
            Reportar ocupación
          </Link>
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
