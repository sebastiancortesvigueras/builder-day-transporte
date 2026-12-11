import { useEffect, useMemo, useRef, useState } from 'react'
import { useNetwork, useOccupancy, type Reading } from '../lib/data'
import { fmtTime, plan, type Network, type Plan } from '../lib/planner'

// Animación de entrada (~5.4 s): desde la vista de toda la ciudad, la cámara sigue un viaje real
// calculado por el planeador. El reloj corre, la ruta se dibuja y en cada transbordo aparece el
// siguiente transporte con su hora, su ocupación y lo que pasa si lo pierdes.

const DURATION = 5400
const EMPTY: Reading[] = []
const WALK = '#94a3b8'
const SEV = { green: '#34d399', yellow: '#fbbf24', red: '#f87171' } as const

type Pt = { t: number; x: number; y: number; kind: 'wait' | 'ride' | 'walk'; color: string }
type Visit = { id: string; t: number }

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)

const idsByName = (net: Network, name: string) =>
  [...net.stops.values()].filter((s) => s.name === name).map((s) => s.id)

/** Geometría y línea de tiempo del viaje, en unidades de 10 m (100 = 1 km). */
function build(net: Network, p: Plan) {
  const stops = [...net.stops.values()].filter((s) => s.lat != null && s.lng != null)
  const lat0 = stops.reduce((a, s) => a + s.lat!, 0) / stops.length
  const cos = Math.cos((lat0 * Math.PI) / 180)
  const minLng = Math.min(...stops.map((s) => s.lng!))
  const maxLat = Math.max(...stops.map((s) => s.lat!))
  const pos = (id: string) => {
    const s = net.stops.get(id)!
    return { x: (s.lng! - minLng) * cos * 11100, y: (maxLat - s.lat!) * 11100 }
  }
  const all = stops.map((s) => pos(s.id))
  const bounds = {
    x0: Math.min(...all.map((a) => a.x)), x1: Math.max(...all.map((a) => a.x)),
    y0: Math.min(...all.map((a) => a.y)), y1: Math.max(...all.map((a) => a.y)),
  }

  const legs = p.sim.legs
  const track: Pt[] = [{ t: p.sim.start, ...pos(legs[0].from), kind: 'wait', color: '#fff' }]
  const visits: Visit[] = [{ id: legs[0].from, t: p.sim.start }]
  for (const leg of legs) {
    if (leg.kind === 'walk') {
      track.push({ t: leg.end, ...pos(leg.to), kind: 'walk', color: WALK })
      visits.push({ id: leg.to, t: leg.end })
      continue
    }
    const line = net.lines.get(leg.line)!
    const order = net.order.get(leg.line)!
    const cum = net.cum.get(leg.line)!
    track.push({ t: leg.board, ...pos(leg.from), kind: 'wait', color: line.color })
    for (let i = order.indexOf(leg.from) + 1; i <= order.indexOf(leg.to); i++) {
      track.push({ t: leg.depMin + cum.get(order[i])!, ...pos(order[i]), kind: 'ride', color: line.color })
    }
    visits.push({ id: leg.to, t: leg.alight })
  }
  const networkLines = [...net.lines.values()].map((l) => ({
    id: l.id, color: l.color, pts: net.order.get(l.id)!.map(pos),
  }))
  return { pos, track, visits, bounds, networkLines }
}

function at(track: Pt[], t: number) {
  if (t <= track[0].t) return { x: track[0].x, y: track[0].y }
  for (let i = 1; i < track.length; i++) {
    if (t <= track[i].t) {
      const a = track[i - 1]
      const b = track[i]
      const k = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t)
      return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) }
    }
  }
  const l = track[track.length - 1]
  return { x: l.x, y: l.y }
}

