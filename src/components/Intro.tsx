import { useEffect, useMemo, useRef, useState } from 'react'
import { useCity } from '../lib/city'
import { useNetwork, useOccupancy, type Reading } from '../lib/data'
import { at, buildGeo, clamp, easeInOut, lerp, WALK_COLOR } from '../lib/geo'
import { fmtTime, plan, type Network } from '../lib/planner'
import { Icon, modeIcon, modeName, shortLine, type IconName } from './icons'
import RouteMap, { GHOST, type Ghost } from './RouteMap'

// Animación de entrada en bucle: desde la vista de toda la ciudad, la cámara sigue el viaje de
// Trabajo a Casa calculado por el planeador. Al llegar a cada parada donde esperas un transporte el
// movimiento se alenta de forma suave (sin detenerse) para que se lea qué sale, cuándo, cuánto esperas
// y qué pasa si lo pierdes.
// Las rutas alternas (las que no tomas) se dibujan en violeta desde donde se separan de la tuya.
// Se repite hasta que la persona pulsa "Planear mi viaje".

const ANIM_MS = 7200 // ms que dura el recorrido completo
const SLOW = 0.22 // velocidad mínima (1 = normal) al llegar a una conexión: se alenta, nunca se detiene
const HOLD = 2000 // ms que se queda el cuadro final antes de repetir
const EMPTY: Reading[] = []

const idsByName = (net: Network, name: string) =>
  [...net.stops.values()].filter((s) => s.name === name).map((s) => s.id)

