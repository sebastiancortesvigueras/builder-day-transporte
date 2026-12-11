import { at, clamp, lerp, PLACES, type Camera, type Geo } from '../lib/geo'
import type { City } from '../lib/city'
import { fmtTime, type Network, type Plan } from '../lib/planner'
import { ICON_PATHS, modeIcon, modeName, SEVERITY_COLOR, shortLine } from './icons'

/** Índice desde el que la ruta alterna deja de coincidir con la tuya (el tramo compartido no es "alterno"). */
function divergence(a: Geo['track'], b: Geo['track']) {
  let i = 0
  while (i < a.length && i < b.length && a[i].t === b[i].t && Math.abs(a[i].x - b[i].x) < 1e-6 && Math.abs(a[i].y - b[i].y) < 1e-6) i++
  return i
}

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
  // Paradas donde cambias de transporte (extremos de una caminata): se destacan.
  const transfers = new Map<string, number>()
  legs.forEach((l) => {
    if (l.kind !== 'walk') return
    for (const id of [l.from, l.to]) {
      const q = geo.pos(id)
      transfers.set(`${Math.round(q.x)},${Math.round(q.y)}`, l.start)
    }
  })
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
        const tr = gh.geo.track.slice(Math.max(0, divergence(geo.track, gh.geo.track) - 1))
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
            {traveler && now > tr[0].t && (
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
        const isTransfer = transfers.has(`${Math.round(q.x)},${Math.round(q.y)}`)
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
                {isTransfer && (
                  <>
                    <circle cx={q.x} cy={q.y} r={(12 + 2.5 * Math.sin(now * 2.4)) * u} fill="none" stroke="#ffd84a"
                      strokeWidth={2.2 * u} strokeOpacity={reached ? 0.95 : 0.4} filter="url(#glow)" />
                    <text x={q.x} y={q.y + 26 * u} fontSize={9 * u} fontFamily={FONT} fontWeight={800} letterSpacing={1.4 * u}
                      textAnchor="middle" fill="#ffd84a" fillOpacity={reached ? 1 : 0.5}
                      style={{ paintOrder: 'stroke', stroke: '#020611', strokeWidth: 3.5 * u }}>
                      CAMBIO
                    </text>
                  </>
                )}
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

      {/* Conexiones: tipo de transporte, hora, espera, qué pasa si lo pierdes y efecto en cadena */}
      {chips &&
        legs.map((l, i) => {
          if (l.kind !== 'ride') return null
          const arriveAtStop = l.board - l.wait
          const showFrom = arriveAtStop - 0.6
          const showUntil = l.board + 3.5
          if (now < showFrom || now > showUntil) return null
          const q = geo.pos(l.from)
          const to = geo.pos(l.to)
          const sc = p.scenarios.find((s) => s.legIndex === i)
          const line = net.lines.get(l.line)!
          const sev = sc ? SEVERITY_COLOR[sc.severity] : line.color
          const rows: { text: string; color: string; bold?: boolean }[] = [
            { text: `${modeName(line.mode).toUpperCase()} · ${shortLine(line.name)}`, color: '#fff', bold: true },
            { text: l.wait > 0 ? `Sale ${fmtTime(l.board)} · esperas ${l.wait} min` : `Sale ${fmtTime(l.board)} · ya llegó`, color: '#e6f6ff' },
          ]
          if (sc) {
            rows.push({
              text: `Si lo pierdes: sale ${fmtTime(sc.nextBoard)} · ${sc.delay > 0 ? `llegas +${sc.delay} min` : 'llegas igual'}`,
              color: sev,
            })
            if (sc.chain.length > 0) {
              rows.push({
                text: '↳ ' + sc.chain.map((c) => `${shortLine(net.lines.get(c.line)!.name)} ${fmtTime(c.board)}→${fmtTime(c.newBoard)}`).join(' · '),
                color: '#ffd84a',
              })
            }
          }
          const chars = Math.max(...rows.map((r) => r.text.length))
          const w = (chars * 6.3 + 52) * u
          const rowH = 17 * u
          const h = rows.length * rowH + 14 * u
          const left = q.x > cx
          const bx = left ? q.x - 22 * u - w : q.x + 22 * u
          const by = q.y - h - 34 * u
          const fade = clamp((now - showFrom) / 0.8) * clamp((showUntil - now) / 1.5)
          return (
            <g key={`c${i}`} opacity={fade}>
              <line x1={q.x} y1={q.y} x2={to.x} y2={to.y} stroke={line.color} strokeWidth={3 * u}
                strokeDasharray={`${3 * u} ${9 * u}`} strokeLinecap="round" />
              <line x1={q.x} y1={q.y} x2={left ? bx + w : bx} y2={by + h} stroke="#fff" strokeOpacity=".35" strokeWidth={1.2 * u} />
              <rect x={bx} y={by} width={w} height={h} rx={10 * u} fill="#030a1c" fillOpacity=".95" stroke={line.color}
                strokeWidth={1.8 * u} filter="url(#glow)" />
              <Glyph name={modeIcon(line.mode)} x={bx + 20 * u} y={by + 7 * u + rowH / 2} size={20 * u} color={line.color} />
              {rows.map((r, k) => (
                <text key={k} x={bx + 38 * u} y={by + 7 * u + rowH * k + 13 * u} fontSize={(k === 0 ? 12 : 11) * u}
                  fontWeight={r.bold ? 800 : 500} fill={r.color}>
                  {r.text}
                </text>
              ))}
            </g>
          )
        })}

      {/* Etiquetas de las rutas alternas (encima de todo para que no las tape la ruta) */}
      {ghosts?.map((gh, gi) => {
        const tr = gh.geo.track.slice(Math.max(0, divergence(geo.track, gh.geo.track) - 1))
        const end = gh.plan.sim.arrival
        const gme = at(tr, now)
        const finished = now >= end
        const mid = tr[Math.floor(tr.length / 2)]
        const label = gh.delay > 0 ? `+${gh.delay} min` : `${gh.delay} min · más lleno`
        const tag = traveler ? gme : mid
        const left = tag.x > cx
        if (traveler && now <= tr[0].t) return null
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

      {traveler && (() => {
        const cur = legs.find((l) => l.kind === 'ride' && now >= l.board && now <= l.alight)
        if (!cur || cur.kind !== 'ride') return null
        const line = net.lines.get(cur.line)!
        const text = `${modeName(line.mode).toUpperCase()} · ${shortLine(line.name)}`
        const w = (text.length * 7.2 + 40) * u
        const left = me.x > cx
        const bx = left ? me.x - 20 * u - w : me.x + 20 * u
        return (
          <g>
            <rect x={bx} y={me.y - 12 * u} width={w} height={24 * u} rx={12 * u} fill="#030a1c" fillOpacity=".95"
              stroke={line.color} strokeWidth={1.8 * u} filter="url(#glow)" />
            <Glyph name={modeIcon(line.mode)} x={bx + 16 * u} y={me.y} size={16 * u} color={line.color} />
            <text x={bx + 30 * u} y={me.y + 4.5 * u} fontSize={11.5 * u} fontWeight={800} fill={line.color}>{text}</text>
          </g>
        )
      })()}

      {traveler && (
        <>
          <circle cx={me.x} cy={me.y} r={(15 + 4 * Math.sin(now * 3)) * u} fill={NEON} fillOpacity=".22" />
          <circle cx={me.x} cy={me.y} r={7 * u} fill="#fff" stroke={NEON} strokeWidth={3 * u} filter="url(#glow)" />
        </>
      )}
    </svg>
  )
}
