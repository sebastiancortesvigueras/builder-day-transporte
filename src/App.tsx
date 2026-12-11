import { useState } from 'react'
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom'
import { Icon } from './components/icons'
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

const tab = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold tracking-wide transition ${
    isActive
      ? 'border-neon bg-neon/15 text-neon shadow-[0_0_14px_rgba(34,211,238,.35)]'
      : 'border-transparent text-mute hover:text-ink'
  }`

export default function App() {
  const [intro, setIntro] = useState(shouldShowIntro)
  const closeIntro = () => {
    try { sessionStorage.setItem('intro-seen', '1') } catch { /* no pasa nada */ }
    setIntro(false)
  }
  return (
    <HashRouter>
      {intro && <Intro onDone={closeIntro} />}
      <header className="sticky top-0 z-20 border-b border-neon/20 bg-void/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg border border-neon/60 text-neon shadow-[0_0_14px_rgba(34,211,238,.5)]">
              <Icon name="metro" size={18} />
            </span>
            <div className="leading-tight">
              <p className="glow font-display text-sm font-black tracking-[0.15em] text-neon">TRANSPORTE INTELIGENTE</p>
              <p className="text-[10px] uppercase tracking-[0.3em] text-mute">Ciudad de México</p>
            </div>
          </div>
          <nav className="flex items-center gap-1">
            <NavLink to="/" end className={tab}><Icon name="pin" size={14} /> Planear</NavLink>
            <NavLink to="/reportar" className={tab}><Icon name="users" size={14} /> Reportar</NavLink>
            <button onClick={() => setIntro(true)} aria-label="Ver intro"
              className="grid h-8 w-8 place-items-center rounded-full text-mute transition hover:text-neon">
              <Icon name="play" size={14} />
            </button>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-5">
        <Routes>
          <Route path="/" element={<Planner />} />
          <Route path="/reportar" element={<Report />} />
        </Routes>
        <p className="mt-8 flex items-start gap-2.5 rounded-xl border border-warn/30 bg-warn/5 px-3.5 py-2.5 text-xs text-warn">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
          Datos simulados: la red, los horarios y la ocupación base son de ejemplo. Los reportes de ocupación sí son de personas, en vivo.
        </p>
      </main>
    </HashRouter>
  )
}
