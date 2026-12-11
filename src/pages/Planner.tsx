import { useEffect, useMemo, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { useNetwork, useOccupancy, useReadings } from '../lib/data'
import { ensureSession, supabase } from '../lib/supabase'
import {
  ARRIVAL_MARGIN,
  fmtTime,
  parseTime,
  plan,
  worstScenario,
  type Mode,
  type Network,
  type Plan,
  type Scenario,
  type Severity,
  type SimLeg,
} from '../lib/planner'

const SEV: Record<Severity, { dot: string; text: string; bg: string; label: string }> = {
  green: { dot: 'bg-emerald-500', text: 'text-emerald-800', bg: 'bg-emerald-50', label: 'Poco riesgo' },
  yellow: { dot: 'bg-amber-400', text: 'text-amber-800', bg: 'bg-amber-50', label: 'Riesgo medio' },
  red: { dot: 'bg-red-500', text: 'text-red-800', bg: 'bg-red-50', label: 'Riesgo alto' },
}

function stationNames(net: Network) {
  return [...new Set([...net.stops.values()].map((s) => s.name))]
}
const idsByName = (net: Network, name: string) =>
  [...net.stops.values()].filter((s) => s.name === name).map((s) => s.id)

export default function Planner() {
  const { net, baseline, error } = useNetwork()
  const readings = useReadings()
  const occ = useOccupancy(baseline, readings)
  const [origin, setOrigin] = useState('Norte')
  const [dest, setDest] = useState('Destino')
  const [time, setTime] = useState('07:00')
  const [mode, setMode] = useState<Mode>('fast')

  const plans = useMemo(
    () => (net ? plan(net, idsByName(net, origin), idsByName(net, dest), parseTime(time), mode, occ) : []),
    [net, origin, dest, time, mode, occ],
  )

  if (error) return <p className="text-red-700">No se pudo cargar la red: {error}</p>
  if (!net) return <p className="text-slate-500">Cargando la red…</p>

  const names = stationNames(net)
  const best = plans[0]

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
        <Field label="Origen">
          <select className="input" value={origin} onChange={(e) => setOrigin(e.target.value)}>
            {names.map((n) => <option key={n}>{n}</option>)}
          </select>
        </Field>
        <Field label="Destino">
          <select className="input" value={dest} onChange={(e) => setDest(e.target.value)}>
            {names.map((n) => <option key={n}>{n}</option>)}
          </select>
        </Field>
        <Field label="Salgo a las">
          <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
        <Field label="Modo">
          <div className="flex overflow-hidden rounded-lg border border-slate-300 text-sm">
            {(['fast', 'comfy'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`flex-1 px-2 py-2 ${mode === m ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'}`}
              >
                {m === 'fast' ? 'Más rápido' : 'Más cómodo'}
              </button>
            ))}
          </div>
        </Field>
      </section>
      <style>{`.input{width:100%;border:1px solid #cbd5e1;border-radius:.5rem;padding:.5rem;background:#fff;font-size:.875rem}`}</style>

      {!best ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-slate-600">
          No hay itinerario entre esas paradas en esta red de ejemplo.
        </p>
      ) : (
        <Itinerary net={net} plan={best} mode={mode} alternatives={plans.length - 1} />
      )}

      <ShareReport />
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-xs font-medium text-slate-500">
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  )
}

