import { at, clamp, lerp, PLACES, type Camera, type Geo } from '../lib/geo'
import type { City } from '../lib/city'
import { fmtTime, type Network, type Plan } from '../lib/planner'
import { ICON_PATHS, modeIcon, SEVERITY_COLOR } from './icons'

const NEON = '#22d3ee'
const HOME = '#ff9f1c'
export const GHOST = '#b26bff'

/** Una ruta que no tomas: se dibuja en otro color y con su atraso respecto a la tuya. */
export type Ghost = { geo: Geo; plan: Plan; delay: number }

type Props = {
  net: Network
  geo: Geo
  plan: Plan
  city?: City
  cam: Camera
  /** Unidades del mapa por píxel de pantalla (para que líneas y textos no cambien de tamaño con el zoom). */
  u: number
  /** Minuto del día hasta el que el viaje ya se recorrió. */
  now: number
  traveler?: boolean
  chips?: boolean
  ghosts?: Ghost[]
  className?: string
}

function Glyph({ name, x, y, size, color }: { name: keyof typeof ICON_PATHS; x: number; y: number; size: number; color: string }) {
  const s = size / 24
  return (
    <g transform={`translate(${x - size / 2} ${y - size / 2}) scale(${s})`}>
      <path d={ICON_PATHS[name]} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  )
}