export default function Intro({ onDone }: { onDone: () => void }) {
  const { net, baseline, error } = useNetwork()
  const occ = useOccupancy(baseline, EMPTY)
  const reduced = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, [])
  const [clock, setClock] = useState(reduced ? 1e9 : 0) // ms dentro del ciclo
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

  const plans = useMemo(
    () => (net ? plan(net, idsByName(net, 'Norte'), idsByName(net, 'Destino'), 7 * 60, 'fast', occ) : []),
    [net, occ],
  )
  const best = plans[0]
  const geo = useMemo(() => (net && best ? buildGeo(net, best) : undefined), [net, best])
  const ghosts = useMemo<Ghost[]>(
    () =>
      net && best
        ? plans.slice(1).map((a) => ({ geo: buildGeo(net, a), plan: a, delay: a.sim.arrival - best.sim.arrival }))
        : [],
    [net, best, plans],
  )
  const city = useCity(geo?.bounds)

  // Línea de tiempo con velocidad variable: el recorrido se alenta suavemente cerca de cada conexión
  // (campana gaussiana sobre la velocidad) y se acelera entre ellas. Nunca hay una pausa.
  const timeline = useMemo(() => {
    if (!best) return undefined
    const start = best.sim.start
    const tEnd = Math.max(best.sim.arrival, ...ghosts.map((g) => g.plan.sim.arrival))
    const slowAt = [
      ...new Set(best.sim.legs.flatMap((l) => (l.kind === 'ride' ? [l.board - l.wait + 1] : []))),
    ]
    const speed = (t: number) =>
      1 - (1 - SLOW) * Math.max(0, ...slowAt.map((c) => Math.exp(-(((t - c) / 2.1) ** 2))))
    // Costo acumulado (ms relativos) de recorrer la línea de tiempo a velocidad variable.
    const STEP = 0.05
    const n = Math.ceil((tEnd - start) / STEP)
    const cost = new Float64Array(n + 1)
    for (let i = 1; i <= n; i++) cost[i] = cost[i - 1] + STEP / speed(start + (i - 0.5) * STEP)
    const total = cost[n]
    const simAt = (ms: number) => {
      const target = clamp(ms / ANIM_MS) * total
      let lo = 0
      let hi = n
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (cost[mid] < target) lo = mid + 1
        else hi = mid
      }
      const i = Math.max(1, lo)
      const f = (target - cost[i - 1]) / (cost[i] - cost[i - 1] || 1)
      return start + (i - 1 + clamp(f)) * STEP
    }
    return { start, tEnd, anim: ANIM_MS, cycle: ANIM_MS + HOLD, simAt }
  }, [best, ghosts])

  const ready = !!geo && !!city && !!timeline
  useEffect(() => {
    if (!ready || reduced || !timeline) return
    const t0 = performance.now()
    const tick = (now: number) => {
      setClock((now - t0) % timeline.cycle)
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
  }, [ready, reduced, timeline])

  if (!net || !best || !geo || !city || !timeline) {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-void">
        <div className="text-center">
          <div className="mx-auto mb-4 h-1 w-40 overflow-hidden rounded bg-neon/15">
            <div className="h-full w-1/3 animate-pulse rounded bg-neon shadow-[0_0_12px_#22d3ee]" />
          </div>
          <p className="font-display text-xs tracking-[0.3em] text-neon">CARGANDO LA CIUDAD</p>
        </div>
      </div>
    )
  }

  const { sim } = best
  const now = timeline.simAt(clock)
  const p = clamp((now - timeline.start) / (timeline.tEnd - timeline.start))
  const mine = Math.min(now, sim.arrival) // tu reloj se detiene cuando llegas
  const done = now >= sim.arrival
  const me = at(geo.track, now)
  const fade = reduced ? 1 : Math.min(1, clock / 350, (timeline.cycle - clock) / 450)

  // Cámara: empieza cerca del viaje y se aleja hasta mostrar toda la ciudad, encuadrada entre el
  // encabezado y la barra inferior.
  const TOP = 235
  const BOTTOM = 215
  const pad = 150
  const b = geo.bounds
  const bw = b.x1 - b.x0 + pad * 2
  const bh = b.y1 - b.y0 + pad * 2
  const aspect = size.h / size.w
  const freeAspect = Math.max(0.3, (size.h - TOP - BOTTOM) / size.w)
  const fullW = Math.max(bw, bh / freeAspect)
  const fullH = fullW * aspect
  const e = easeInOut(p)
  const z = lerp(0.5, 1, e)
  const vw = fullW * z
  const vh = fullH * z
  const u = vw / size.w
  const follow = 1 - Math.pow(e, 1.4)
  const cx = lerp((b.x0 + b.x1) / 2, me.x, follow)
  const cy = lerp((b.y0 + b.y1) / 2, me.y, follow) + ((BOTTOM - TOP) / 2) * u
  const cam = { vx: cx - vw / 2, vy: cy - vh / 2, vw, vh }

  const legs = sim.legs
  const lineOf = (id: string) => net.lines.get(id)!
  const stopName = (id: string) => net.stops.get(id)!.name

  // Estado actual y aviso de cambio de ruta.
  let status = ''
  let statusIcon: IconName = 'clock'
  let transfer = ''
  legs.forEach((l, i) => {
    const from = l.kind === 'walk' ? l.start : l.board - l.wait
    const to = l.kind === 'walk' ? l.end : l.alight
    if (mine < from || mine > to) return
    const prev = legs[i - 1]
    if (l.kind === 'walk') {
      const next = legs[i + 1]
      const target = next?.kind === 'ride' ? `${modeName(lineOf(next.line).mode)} ${shortLine(lineOf(next.line).name)}` : stopName(l.to)
      status = `Caminando ${l.minutes} min a ${stopName(l.to)}`
      statusIcon = 'walk'
      transfer = `CAMBIO DE RUTA · ahora ${target}`
    } else {
      const line = lineOf(l.line)
      const what = `${modeName(line.mode)} · ${shortLine(line.name)}`
      if (mine < l.board) {
        status = `Esperando el ${what} en ${stopName(l.from)}`
        statusIcon = 'hourglass'
        if (prev?.kind === 'walk') transfer = `CAMBIO DE RUTA · el ${modeName(line.mode)} sale a las ${fmtTime(l.board)}`
      } else {
        status = `En el ${what} hacia ${stopName(l.to)}`
        statusIcon = modeIcon(line.mode)
      }
    }
  })
  if (done) {
    status = 'Llegaste a Casa'
    statusIcon = 'home'
    transfer = ''
  }

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-void text-ink select-none">
      <div className="absolute inset-0" style={{ opacity: fade }}>
        <RouteMap net={net} geo={geo} plan={best} city={city} cam={cam} u={u} now={now} traveler chips ghosts={ghosts}
          className="absolute inset-0 h-full w-full" />

        {/* Encabezado: ruta, reloj, estado y aviso de cambio de ruta */}
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-void via-void/85 to-transparent px-5 pb-12 pt-5">
          <h1 className="glow font-display text-[17px] font-black uppercase leading-tight tracking-[0.14em] text-neon sm:text-2xl">
            Planificador de Viaje
            <span className="block text-[11px] font-bold tracking-[0.3em] text-ink sm:text-sm">con Transporte Público</span>
          </h1>
          <p className="label mt-3 flex items-center gap-2 text-neon">
            <Icon name="work" size={14} /> Trabajo <Icon name="arrow" size={12} />
            <Icon name="home" size={14} style={{ color: '#ff9f1c' }} />
            <span style={{ color: '#ff9f1c' }}>Casa</span>
          </p>
          <div className="mt-0.5 flex items-end gap-3">
            <p className="glow font-display text-4xl font-black tabular-nums tracking-wider text-neon sm:text-5xl">{fmtTime(Math.floor(mine))}</p>
            <p className="pb-2 font-display text-sm tabular-nums text-mute">+{Math.floor(mine - sim.start)} min</p>
          </div>
          <p className="mt-1 flex min-h-5 items-center gap-2 text-sm text-ink">
            <Icon name={statusIcon} size={16} className="shrink-0 text-neon" /> {status}
          </p>
          <div className="mt-2 h-8">
            {transfer && (
              <span className="inline-flex items-center gap-2 rounded-full border border-warn bg-warn/15 px-3 py-1.5 font-display text-[11px] font-bold tracking-widest text-warn shadow-[0_0_18px_rgba(255,216,74,.5)]">
                <Icon name="swap" size={15} /> {transfer}
              </span>
            )}
          </div>
        </div>

        {/* Parte baja: línea de tiempo de tu viaje y leyenda */}
        <div className="pointer-events-none absolute inset-x-0 bottom-[88px] px-5">
          {done && (
            <p className="mb-3 text-center text-ink">
              Llegas a casa a las <b className="glow font-display text-2xl text-[#ff9f1c]">{fmtTime(sim.arrival)}</b>{' '}
              <span className="text-sm text-mute">(±3 min)</span>
            </p>
          )}
          <div className="relative mx-auto flex h-8 max-w-xl gap-0.5">
            {legs.map((l, i) => {
              const wait = l.kind === 'ride' ? l.wait : 0
              const dur = l.kind === 'ride' ? l.onboard : l.minutes
              const color = l.kind === 'ride' ? lineOf(l.line).color : WALK_COLOR
              return (
                <div key={i} className="flex" style={{ flexGrow: wait + dur, flexBasis: 0 }}>
                  {wait > 0 && (
                    <div className="grid place-items-center bg-warn/15 text-warn" style={{ flexGrow: wait, flexBasis: 0 }} title={`Esperas ${wait} min`}>
                      {wait >= 3 && <Icon name="hourglass" size={13} />}
                    </div>
                  )}
                  <div
                    className="flex items-center justify-center overflow-hidden rounded-sm text-void"
                    style={{ flexGrow: dur, flexBasis: 0, background: color, opacity: l.kind === 'walk' ? 0.6 : 1,
                      boxShadow: `0 0 10px ${color}88` }}
                  >
                    {dur >= 5 && <Icon name={l.kind === 'ride' ? modeIcon(lineOf(l.line).mode) : 'walk'} size={16} strokeWidth={2.2} />}
                  </div>
                </div>
              )
            })}
            <div className="absolute -top-1.5 -bottom-1.5 w-0.5 rounded bg-white shadow-[0_0_10px_#fff]"
              style={{ left: `${clamp((mine - sim.start) / (sim.arrival - sim.start)) * 100}%` }} />
          </div>
          <div className="mx-auto mt-3 flex max-w-xl flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[11px] uppercase tracking-widest text-mute">
            <span className="flex items-center gap-2"><span className="h-0.5 w-6 rounded bg-neon shadow-[0_0_8px_#22d3ee]" /> Tu ruta</span>
            <span className="flex items-center gap-2 text-warn"><Icon name="hourglass" size={12} /> Espera</span>
            {ghosts.map((g, i) => (
              <span key={i} className="flex items-center gap-2" style={{ color: GHOST }}>
                <span className="h-0.5 w-6 rounded" style={{ background: `repeating-linear-gradient(90deg, ${GHOST} 0 5px, transparent 5px 9px)` }} />
                Alterna · {g.delay > 0 ? `+${g.delay} min` : `${g.delay} min`}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-void via-void/90 to-transparent px-5 pb-6 pt-10">
        <button
          onClick={onDone}
          className="font-display rounded-full border border-neon bg-neon/15 px-8 py-3 text-sm font-bold tracking-widest text-neon shadow-[0_0_24px_rgba(34,211,238,.45)] transition hover:bg-neon/30"
        >
          PLANEAR MI VIAJE
        </button>
      </div>
    </div>
  )
}
