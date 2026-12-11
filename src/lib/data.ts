import { useEffect, useMemo, useState } from 'react'
import { buildNetwork, type Network, type OccupancyFn, type RawNetwork } from './planner'
import { supabase } from './supabase'

export const LEVEL_PCT = { vacio: 15, normal: 50, lleno: 90 } as const
export type Level = keyof typeof LEVEL_PCT
export type Reading = { line_id: string; dep_min: number; level: Level; created_at: string }

/** Una lectura vale 90 minutos: los reportes viejos dejan de contar. */
const READING_TTL_MS = 90 * 60 * 1000

export function useNetwork() {
  const [net, setNet] = useState<Network>()
  const [baseline, setBaseline] = useState<Map<string, number>>(new Map())
  const [error, setError] = useState<string>()

  useEffect(() => {
    ;(async () => {
      const [lines, stops, lineStops, walkLinks, base] = await Promise.all([
        supabase.from('lines').select('*'),
        supabase.from('stops').select('*'),
        supabase.from('line_stops').select('*'),
        supabase.from('walk_links').select('*'),
        supabase.from('occupancy_baseline').select('line_id,dep_min,pct').limit(5000),
      ])
      const failed = [lines, stops, lineStops, walkLinks, base].find((r) => r.error)
      if (failed?.error) return setError(failed.error.message)
      setNet(
        buildNetwork({
          lines: lines.data, stops: stops.data, lineStops: lineStops.data, walkLinks: walkLinks.data,
        } as RawNetwork),
      )
      setBaseline(new Map(base.data!.map((b) => [`${b.line_id}|${b.dep_min}`, b.pct])))
    })()
  }, [])

  return { net, baseline, error }
}

/** Lecturas recientes de pasajeros, en vivo con Realtime. */
export function useReadings() {
  const [readings, setReadings] = useState<Reading[]>([])

  useEffect(() => {
    const since = new Date(Date.now() - READING_TTL_MS).toISOString()
    supabase
      .from('occupancy_readings')
      .select('line_id,dep_min,level,created_at')
      .gte('created_at', since)
      .then(({ data }) => data && setReadings(data as Reading[]))

    const channel = supabase
      .channel('occupancy')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'occupancy_readings' }, (p) =>
        setReadings((r) => [...r, p.new as Reading]),
      )
      .subscribe()
    return () => void supabase.removeChannel(channel)
  }, [])

  return readings
}

/** Mezcla la ocupación base con los reportes de pasajeros (los reportes mandan). */
export function useOccupancy(baseline: Map<string, number>, readings: Reading[]): OccupancyFn {
  return useMemo(() => {
    const live = new Map<string, number[]>()
    const cutoff = Date.now() - READING_TTL_MS
    for (const r of readings) {
      if (new Date(r.created_at).getTime() < cutoff) continue
      const k = `${r.line_id}|${r.dep_min}`
      live.set(k, [...(live.get(k) ?? []), LEVEL_PCT[r.level]])
    }
    return (line, dep) => {
      const k = `${line}|${dep}`
      const l = live.get(k)
      if (l?.length) return Math.round(l.reduce((a, b) => a + b, 0) / l.length)
      return baseline.get(k) ?? 40
    }
  }, [baseline, readings])
}
