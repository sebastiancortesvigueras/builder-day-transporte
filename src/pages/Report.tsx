import { useEffect, useState } from 'react'
import { LEVEL_PCT, useNetwork, useOccupancy, useReadings, type Level } from '../lib/data'
import { fmtTime } from '../lib/planner'
import { ensureSession, supabase } from '../lib/supabase'

const LEVELS: { id: Level; label: string; cls: string }[] = [
  { id: 'vacio', label: 'Vacío', cls: 'bg-emerald-600' },
  { id: 'normal', label: 'Normal', cls: 'bg-amber-500' },
  { id: 'lleno', label: 'Lleno', cls: 'bg-red-600' },
]

// Ventana de la demo: salidas entre 6:30 y 9:00 en la primera parada de cada línea.
const WINDOW = [390, 540]

export default function Report() {
  const { net, baseline, error } = useNetwork()
  const readings = useReadings()
  const occ = useOccupancy(baseline, readings)
  const [lineId, setLineId] = useState('M2')
  const [dep, setDep] = useState<number>()
  const [status, setStatus] = useState<{ ok: boolean; msg: string }>()
  const [sending, setSending] = useState(false)

  useEffect(() => void ensureSession().catch((e) => setStatus({ ok: false, msg: `Sesión: ${e.message}` })), [])

  if (error) return <p className="text-red-700">Error: {error}</p>
  if (!net) return <p className="text-slate-500">Cargando…</p>

  const line = net.lines.get(lineId)!
  const firstStop = net.stops.get(net.order.get(lineId)![0])!
  const runs: number[] = []
  for (let d = WINDOW[0]; d <= WINDOW[1]; d++) if (d % line.headway_min === line.offset_min) runs.push(d)
  const selected = dep ?? runs[Math.floor(runs.length / 3)]

  async function send(level: Level) {
    setSending(true)
    setStatus(undefined)
    try {
      await ensureSession()
      const { error } = await supabase.from('occupancy_readings').insert({ line_id: lineId, dep_min: selected, level })
      if (error) throw error
      setStatus({ ok: true, msg: `Listo: reportaste ${level} en ${line.name}. Gracias.` })
    } catch (e) {
      setStatus({ ok: false, msg: `No se pudo enviar: ${(e as Error).message}` })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">¿Qué tan lleno va?</h1>
      <p className="text-sm text-slate-600">
        Tu reporte cambia la ocupación de esa salida y recalcula los itinerarios de todos, en vivo.
      </p>

      <div className="grid grid-cols-3 gap-2">
        {[...net.lines.values()].map((l) => (
          <button
            key={l.id}
            onClick={() => { setLineId(l.id); setDep(undefined) }}
            className={`rounded-lg border px-2 py-2 text-sm font-medium ${lineId === l.id ? 'border-transparent text-white' : 'border-slate-300 bg-white text-slate-700'}`}
            style={lineId === l.id ? { background: l.color } : undefined}
          >
            {l.name}
          </button>
        ))}
      </div>

      <label className="block text-xs font-medium text-slate-500">
        Salida desde {firstStop.name}
        <select
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
          value={selected}
          onChange={(e) => setDep(Number(e.target.value))}
        >
          {runs.map((d) => (
            <option key={d} value={d}>
              {fmtTime(d)} · hoy va al {occ(lineId, d)}%
            </option>
          ))}
        </select>
      </label>

      <div className="grid grid-cols-3 gap-2">
        {LEVELS.map((l) => (
          <button
            key={l.id}
            disabled={sending}
            onClick={() => send(l.id)}
            className={`rounded-xl py-5 text-lg font-semibold text-white disabled:opacity-50 ${l.cls}`}
          >
            {l.label}
            <span className="block text-xs font-normal opacity-80">{LEVEL_PCT[l.id]}%</span>
          </button>
        ))}
      </div>

      {status && (
        <p className={`rounded-lg px-3 py-2 text-sm ${status.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}>
          {status.msg}
        </p>
      )}
    </div>
  )
}