function Itinerary({ net, plan: p, mode, alternatives }: { net: Network; plan: Plan; mode: Mode; alternatives: number }) {
  const worst = worstScenario(p)
  const name = (id: string) => net.stops.get(id)!.name
  const lineName = (id: string) => net.lines.get(id)!.name
  const scenarioOf = (i: number) => p.scenarios.find((s) => s.legIndex === i)
  const s = p.summary

  return (
    <>
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-sm text-slate-500">Llegas a las</p>
        <p className="text-4xl font-semibold tracking-tight">
          {fmtTime(p.sim.arrival)} <span className="text-lg font-normal text-slate-500">(±{ARRIVAL_MARGIN} min)</span>
        </p>
        <p className="mt-1 text-sm text-slate-600">
          {s.total} min en total · {mode === 'comfy' ? 'priorizando ir menos apretado' : 'la llegada más temprana'}
          {alternatives > 0 && ` · ${alternatives} alternativa${alternatives > 1 ? 's' : ''} descartada${alternatives > 1 ? 's' : ''}`}
        </p>
        <AiSummary net={net} plan={p} />
        {worst && worst.delay > 0 && (
          <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${SEV[worst.severity].bg} ${SEV[worst.severity].text}`}>
            Tramo más delicado: <b>{lineName(worst.line)}</b>. Si lo pierdes, llegas {worst.delay} min más tarde.
          </p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-700">Detalle por tramo</h2>
        <ol className="space-y-2">
          {p.sim.legs.map((leg, i) => (
            <Leg key={i} leg={leg} net={net} name={name} lineName={lineName} scenario={scenarioOf(i)} />
          ))}
          <li className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
            <b>{fmtTime(p.sim.arrival)}</b> Llegas a {name(p.sim.legs[p.sim.legs.length - 1].to)}.
          </li>
        </ol>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-2 text-sm font-semibold text-slate-700">Resumen</h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <Row k="Esperando" v={s.waiting} />
          <Row k="En transporte" v={s.riding} />
          <Row k="Caminando" v={s.walking} />
          <Row k="Hasta terminar de usar transportes" v={s.untilLastRide} />
          <Row k="Total hasta el destino" v={s.total} bold />
        </dl>
      </section>
    </>
  )
}

function Row({ k, v, bold }: { k: string; v: number; bold?: boolean }) {
  return (
    <>
      <dt className={bold ? 'font-semibold' : 'text-slate-600'}>{k}</dt>
      <dd className={`text-right tabular-nums ${bold ? 'font-semibold' : ''}`}>{v} min</dd>
    </>
  )
}

function Leg({
  leg, net, name, lineName, scenario,
}: {
  leg: SimLeg
  net: Network
  name: (id: string) => string
  lineName: (id: string) => string
  scenario?: Scenario
}) {
  if (leg.kind === 'walk') {
    return (
      <li className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-3 text-sm text-slate-600">
        <b className="text-slate-900">{fmtTime(leg.start)}</b> Camina {leg.minutes} min de {name(leg.from)} (
        {lineName(net.stops.get(leg.from)!.line_id)}) a {name(leg.to)} ({lineName(net.stops.get(leg.to)!.line_id)}).
      </li>
    )
  }
  const line = net.lines.get(leg.line)!
  return (
    <li className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
      <p>
        <b>{fmtTime(leg.board)}</b> Sube a{' '}
        <span className="rounded px-1.5 py-0.5 font-medium text-white" style={{ background: line.color }}>
          {lineName(leg.line)}
        </span>{' '}
        en {name(leg.from)}
        {leg.wait > 0 && <span className="text-slate-500"> (esperas {leg.wait} min)</span>}
      </p>
      <p className="text-slate-600">
        Va al <b className={leg.pct > 50 ? 'text-red-700' : 'text-emerald-700'}>{leg.pct}%</b> · baja en{' '}
        {name(leg.to)} a las {fmtTime(leg.alight)} ({leg.onboard} min)
      </p>
      {scenario && (
        <p className={`mt-2 flex items-start gap-2 rounded-lg px-3 py-2 ${SEV[scenario.severity].bg} ${SEV[scenario.severity].text}`}>
          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${SEV[scenario.severity].dot}`} />
          <span>
            Si lo pierdes: el siguiente sale a las {fmtTime(scenario.nextBoard)}
            {scenario.delay > 0 ? `, llegas ${scenario.delay} min más tarde.` : ' y llegas a la misma hora.'}
            {scenario.letPass && (
              <b className="mt-1 block">
                Conviene dejarlo pasar: va lleno y el siguiente va al {scenario.nextPct}%
                {scenario.delay > 0 ? ` (+${scenario.delay} min)` : ' sin costo de tiempo'}.
              </b>
            )}
          </span>
        </p>
      )}
    </li>
  )
}

function ShareReport() {
  const url = `${location.href.split('#')[0]}#/reportar`
  return (
    <section className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4">
      <QRCodeSVG value={url} size={96} />
      <div className="text-sm">
        <p className="font-semibold">¿Vas en un transporte lleno?</p>
        <p className="text-slate-600">
          Escanea y repórtalo: el itinerario se recalcula en todos los celulares al instante.
        </p>
      </div>
    </section>
  )
}

/** Frase de Claude vía Edge Function. Si no está disponible, la tarjeta simplemente no aparece. */
function AiSummary({ net, plan: p }: { net: Network; plan: Plan }) {
  const [text, setText] = useState<string>()
  const itinerary = useMemo(() => {
    const name = (id: string) => net.stops.get(id)!.name
    const lines = p.sim.legs.map((l) =>
      l.kind === 'walk'
        ? `${fmtTime(l.start)} camina ${l.minutes} min de ${name(l.from)} a ${name(l.to)}`
        : `${fmtTime(l.board)} sube a ${net.lines.get(l.line)!.name} en ${name(l.from)} (va al ${l.pct}%), baja en ${name(l.to)} a las ${fmtTime(l.alight)}`,
    )
    const risks = p.scenarios.map((s) => `si pierdes ${net.lines.get(s.line)!.name}: +${s.delay} min`)
    return `${lines.join('. ')}. Llegada ${fmtTime(p.sim.arrival)}. Riesgos: ${risks.join('; ')}.`
  }, [net, p])

  useEffect(() => {
    let live = true
    setText(undefined)
    ensureSession()
      .then(() => supabase.functions.invoke('summarize', { body: { itinerary } }))
      .then(({ data, error }) => live && !error && data?.summary && setText(data.summary))
      .catch(() => {})
    return () => { live = false }
  }, [itinerary])

  if (!text) return null
  return <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-800">✨ {text}</p>
}