export default function Intro({ onDone }: { onDone: () => void }) {
  const { net, baseline, error } = useNetwork()
  const occ = useOccupancy(baseline, EMPTY)
  const reduced = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, [])
  const [p, setP] = useState(reduced ? 1 : 0)
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  const raf = useRef(0)

  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])

  useEffect(() => {
    if (error) onDone()
  }, [error, onDone])

  const best = useMemo(
    () => (net ? plan(net, idsByName(net, 'Norte'), idsByName(net, 'Destino'), 7 * 60, 'fast', occ)[0] : undefined),
    [net, occ],
  )
  const geo = useMemo(() => (net && best ? build(net, best) : undefined), [net, best])

  const ready = !!geo
  useEffect(() => {
    if (!ready || reduced) return
    const t0 = performance.now()
    const tick = (now: number) => {
      const k = clamp((now - t0) / DURATION)
      setP(k)
      if (k < 1) raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
  }, [ready, reduced])

  if (!net || !best || !geo) {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950 text-sm text-slate-400">
        Cargando la ciudad…
      </div>
    )
  }

  const { sim } = best
  const total = sim.arrival - sim.start
  const now = sim.start + p * total
  const done = p >= 1
  const me = at(geo.track, now)

  // Cámara: empieza cerca del viaje y se aleja hasta mostrar toda la ciudad.
  const pad = 140
  const bw = geo.bounds.x1 - geo.bounds.x0 + pad * 2
  const bh = geo.bounds.y1 - geo.bounds.y0 + pad * 2
  const aspect = size.h / size.w
  // El encabezado y la barra inferior tapan parte de la pantalla: la ciudad se encuadra en el espacio libre.
  const TOP = 120
  const BOTTOM = 170
  const freeAspect = Math.max(0.3, (size.h - TOP - BOTTOM) / size.w)
  const fullW = Math.max(bw, bh / freeAspect)
  const fullH = fullW * aspect
  const cx0 = (geo.bounds.x0 + geo.bounds.x1) / 2
  const cy0 = (geo.bounds.y0 + geo.bounds.y1) / 2
  const e = easeInOut(p)
  const z = lerp(0.5, 1, e)
  const viewW = fullW * z
  const viewH = fullH * z
  const u = viewW / size.w // unidades del mapa por píxel de pantalla
  const follow = 1 - Math.pow(e, 1.4)
  const cx = lerp(cx0, me.x, follow)
  const cy = lerp(cy0, me.y, follow) + ((BOTTOM - TOP) / 2) * u
  const vx = cx - viewW / 2
  const vy = cy - viewH / 2

  const legs = sim.legs
  const lineName = (id: string) => net.lines.get(id)!.name
  const stopName = (id: string) => net.stops.get(id)!.name

  // Estado actual para el texto del encabezado.
  let status = ''
  for (let i = 0; i < legs.length; i++) {
    const l = legs[i]
    const from = l.kind === 'walk' ? l.start : l.board - l.wait
    const to = l.kind === 'walk' ? l.end : l.alight
    if (now < from || now > to) continue
    if (l.kind === 'walk') status = `Caminando ${l.minutes} min a ${stopName(l.to)}`
    else if (now < l.board) status = `Esperando ${lineName(l.line)} en ${stopName(l.from)}`
    else status = `En ${lineName(l.line)} hacia ${stopName(l.to)}`
  }
  if (done) status = 'Llegaste a Destino'

  const doneNow = () => onDone()

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-950 text-white select-none">
      <svg viewBox={`${vx} ${vy} ${viewW} ${viewH}`} className="absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <radialGradient id="bg" cx="50%" cy="50%" r="70%">
            <stop offset="0" stopColor="#14213d" />
            <stop offset="1" stopColor="#020617" />
          </radialGradient>
          <pattern id="grid" width="100" height="100" patternUnits="userSpaceOnUse">
            <path d="M100 0H0V100" fill="none" stroke="#fff" strokeOpacity=".05" strokeWidth={1.2 * u} />
          </pattern>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={5 * u} result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
        <rect x={vx - 1000} y={vy - 1000} width={viewW + 2000} height={viewH + 2000} fill="url(#bg)" />
        <rect x={vx - 1000} y={vy - 1000} width={viewW + 2000} height={viewH + 2000} fill="url(#grid)" />

        {/* La red completa, apagada */}
        {geo.networkLines.map((l) => (
          <polyline
            key={l.id}
            points={l.pts.map((q) => `${q.x},${q.y}`).join(' ')}
            fill="none" stroke={l.color} strokeOpacity=".22" strokeWidth={4 * u}
            strokeLinecap="round" strokeLinejoin="round"
          />
        ))}
        {[...net.stops.keys()].map((id) => {
          const q = geo.pos(id)
          return <circle key={id} cx={q.x} cy={q.y} r={2.5 * u} fill="#94a3b8" fillOpacity=".5" />
        })}

        {/* El viaje planeado (futuro) en línea punteada */}
        {geo.track.slice(1).map((b, i) => {
          const a = geo.track[i]
          if (b.kind === 'wait') return null
          return (
            <line key={`f${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
              stroke={b.color} strokeOpacity=".4" strokeWidth={2.5 * u} strokeDasharray={`${6 * u} ${7 * u}`} strokeLinecap="round" />
          )
        })}

        {/* El tramo ya recorrido, en sólido y con brillo */}
        <g filter="url(#glow)">
          {geo.track.slice(1).map((b, i) => {
            const a = geo.track[i]
            if (b.kind === 'wait' || a.t >= now) return null
            const k = b.t === a.t ? 1 : clamp((now - a.t) / (b.t - a.t))
            return (
              <line key={`d${i}`} x1={a.x} y1={a.y} x2={lerp(a.x, b.x, k)} y2={lerp(a.y, b.y, k)}
                stroke={b.color} strokeWidth={(b.kind === 'walk' ? 3.5 : 6) * u}
                strokeDasharray={b.kind === 'walk' ? `${1 * u} ${7 * u}` : undefined} strokeLinecap="round" />
            )
          })}
        </g>

        {/* Paradas del viaje: ondas al llegar y nombre */}
        {geo.visits.map((v, i) => {
          const q = geo.pos(v.id)
          const since = now - v.t
          const reached = since >= -0.4
          const k = clamp(since / 5)
          const isEnd = i === geo.visits.length - 1
          const left = q.x > cx
          return (
            <g key={`${v.id}${i}`} opacity={reached || i === 0 ? 1 : 0.35}>
              {since >= 0 && since < 5 && (
                <circle cx={q.x} cy={q.y} r={(8 + 34 * k) * u} fill="none" stroke="#fff"
                  strokeOpacity={0.7 * (1 - k)} strokeWidth={2 * u} />
              )}
              <circle cx={q.x} cy={q.y} r={(isEnd ? 7 : 5) * u} fill="#0f172a" stroke="#fff" strokeWidth={2 * u} />
              <text x={q.x + (left ? -12 : 12) * u} y={q.y + 4 * u} fontSize={12 * u}
                textAnchor={left ? 'end' : 'start'} fill="#fff" fontWeight={isEnd || i === 0 ? 700 : 500}
                fillOpacity={reached || i === 0 ? 0.95 : 0}>
                {stopName(v.id)}
              </text>
            </g>
          )
        })}

        {/* Conexiones futuras: el siguiente transporte, su hora, su ocupación y el riesgo */}
        {legs.map((l, i) => {
          if (l.kind !== 'ride') return null
          const prev = legs[i - 1]
          const showFrom = prev && prev.kind === 'walk' ? prev.start - 1 : sim.start
          if (now < showFrom || now > l.board + 1.5) return null
          const q = geo.pos(l.from)
          const sc = best.scenarios.find((s) => s.legIndex === i)
          const line = net.lines.get(l.line)!
          const t1 = `${line.name} · sale ${fmtTime(l.board)}`
          const t2 = `va al ${l.pct}%${sc ? ` · si lo pierdes ${sc.delay > 0 ? `+${sc.delay} min` : 'sin costo'}` : ''}`
          const w = (Math.max(t1.length, t2.length) * 6.4 + 34) * u
          const h = 42 * u
          const left = q.x > cx
          const bx = left ? q.x - 18 * u - w : q.x + 18 * u
          const by = q.y - 56 * u
          const fade = clamp((now - showFrom) / 1.2) * clamp((l.board + 1.5 - now) / 1)
          const to = geo.pos(l.to)
          return (
            <g key={`c${i}`} opacity={fade}>
              <line x1={q.x} y1={q.y} x2={to.x} y2={to.y} stroke={line.color} strokeWidth={3 * u}
                strokeDasharray={`${3 * u} ${9 * u}`} strokeLinecap="round" strokeOpacity=".9" />
              <line x1={q.x} y1={q.y} x2={left ? bx + w : bx} y2={by + h} stroke="#fff" strokeOpacity=".35" strokeWidth={1.2 * u} />
              <rect x={bx} y={by} width={w} height={h} rx={8 * u} fill="#0b1220" fillOpacity=".92" stroke={line.color} strokeWidth={1.5 * u} />
              <circle cx={bx + 12 * u} cy={by + 14 * u} r={4 * u} fill={sc ? SEV[sc.severity] : line.color} />
              <text x={bx + 22 * u} y={by + 18 * u} fontSize={12 * u} fontWeight={600} fill="#fff">{t1}</text>
              <text x={bx + 12 * u} y={by + 34 * u} fontSize={11 * u} fill="#cbd5e1">{t2}</text>
            </g>
          )
        })}

        {/* Tú */}
        <circle cx={me.x} cy={me.y} r={(14 + 4 * Math.sin(now * 3)) * u} fill="#fff" fillOpacity=".15" />
        <circle cx={me.x} cy={me.y} r={7 * u} fill="#fff" stroke="#0f172a" strokeWidth={2.5 * u} />
      </svg>

      {/* Encabezado: reloj y estado */}
      <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-slate-950/90 to-transparent px-5 pb-10 pt-5">
        <p className="text-xs uppercase tracking-widest text-slate-400">Norte → Destino · CDMX</p>
        <div className="mt-1 flex items-end gap-3">
          <p className="text-5xl font-semibold tabular-nums tracking-tight">{fmtTime(Math.floor(now))}</p>
          <p className="pb-1.5 text-lg tabular-nums text-slate-400">+{Math.floor(now - sim.start)} min</p>
        </div>
        <p className="mt-1 h-5 text-sm text-slate-200">{status}</p>
      </div>

      {/* Parte baja: línea de tiempo del viaje y acción */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950 via-slate-950/90 to-transparent px-5 pb-6 pt-14">
        {done && (
          <p className="mb-3 text-center text-lg">
            Llegas a las <b className="text-2xl">{fmtTime(sim.arrival)}</b>{' '}
            <span className="text-sm text-slate-400">(±3 min)</span>
          </p>
        )}
        <div className="relative mx-auto flex h-7 max-w-xl gap-0.5">
          {legs.map((l, i) => {
            const wait = l.kind === 'ride' ? l.wait : 0
            const dur = l.kind === 'ride' ? l.onboard : l.minutes
            const color = l.kind === 'ride' ? net.lines.get(l.line)!.color : WALK
            return (
              <div key={i} className="flex" style={{ flexGrow: wait + dur, flexBasis: 0 }}>
                {wait > 0 && <div className="bg-white/10" style={{ flexGrow: wait, flexBasis: 0 }} />}
                <div
                  className="flex items-center justify-center overflow-hidden text-[10px] font-semibold"
                  style={{ flexGrow: dur, flexBasis: 0, background: color, opacity: l.kind === 'walk' ? 0.55 : 1 }}
                >
                  {dur >= 6 && (l.kind === 'ride' ? l.line : '🚶')}
                </div>
              </div>
            )
          })}
          <div className="absolute -top-1 -bottom-1 w-0.5 rounded bg-white shadow" style={{ left: `${p * 100}%` }} />
        </div>
        <div className="mx-auto mt-4 flex max-w-xl justify-center">
          <button
            onClick={doneNow}
            className={
              done
                ? 'rounded-full bg-white px-6 py-3 text-base font-semibold text-slate-900 shadow-lg transition hover:bg-slate-200'
                : 'rounded-full border border-white/25 px-4 py-1.5 text-sm text-slate-300 hover:bg-white/10'
            }
          >
            {done ? 'Planear mi viaje →' : 'Saltar'}
          </button>
        </div>
      </div>
    </div>
  )
}