export default function RouteMap({ net, geo, plan: p, city, cam, u, now, traveler, chips, ghosts, className }: Props) {
  const { sim } = p
  const legs = sim.legs
  const me = at(geo.track, now)
  const cx = cam.vx + cam.vw / 2
  const stopName = (id: string) => net.stops.get(id)!.name
  const last = geo.visits.length - 1
  const FONT = 'Orbitron, ui-sans-serif, system-ui, sans-serif'

  return (
    <svg viewBox={`${cam.vx} ${cam.vy} ${cam.vw} ${cam.vh}`} className={className} aria-hidden>
      <defs>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation={5 * u} result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <rect x={cam.vx - 2000} y={cam.vy - 2000} width={cam.vw + 4000} height={cam.vh + 4000} fill="#020611" />
      {city && <image href={city.href} x={city.x} y={city.y} width={city.w} height={city.h} preserveAspectRatio="none" />}

      {/* La red completa, apagada */}
      {geo.networkLines.map((l) => (
        <polyline key={l.id} points={l.pts.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={l.color}
          strokeOpacity=".3" strokeWidth={4 * u} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {[...net.stops.keys()].map((id) => {
        const q = geo.pos(id)
        return <circle key={id} cx={q.x} cy={q.y} r={2.5 * u} fill="#9db4cc" fillOpacity=".55" />
      })}

      {/* El viaje planeado (futuro), punteado */}
      {geo.track.slice(1).map((b, i) => {
        const a = geo.track[i]
        if (b.kind === 'wait') return null
        return (
          <line key={`f${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={b.color} strokeOpacity=".5"
            strokeWidth={2.6 * u} strokeDasharray={`${6 * u} ${7 * u}`} strokeLinecap="round" />
        )
      })}

      {/* Rutas alternas (no las tomas): otro color y con su atraso */}
      {ghosts?.map((gh, gi) => {
        const tr = gh.geo.track
        const gme = at(tr, now)
        return (
          <g key={`g${gi}`}>
            {tr.slice(1).map((b, i) => {
              const a = tr[i]
              if (b.kind === 'wait') return null
              return (
                <line key={`gf${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={GHOST}
                  strokeOpacity={traveler ? 0.35 : 0.75} strokeWidth={2.6 * u}
                  strokeDasharray={`${5 * u} ${7 * u}`} strokeLinecap="round" />
              )
            })}
            {traveler && (
              <g filter="url(#glow)">
                {tr.slice(1).map((b, i) => {
                  const a = tr[i]
                  if (b.kind === 'wait' || a.t >= now) return null
                  const k = b.t === a.t ? 1 : clamp((now - a.t) / (b.t - a.t))
                  return (
                    <line key={`gd${i}`} x1={a.x} y1={a.y} x2={lerp(a.x, b.x, k)} y2={lerp(a.y, b.y, k)} stroke={GHOST}
                      strokeOpacity=".85" strokeWidth={(b.kind === 'walk' ? 3 : 4.5) * u}
                      strokeDasharray={b.kind === 'walk' ? `${1 * u} ${7 * u}` : undefined} strokeLinecap="round" />
                  )
                })}
              </g>
            )}
            {traveler && (
              <circle cx={gme.x} cy={gme.y} r={6 * u} fill="#020611" stroke={GHOST} strokeWidth={2.6 * u} />
            )}
          </g>
        )
      })}

      {/* El tramo ya recorrido: sólido y con brillo */}
      <g filter="url(#glow)">
        {geo.track.slice(1).map((b, i) => {
          const a = geo.track[i]
          if (b.kind === 'wait' || a.t >= now) return null
          const k = b.t === a.t ? 1 : clamp((now - a.t) / (b.t - a.t))
          return (
            <line key={`d${i}`} x1={a.x} y1={a.y} x2={lerp(a.x, b.x, k)} y2={lerp(a.y, b.y, k)} stroke={b.color}
              strokeWidth={(b.kind === 'walk' ? 3.5 : 6.5) * u}
              strokeDasharray={b.kind === 'walk' ? `${1 * u} ${7 * u}` : undefined} strokeLinecap="round" />
          )
        })}
      </g>

      {/* Paradas: ondas al llegar, nombres y pines de Trabajo y Casa */}
      {geo.visits.map((v, i) => {
        const q = geo.pos(v.id)
        const since = now - v.t
        const reached = since >= -0.4 || i === 0
        const k = clamp(since / 5)
        const name = stopName(v.id)
        const place = PLACES[name]
        const isEnd = i === last
        return (
          <g key={`${v.id}${i}`} opacity={reached ? 1 : 0.4}>
            {traveler && since >= 0 && since < 5 && (
              <circle cx={q.x} cy={q.y} r={(8 + 34 * k) * u} fill="none" stroke="#fff" strokeOpacity={0.7 * (1 - k)} strokeWidth={2 * u} />
            )}
            {place ? (
              <g>
                <circle cx={q.x} cy={q.y} r={15 * u} fill="#020611" stroke={place.icon === 'home' ? HOME : NEON}
                  strokeWidth={2.2 * u} filter="url(#glow)" />
                <Glyph name={place.icon} x={q.x} y={q.y} size={17 * u} color={place.icon === 'home' ? HOME : NEON} />
                <text x={q.x} y={q.y - 23 * u} fontSize={11 * u} fontFamily={FONT} fontWeight={700} letterSpacing={1.6 * u}
                  textAnchor="middle" fill={place.icon === 'home' ? HOME : NEON} opacity={reached || isEnd ? 1 : 0.6}>
                  {place.label.toUpperCase()}
                </text>
              </g>
            ) : (
              <>
                <circle cx={q.x} cy={q.y} r={5.5 * u} fill="#020611" stroke="#fff" strokeWidth={2 * u} />
                <text x={q.x + (q.x < cx ? -9 : 9) * u} y={q.y - 9 * u} fontSize={12 * u} textAnchor={q.x < cx ? 'end' : 'start'}
                  fill="#e6f6ff" fontWeight={600} fillOpacity={reached ? 0.95 : 0}
                  style={{ paintOrder: 'stroke', stroke: '#020611', strokeWidth: 3 * u }}>
                  {name}
                </text>
              </>
            )}
          </g>
        )
      })}

      {/* Conexiones futuras: el siguiente transporte, su hora, su ocupación y el riesgo */}
      {chips &&
        legs.map((l, i) => {
          if (l.kind !== 'ride') return null
          const prev = legs[i - 1]
          const showFrom = prev && prev.kind === 'walk' ? prev.start - 1 : sim.start
          if (now < showFrom || now > l.board + 1.5) return null
          const q = geo.pos(l.from)
          const to = geo.pos(l.to)
          const sc = p.scenarios.find((s) => s.legIndex === i)
          const line = net.lines.get(l.line)!
          const t1 = `${line.name} · sale ${fmtTime(l.board)}`
          const t2 = `va al ${l.pct}%${sc ? ` · si lo pierdes ${sc.delay > 0 ? `+${sc.delay} min` : 'sin costo'}` : ''}`
          const w = (Math.max(t1.length, t2.length) * 6.4 + 46) * u
          const h = 44 * u
          const left = q.x > cx
          const bx = left ? q.x - 20 * u - w : q.x + 20 * u
          const by = q.y - 62 * u
          const fade = clamp((now - showFrom) / 1.2) * clamp((l.board + 1.5 - now) / 1)
          return (
            <g key={`c${i}`} opacity={fade}>
              <line x1={q.x} y1={q.y} x2={to.x} y2={to.y} stroke={line.color} strokeWidth={3 * u}
                strokeDasharray={`${3 * u} ${9 * u}`} strokeLinecap="round" />
              <line x1={q.x} y1={q.y} x2={left ? bx + w : bx} y2={by + h} stroke="#fff" strokeOpacity=".35" strokeWidth={1.2 * u} />
              <rect x={bx} y={by} width={w} height={h} rx={9 * u} fill="#030a1c" fillOpacity=".94" stroke={line.color}
                strokeWidth={1.6 * u} filter="url(#glow)" />
              <Glyph name={modeIcon(line.mode)} x={bx + 18 * u} y={by + 16 * u} size={17 * u} color={line.color} />
              <text x={bx + 32 * u} y={by + 20 * u} fontSize={12 * u} fontWeight={700} fill="#fff">{t1}</text>
              <circle cx={bx + 14 * u} cy={by + 34 * u} r={3.5 * u} fill={sc ? SEVERITY_COLOR[sc.severity] : line.color} />
              <text x={bx + 24 * u} y={by + 37 * u} fontSize={11 * u} fill="#b8d4ea">{t2}</text>
            </g>
          )
        })}

      {/* Etiquetas de las rutas alternas (encima de todo para que no las tape la ruta) */}
      {ghosts?.map((gh, gi) => {
        const tr = gh.geo.track
        const end = gh.plan.sim.arrival
        const gme = at(tr, now)
        const finished = now >= end
        const mid = tr[Math.floor(tr.length / 2)]
        const label = gh.delay > 0 ? `+${gh.delay} min` : `${gh.delay} min · más lleno`
        const tag = traveler ? gme : mid
        const left = tag.x > cx
        return (
          <g key={`gl${gi}`}>
            {/* Etiqueta con el atraso */}
            <g transform={`translate(${tag.x + (left ? -14 : 14) * u} ${tag.y + 6 * u})`}>
              <text fontSize={11 * u} fontWeight={800} fontFamily={FONT} textAnchor={left ? 'end' : 'start'} fill={GHOST}
                style={{ paintOrder: 'stroke', stroke: '#020611', strokeWidth: 4 * u }}>
                {finished || !traveler ? `ALTERNA · ${fmtTime(end)}` : 'ALTERNA'}
              </text>
              <text y={13 * u} fontSize={11 * u} fontWeight={700} textAnchor={left ? 'end' : 'start'} fill="#e3ccff"
                style={{ paintOrder: 'stroke', stroke: '#020611', strokeWidth: 4 * u }}>
                {label}
              </text>
            </g>
          </g>
        )
      })}

      {traveler && (
        <>
          <circle cx={me.x} cy={me.y} r={(15 + 4 * Math.sin(now * 3)) * u} fill={NEON} fillOpacity=".22" />
          <circle cx={me.x} cy={me.y} r={7 * u} fill="#fff" stroke={NEON} strokeWidth={3 * u} filter="url(#glow)" />
        </>
      )}
    </svg>
  )
}
