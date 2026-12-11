// Motor de planeación: puro y sin dependencias, para poder probarlo sin red.
// Todos los tiempos son minutos desde la medianoche (7:05 = 425).

export type Line = {
  id: string
  name: string
  mode: 'brt' | 'metro' | 'bus'
  color: string
  headway_min: number
  offset_min: number
  capacity: number
}
export type Stop = { id: string; name: string; line_id: string; lat: number | null; lng: number | null }
export type LineStop = { line_id: string; stop_id: string; seq: number; min_from_prev: number }
export type WalkLink = { from_stop: string; to_stop: string; minutes: number }
export type RawNetwork = { lines: Line[]; stops: Stop[]; lineStops: LineStop[]; walkLinks: WalkLink[] }

export type Network = {
  lines: Map<string, Line>
  stops: Map<string, Stop>
  order: Map<string, string[]> // línea -> paradas en orden
  cum: Map<string, Map<string, number>> // línea -> parada -> minutos desde la primera parada
  walks: Map<string, WalkLink[]>
}

export type Mode = 'fast' | 'comfy'
/** Porcentaje de ocupación (0-100) de la salida `depMin` de una línea (hora en su primera parada). */
export type OccupancyFn = (lineId: string, depMin: number) => number

export type RouteLeg =
  | { kind: 'ride'; line: string; from: string; to: string }
  | { kind: 'walk'; from: string; to: string; minutes: number }

export type SimLeg =
  | {
      kind: 'ride'
      line: string
      from: string
      to: string
      wait: number
      board: number
      alight: number
      onboard: number
      depMin: number
      pct: number
    }
  | { kind: 'walk'; from: string; to: string; minutes: number; start: number; end: number }

export type Sim = { legs: SimLeg[]; start: number; arrival: number }

export type Severity = 'green' | 'yellow' | 'red'
/** Cómo se mueve un transporte posterior si pierdes uno anterior (efecto en cadena). */
export type ChainEffect = { legIndex: number; line: string; board: number; newBoard: number }

export type Scenario = {
  legIndex: number
  line: string
  nextBoard: number
  /** Minutos extra de espera hasta el siguiente transporte de esa línea. */
  nextWait: number
  /** Cuándo llegas si lo pierdes. */
  newArrival: number
  /** Los transportes siguientes que cambian de hora por perder este. */
  chain: ChainEffect[]
  delay: number
  severity: Severity
  /** Si conviene dejar pasar este transporte: va lleno y el siguiente va holgado. */
  letPass: boolean
  nextPct: number
}

export type Plan = {
  route: RouteLeg[]
  sim: Sim
  scenarios: Scenario[]
  summary: Summary
  score: number
  crowdedMinutes: number
}

export type Summary = {
  waiting: number
  riding: number
  walking: number
  untilLastRide: number
  total: number
}

export const CROWDED_PCT = 50
export const LET_PASS_FULL = 80
export const LET_PASS_FREE = 50
export const CROWD_PENALTY_PER_MIN = 2
export const ARRIVAL_MARGIN = 3

export function buildNetwork(raw: RawNetwork): Network {
  const lines = new Map(raw.lines.map((l) => [l.id, l]))
  const stops = new Map(raw.stops.map((s) => [s.id, s]))
  const order = new Map<string, string[]>()
  const cum = new Map<string, Map<string, number>>()
  for (const line of raw.lines) {
    const ls = raw.lineStops.filter((x) => x.line_id === line.id).sort((a, b) => a.seq - b.seq)
    order.set(line.id, ls.map((x) => x.stop_id))
    const m = new Map<string, number>()
    let acc = 0
    for (const x of ls) {
      acc += x.min_from_prev
      m.set(x.stop_id, acc)
    }
    cum.set(line.id, m)
  }
  const walks = new Map<string, WalkLink[]>()
  for (const w of raw.walkLinks) walks.set(w.from_stop, [...(walks.get(w.from_stop) ?? []), w])
  return { lines, stops, order, cum, walks }
}

/** Primera salida de la línea (en su primera parada) que es >= x. */
export function nextRun(line: Line, x: number): number {
  const h = line.headway_min
  return x + ((((line.offset_min - x) % h) + h) % h)
}

export function simulate(net: Network, route: RouteLeg[], start: number, occ: OccupancyFn, skipLeg = -1): Sim {
  let t = start
  const legs: SimLeg[] = []
  route.forEach((leg, i) => {
    if (leg.kind === 'walk') {
      legs.push({ ...leg, start: t, end: t + leg.minutes })
      t += leg.minutes
      return
    }
    const line = net.lines.get(leg.line)!
    const c = net.cum.get(leg.line)!
    let run = nextRun(line, t - c.get(leg.from)!)
    if (i === skipLeg) run += line.headway_min
    const board = run + c.get(leg.from)!
    const alight = run + c.get(leg.to)!
    legs.push({
      ...leg,
      wait: board - t,
      board,
      alight,
      onboard: alight - board,
      depMin: run,
      pct: occ(leg.line, run),
    })
    t = alight
  })
  return { legs, start, arrival: t }
}

