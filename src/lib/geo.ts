import type { Network, Plan } from './planner'

// Geometría compartida por la intro y el mapa del planeador. Unidades: 100 = 1 km.

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
export const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)

export const WALK_COLOR = '#9db4cc'

/** Nombres con los que la persona piensa su viaje. */
export const PLACES: Record<string, { label: string; icon: 'work' | 'home' }> = {
  Norte: { label: 'Trabajo', icon: 'work' },
  Destino: { label: 'Casa', icon: 'home' },
}
export const placeLabel = (stopName: string) => PLACES[stopName]?.label ?? stopName
export const placeOption = (stopName: string) =>
  PLACES[stopName] ? `${PLACES[stopName].label} (${stopName})` : stopName

export type Bounds = { x0: number; x1: number; y0: number; y1: number }
export type Pt = { t: number; x: number; y: number; kind: 'wait' | 'ride' | 'walk'; color: string }
export type Visit = { id: string; t: number }

export function networkGeometry(net: Network) {
  const stops = [...net.stops.values()].filter((s) => s.lat != null && s.lng != null)
  const lat0 = stops.reduce((a, s) => a + s.lat!, 0) / stops.length
  const cos = Math.cos((lat0 * Math.PI) / 180)
  const minLng = Math.min(...stops.map((s) => s.lng!))
  const maxLat = Math.max(...stops.map((s) => s.lat!))
  const pos = (id: string) => {
    const s = net.stops.get(id)!
    return { x: (s.lng! - minLng) * cos * 11100, y: (maxLat - s.lat!) * 11100 }
  }
  const pts = stops.map((s) => pos(s.id))
  const bounds: Bounds = {
    x0: Math.min(...pts.map((a) => a.x)), x1: Math.max(...pts.map((a) => a.x)),
    y0: Math.min(...pts.map((a) => a.y)), y1: Math.max(...pts.map((a) => a.y)),
  }
  const networkLines = [...net.lines.values()].map((l) => ({
    id: l.id, color: l.color, pts: net.order.get(l.id)!.map(pos),
  }))
  return { pos, bounds, networkLines }
}

/** Línea de tiempo del viaje: dónde está la persona en cada minuto. */
export function buildGeo(net: Network, p: Plan) {
  const base = networkGeometry(net)
  const { pos } = base
  const legs = p.sim.legs
  const track: Pt[] = [{ t: p.sim.start, ...pos(legs[0].from), kind: 'wait', color: '#fff' }]
  const visits: Visit[] = [{ id: legs[0].from, t: p.sim.start }]
  for (const leg of legs) {
    if (leg.kind === 'walk') {
      track.push({ t: leg.end, ...pos(leg.to), kind: 'walk', color: WALK_COLOR })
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
  return { ...base, track, visits }
}
export type Geo = ReturnType<typeof buildGeo>

export function at(track: Pt[], t: number) {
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

export type Camera = { vx: number; vy: number; vw: number; vh: number }

/** Cámara que encuadra un conjunto de puntos dentro de un rectángulo con ese aspecto (alto/ancho). */
export function fitCamera(points: { x: number; y: number }[], aspect: number, pad = 90): Camera {
  const x0 = Math.min(...points.map((p) => p.x)) - pad
  const x1 = Math.max(...points.map((p) => p.x)) + pad
  const y0 = Math.min(...points.map((p) => p.y)) - pad
  const y1 = Math.max(...points.map((p) => p.y)) + pad
  const vw = Math.max(x1 - x0, (y1 - y0) / aspect)
  const vh = vw * aspect
  return { vx: (x0 + x1) / 2 - vw / 2, vy: (y0 + y1) / 2 - vh / 2, vw, vh }
}
