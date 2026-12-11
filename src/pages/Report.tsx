import { useEffect, useState } from 'react'
import { Icon, LineBadge, OccupancyMeter, type IconName } from '../components/icons'
import { LEVEL_PCT, useNetwork, useOccupancy, useReadings, type Level } from '../lib/data'
import { fmtTime } from '../lib/planner'
import { ensureSession, supabase } from '../lib/supabase'

const LEVELS: { id: Level; label: string; icon: IconName; color: string; people: number }[] = [
  { id: 'vacio', label: 'Vacío', icon: 'user', color: '#2cff8a', people: 1 },
  { id: 'normal', label: 'Normal', icon: 'users', color: '#ffd84a', people: 2 },
  { id: 'lleno', label: 'Lleno', icon: 'users', color: '#ff4d6d', people: 4 },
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

  if (error) return <p className="text-stop">Error: {error}</p>
  if (!net) return <p className="label animate-pulse text-neon">Cargando…</p>

  const line = net.lines.get(lineId)!
  const firstStop = net.stops.get(net.order.get(lineId)![0])!
  const runs: number[] = []
  for (let d = WINDOW[0]; d <= WINDOW[1]; d++) if (d % line.headway_min === line.offset_min) runs.push(d)
  const selected = dep ?? runs[Math.floor(runs.length / 3)]
  const pct = occ(lineId, selected)

  async function send(level: Level) {
    setSending(true)
    setStatus(undefined)
    try {
      await ensureSession()
      const { error } = await supabase.from('occupancy_readings').insert({ line_id: lineId, dep_min: selected, level })
      if (error) throw error
      setStatus({ ok: true, msg: `Reportaste "${level}" en ${line.name}. Gracias: ya cuenta para todos.` })
    } catch (e) {
      setStatus({ ok: false, msg: `No se pudo enviar: ${(e as Error).message}` })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="glow flex items-center gap-3 font-display text-2xl font-black tracking-wide text-neon">
          <Icon name="users" size={28} /> ¿QUÉ TAN LLENO VA?
        </h1>
        <p className="mt-1 text-sm text-mute">Tu reporte cambia la ocupación de esa salida y recalcula los itinerarios de todos, en vivo.</p>
      </div>

      <section className="panel space-y-4 p-4">
        <div>
          <span className="label mb-2 block">1 · ¿En qué vas?</span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {[...net.lines.values()].map((l) => (
              <button
                key={l.id}
                onClick={() => { setLineId(l.id); setDep(undefined) }}
                className="rounded-xl border px-3 py-3 text-left transition"
                style={lineId === l.id
                  ? { borderColor: l.color, background: `${l.color}1f`, boxShadow: `0 0 18px ${l.color}55` }
                  : { borderColor: 'rgba(34,211,238,.2)' }}
              >
                <LineBadge mode={l.mode} color={l.color} label={l.name} size="sm" />
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="label mb-2 flex items-center gap-1.5"><Icon name="clock" size={13} /> 2 · Salida desde {firstStop.name}</span>
          <select className="field font-display tabular-nums" value={selected} onChange={(e) => setDep(Number(e.target.value))}>
            {runs.map((d) => <option key={d} value={d}>{fmtTime(d)} · hoy va al {occ(lineId, d)}%</option>)}
          </select>
        </label>
        <div className="rounded-xl border border-neon/20 bg-void/60 px-4 py-3">
          <span className="label mb-2 block">Ocupación actual de esa salida</span>
          <OccupancyMeter pct={pct} />
        </div>
      </section>

      <section>
        <span className="label mb-2 block">3 · ¿Cómo va ahora?</span>
        <div className="grid grid-cols-3 gap-3">
          {LEVELS.map((l) => (
            <button
              key={l.id}
              disabled={sending}
              onClick={() => send(l.id)}
              className="flex flex-col items-center gap-2 rounded-2xl border px-2 py-5 transition active:scale-95 disabled:opacity-50"
              style={{ borderColor: `${l.color}88`, background: `${l.color}14`, color: l.color, boxShadow: `0 0 20px ${l.color}33` }}
            >
              <span className="flex">
                {Array.from({ length: l.people }, (_, i) => (
                  <Icon key={i} name="user" size={l.people > 2 ? 20 : 28} style={{ marginLeft: i ? -6 : 0 }} strokeWidth={2} />
                ))}
              </span>
              <span className="font-display text-base font-bold tracking-wide">{l.label.toUpperCase()}</span>
              <span className="text-xs opacity-80">{LEVEL_PCT[l.id]}%</span>
            </button>
          ))}
        </div>
      </section>

      {status && (
        <p className="flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm"
          style={status.ok
            ? { borderColor: '#2cff8a88', background: '#2cff8a14', color: '#2cff8a' }
            : { borderColor: '#ff4d6d88', background: '#ff4d6d14', color: '#ff4d6d' }}>
          <Icon name={status.ok ? 'check' : 'alert'} size={18} className="mt-0.5 shrink-0" /> {status.msg}
        </p>
      )}
    </div>
  )
}
