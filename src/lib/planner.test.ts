import { describe, expect, it } from 'vitest'
import {
  buildNetwork,
  fmtTime,
  parseTime,
  plan,
  type OccupancyFn,
  type RawNetwork,
} from './planner'

// La misma red que está en Supabase (supabase/migrations).
const raw: RawNetwork = {
  lines: [
    { id: 'L1', name: 'Línea 1', mode: 'brt', color: '#e11d48', headway_min: 6, offset_min: 5, capacity: 120 },
    { id: 'M2', name: 'Metro', mode: 'metro', color: '#2563eb', headway_min: 4, offset_min: 1, capacity: 300 },
    { id: 'R3', name: 'Ruta 3', mode: 'bus', color: '#16a34a', headway_min: 12, offset_min: 4, capacity: 60 },
  ],
  stops: [
    ['L1-norte', 'Norte', 'L1'], ['L1-centro', 'Centro', 'L1'], ['L1-plaza', 'Plaza', 'L1'], ['L1-sur', 'Sur', 'L1'],
    ['M2-uni', 'Universidad', 'M2'], ['M2-plaza', 'Plaza', 'M2'], ['M2-mercado', 'Mercado', 'M2'], ['M2-estadio', 'Estadio', 'M2'],
    ['R3-mercado', 'Mercado', 'R3'], ['R3-colonia', 'Colonia', 'R3'], ['R3-parque', 'Parque', 'R3'], ['R3-destino', 'Destino', 'R3'],
  ].map(([id, name, line_id]) => ({ id, name, line_id, lat: null, lng: null })),
  lineStops: [
    ['L1', 'L1-norte', 1, 0], ['L1', 'L1-centro', 2, 6], ['L1', 'L1-plaza', 3, 6], ['L1', 'L1-sur', 4, 28],
    ['M2', 'M2-uni', 1, 0], ['M2', 'M2-plaza', 2, 6], ['M2', 'M2-mercado', 3, 9], ['M2', 'M2-estadio', 4, 7],
    ['R3', 'R3-mercado', 1, 0], ['R3', 'R3-colonia', 2, 5], ['R3', 'R3-parque', 3, 4], ['R3', 'R3-destino', 4, 6],
  ].map(([line_id, stop_id, seq, min_from_prev]) => ({ line_id, stop_id, seq, min_from_prev }) as never),
  walkLinks: [
    ['L1-plaza', 'M2-plaza', 3], ['M2-plaza', 'L1-plaza', 3],
    ['M2-mercado', 'R3-mercado', 4], ['R3-mercado', 'M2-mercado', 4],
    ['L1-sur', 'R3-parque', 6], ['R3-parque', 'L1-sur', 6],
  ].map(([from_stop, to_stop, minutes]) => ({ from_stop, to_stop, minutes }) as never),
}
const net = buildNetwork(raw)

// Ocupación de la demo: el Metro de las 7:23 en Plaza (sale 7:17 de Universidad) va al 90 %.
const occ: OccupancyFn = (line, dep) => (line === 'M2' && dep === 437 ? 90 : 30)
const start = parseTime('7:00')

describe('planeador', () => {
  it('encuentra los dos itinerarios de Norte a Destino', () => {
    const plans = plan(net, ['L1-norte'], ['R3-destino'], start, 'fast', occ)
    expect(plans).toHaveLength(2)
  })

  it('modo rápido: reproduce los horarios del ejemplo y llega a las 7:55', () => {
    const [best] = plan(net, ['L1-norte'], ['R3-destino'], start, 'fast', occ)
    const rides = best.sim.legs.filter((l) => l.kind === 'ride')
    expect(rides.map((l) => l.kind === 'ride' && [fmtTime(l.board), fmtTime(l.alight)])).toEqual([
      ['7:05', '7:17'],
      ['7:23', '7:32'],
      ['7:40', '7:55'],
    ])
    expect(fmtTime(best.sim.arrival)).toBe('7:55')
    expect(best.summary.total).toBe(55)
  })

  it('el resumen suma el total', () => {
    const [best] = plan(net, ['L1-norte'], ['R3-destino'], start, 'fast', occ)
    const s = best.summary
    expect(s.waiting + s.riding + s.walking).toBe(s.total)
  })

  it('escenarios: perder la Ruta 3 es rojo; el efecto en cadena se calcula solo', () => {
    const [best] = plan(net, ['L1-norte'], ['R3-destino'], start, 'fast', occ)
    const r3 = best.scenarios.find((s) => s.line === 'R3')!
    expect(r3.delay).toBe(12)
    expect(r3.severity).toBe('red')
    expect(fmtTime(r3.nextBoard)).toBe('7:52')
    // Perder el Metro lleno no cuesta nada: el siguiente va al 45 % y la Ruta 3 espera.
    const metro = best.scenarios.find((s) => s.line === 'M2')!
    expect(metro.delay).toBe(0)
    expect(metro.severity).toBe('green')
  })

  it('"deja pasar": el Metro al 90 % con el siguiente al 45 %', () => {
    const [best] = plan(net, ['L1-norte'], ['R3-destino'], start, 'fast', occ)
    const metro = best.scenarios.find((s) => s.line === 'M2')!
    expect(metro.letPass).toBe(true)
    expect(metro.nextPct).toBe(30)
  })

  it('modo cómodo evita el Metro lleno y toma el atajo por Sur', () => {
    const [best] = plan(net, ['L1-norte'], ['R3-destino'], start, 'comfy', occ)
    const lines = best.sim.legs.filter((l) => l.kind === 'ride').map((l) => l.kind === 'ride' && l.line)
    expect(lines).toEqual(['L1', 'R3'])
    expect(best.crowdedMinutes).toBe(0)
  })

  it('sin Metro lleno, el modo cómodo coincide con el rápido', () => {
    const empty: OccupancyFn = () => 30
    const a = plan(net, ['L1-norte'], ['R3-destino'], start, 'fast', empty)[0]
    const b = plan(net, ['L1-norte'], ['R3-destino'], start, 'comfy', empty)[0]
    expect(b.route).toEqual(a.route)
  })

  it('efecto en cadena: perder la Línea 1 mueve al Metro pero no a la Ruta 3', () => {
    const [best] = plan(net, ['L1-norte'], ['R3-destino'], start, 'fast', occ)
    const l1 = best.scenarios.find((s) => s.line === 'L1')!
    expect(l1.nextWait).toBe(6)
    expect(l1.chain.map((c) => [c.line, fmtTime(c.board), fmtTime(c.newBoard)])).toEqual([['M2', '7:23', '7:27']])
    expect(fmtTime(l1.newArrival)).toBe('7:55')
    const r3 = best.scenarios.find((s) => s.line === 'R3')!
    expect(r3.chain).toEqual([])
    expect(r3.nextWait).toBe(12)
    expect(fmtTime(r3.newArrival)).toBe('8:07')
  })
})