/** Todos los caminos sin repetir paradas: viaje, caminata, viaje... */
export function enumerateRoutes(net: Network, origins: string[], dests: string[]): RouteLeg[][] {
  const out: RouteLeg[][] = []
  const destSet = new Set(dests)
  const walk = (stop: string, visited: Set<string>, legs: RouteLeg[]) => {
    if (legs.length > 0 && destSet.has(stop)) {
      out.push(legs)
      return
    }
    if (legs.length >= 7) return
    const last = legs[legs.length - 1]
    if (last?.kind !== 'ride') {
      const lineId = net.stops.get(stop)!.line_id
      const stopsInLine = net.order.get(lineId)!
      for (const to of stopsInLine.slice(stopsInLine.indexOf(stop) + 1)) {
        if (visited.has(to)) continue
        walk(to, new Set(visited).add(to), [...legs, { kind: 'ride', line: lineId, from: stop, to }])
      }
    }
    if (last?.kind !== 'walk') {
      for (const w of net.walks.get(stop) ?? []) {
        if (visited.has(w.to_stop)) continue
        walk(w.to_stop, new Set(visited).add(w.to_stop), [
          ...legs,
          { kind: 'walk', from: stop, to: w.to_stop, minutes: w.minutes },
        ])
      }
    }
  }
  for (const o of origins) walk(o, new Set([o]), [])
  return out
}

export function severityOf(delay: number): Severity {
  return delay <= 4 ? 'green' : delay <= 9 ? 'yellow' : 'red'
}

export function summarize(sim: Sim): Summary {
  let waiting = 0
  let riding = 0
  let walking = 0
  let lastRide = sim.start
  for (const l of sim.legs) {
    if (l.kind === 'ride') {
      waiting += l.wait
      riding += l.onboard
      lastRide = l.alight
    } else walking += l.minutes
  }
  return { waiting, riding, walking, untilLastRide: lastRide - sim.start, total: sim.arrival - sim.start }
}

export function planRoute(net: Network, route: RouteLeg[], start: number, occ: OccupancyFn): Plan {
  const sim = simulate(net, route, start, occ)
  const scenarios: Scenario[] = []
  sim.legs.forEach((leg, i) => {
    if (leg.kind !== 'ride') return
    const skipped = simulate(net, route, start, occ, i)
    const skippedLeg = skipped.legs[i] as Extract<SimLeg, { kind: 'ride' }>
    const delay = skipped.arrival - sim.arrival
    const nextPct = skippedLeg.pct
    const chain: ChainEffect[] = []
    skipped.legs.forEach((sl, j) => {
      const ol = sim.legs[j]
      if (j > i && sl.kind === 'ride' && ol.kind === 'ride' && sl.board !== ol.board) {
        chain.push({ legIndex: j, line: sl.line, board: ol.board, newBoard: sl.board })
      }
    })
    scenarios.push({
      legIndex: i,
      line: leg.line,
      nextBoard: skippedLeg.board,
      nextWait: skippedLeg.board - leg.board,
      newArrival: skipped.arrival,
      chain,
      delay,
      severity: severityOf(delay),
      letPass: leg.pct > LET_PASS_FULL && nextPct < LET_PASS_FREE,
      nextPct,
    })
  })
  const crowdedMinutes = sim.legs.reduce(
    (n, l) => (l.kind === 'ride' && l.pct > CROWDED_PCT ? n + l.onboard : n),
    0,
  )
  return {
    route,
    sim,
    scenarios,
    summary: summarize(sim),
    crowdedMinutes,
    score: sim.arrival + CROWD_PENALTY_PER_MIN * crowdedMinutes,
  }
}

/** Itinerarios ordenados del mejor al peor según el modo. */
export function plan(
  net: Network,
  origins: string[],
  dests: string[],
  start: number,
  mode: Mode,
  occ: OccupancyFn,
): Plan[] {
  const plans = enumerateRoutes(net, origins, dests).map((r) => planRoute(net, r, start, occ))
  const key = (p: Plan) => (mode === 'fast' ? p.sim.arrival : p.score)
  return plans.sort((a, b) => key(a) - key(b) || a.crowdedMinutes - b.crowdedMinutes || a.score - b.score)
}

export function fmtTime(min: number): string {
  const m = ((min % 1440) + 1440) % 1440
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}

export function parseTime(s: string): number {
  const [h, m] = s.split(':').map(Number)
  return h * 60 + m
}

/** El escenario más delicado: el que más retraso causa. */
export function worstScenario(p: Plan): Scenario | undefined {
  return [...p.scenarios].sort((a, b) => b.delay - a.delay)[0]
}
