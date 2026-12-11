import { useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Icon, LineBadge, MODE_HINT, SEVERITY_COLOR, modeIcon, modeName, shortLine, type IconName } from '../components/icons'
import RouteMap, { GHOST, type Ghost } from '../components/RouteMap'
import { useCity } from '../lib/city'
import { useNetwork, useOccupancy, useReadings } from '../lib/data'
import { buildGeo, fitCamera, networkGeometry, placeLabel, placeOption, PLACES, WALK_COLOR } from '../lib/geo'
import {
  ARRIVAL_MARGIN, fmtTime, parseTime, plan, worstScenario,
  type Mode, type Network, type Plan, type Scenario, type SimLeg,
} from '../lib/planner'
import { ensureSession, supabase } from '../lib/supabase'

const HOME = '#ff9f1c'

const idsByName = (net: Network, name: string) =>
  [...net.stops.values()].filter((s) => s.name === name).map((s) => s.id)

/** Paradas únicas por nombre; Trabajo y Casa primero. */
function stationNames(net: Network) {
  const all = [...new Set([...net.stops.values()].map((s) => s.name))]
  return [...Object.keys(PLACES).filter((n) => all.includes(n)), ...all.filter((n) => !PLACES[n])]
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(600)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width) || 600))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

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
  const bounds = useMemo(() => (net ? networkGeometry(net).bounds : undefined), [net])
  const city = useCity(bounds)

  if (error) return <p className="text-stop">No se pudo cargar la red: {error}</p>
  if (!net) return <p className="label animate-pulse text-neon">Cargando la red…</p>

  const names = stationNames(net)
  const best = plans[0]

  return (
    <div className="space-y-5">
      <section className="panel space-y-4 p-4">
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
          <PlaceField label="Salgo de" icon={PLACES[origin]?.icon ?? 'pin'} value={origin} onChange={setOrigin} names={names} />
          <button
            onClick={() => { setOrigin(dest); setDest(origin) }}
            className="mb-0.5 grid h-10 w-10 place-items-center rounded-full border border-neon/40 text-neon transition hover:bg-neon/15"
            aria-label="Invertir origen y destino"
          >
            <Icon name="swap" size={18} />
          </button>
          <PlaceField label="Voy a" icon={PLACES[dest]?.icon ?? 'pin'} value={dest} onChange={setDest} names={names} accent={PLACES[dest]?.icon === 'home' ? HOME : undefined} />
        </div>
        <div className="grid grid-cols-[8.5rem_1fr] gap-3">
          <label className="block">
            <span className="label mb-1 flex items-center gap-1.5"><Icon name="clock" size={13} /> Salgo a las</span>
            <input className="field font-display tabular-nums" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          <div>
            <span className="label mb-1 block">Modo</span>
            <div className="grid grid-cols-2 gap-2">
              {([['fast', 'bolt', 'Más rápido'], ['comfy', 'comfort', 'Más cómodo']] as const).map(([m, icon, text]) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-2 py-2.5 text-sm font-semibold transition ${
                    mode === m
                      ? 'border-neon bg-neon/15 text-neon shadow-[0_0_16px_rgba(34,211,238,.35)]'
                      : 'border-neon/20 text-mute hover:border-neon/50'
                  }`}
                >
                  <Icon name={icon} size={17} /> {text}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {!best ? (
        <p className="panel p-4 text-mute">No hay itinerario entre esas paradas en esta red de ejemplo.</p>
      ) : (
        <Itinerary net={net} plan={best} alts={plans.slice(1)} city={city} mode={mode} dest={dest} origin={origin} />
      )}

      <ShareReport />
    </div>
  )
}

function PlaceField({
  label, icon, value, onChange, names, accent,
}: { label: string; icon: IconName; value: string; onChange: (v: string) => void; names: string[]; accent?: string }) {
  return (
    <label className="block">
      <span className="label mb-1 flex items-center gap-1.5" style={accent ? { color: accent } : undefined}>
        <Icon name={icon} size={13} /> {label}
      </span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}
        style={accent ? { borderColor: `${accent}66` } : undefined}>
        {names.map((n) => <option key={n} value={n}>{placeOption(n)}</option>)}
      </select>
    </label>
  )
}

function Chip({ icon, children, color }: { icon: IconName; children: React.ReactNode; color?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-neon/25 bg-neon/5 px-2.5 py-1 text-xs text-ink"
      style={color ? { borderColor: `${color}55`, color } : undefined}>
      <Icon name={icon} size={14} /> {children}
    </span>
  )
}

function Itinerary({
  net, plan: p, alts, city, mode, origin, dest,
}: { net: Network; plan: Plan; alts: Plan[]; city: ReturnType<typeof useCity>; mode: Mode; origin: string; dest: string }) {
  const alternatives = alts.length
  const worst = worstScenario(p)
  const s = p.summary
  const toHome = PLACES[dest]?.icon === 'home'
  const accent = toHome ? HOME : '#22d3ee'
  const stopName = (id: string) => net.stops.get(id)!.name
  const scenarioOf = (i: number) => p.scenarios.find((x) => x.legIndex === i)

  return (
    <>
      <section className="panel relative overflow-hidden p-5">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-30 blur-3xl" style={{ background: accent }} />
        <p className="label" style={{ color: accent }}>Llegas a {placeLabel(dest)} a las</p>
        <p className="glow font-display text-6xl font-black tabular-nums leading-tight" style={{ color: accent }}>
          {fmtTime(p.sim.arrival)}
          <span className="ml-2 text-base font-medium text-mute">±{ARRIVAL_MARGIN} min</span>
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Chip icon="clock">{s.total} min en total</Chip>
          <Chip icon="walk">{s.walking} min caminando</Chip>
          <Chip icon={mode === 'comfy' ? 'comfort' : 'bolt'}>{mode === 'comfy' ? 'Prioriza ir cómodo' : 'Llegada más temprana'}</Chip>
          {alternatives > 0 && <Chip icon="swap">{alternatives} alternativa descartada</Chip>}
        </div>
        <AiSummary net={net} plan={p} />
        {worst && worst.delay > 0 && (
          <p className="mt-4 flex items-start gap-3 rounded-xl border px-3 py-2.5 text-sm"
            style={{ borderColor: `${SEVERITY_COLOR[worst.severity]}66`, background: `${SEVERITY_COLOR[worst.severity]}12`, color: SEVERITY_COLOR[worst.severity] }}>
            <Icon name="alert" size={20} className="mt-0.5 shrink-0" />
            <span>
              Tramo más delicado: <b>{net.lines.get(worst.line)!.name}</b>. Si lo pierdes, llegas{' '}
              <b>{worst.delay} min</b> más tarde.
            </span>
          </p>
        )}
      </section>

      <MapCard net={net} plan={p} alts={alts} city={city} origin={origin} dest={dest} />

      <section>
        <h2 className="label mb-3 flex items-center gap-2 text-neon"><Icon name="pin" size={14} /> Tu viaje, tramo por tramo</h2>
        <ol className="space-y-3">
          <Endpoint icon={PLACES[origin]?.icon ?? 'pin'} color="#22d3ee" time={p.sim.start} text={`Sales de ${placeLabel(origin)}`} />
          {p.sim.legs.map((leg, i) => (
            <Leg key={i} leg={leg} net={net} stopName={stopName} scenario={scenarioOf(i)} />
          ))}
          <Endpoint icon={PLACES[dest]?.icon ?? 'flag'} color={accent} time={p.sim.arrival} text={`Llegas a ${placeLabel(dest)}`} />
        </ol>
      </section>

      {alts.length > 0 && <Alternatives net={net} base={p} alts={alts} />}

      <Summary plan={p} />
    </>
  )
}

function MapCard({ net, plan: p, alts, city, origin, dest }: { net: Network; plan: Plan; alts: Plan[]; city: ReturnType<typeof useCity>; origin: string; dest: string }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const geo = useMemo(() => buildGeo(net, p), [net, p])
  const ghosts = useMemo<Ghost[]>(
    () => alts.map((a) => ({ geo: buildGeo(net, a), plan: a, delay: a.sim.arrival - p.sim.arrival })),
    [net, p, alts],
  )
  const aspect = width < 480 ? 0.95 : 0.62
  const cam = useMemo(
    () => fitCamera([...geo.track, ...ghosts.flatMap((g) => g.geo.track)], aspect, 120),
    [geo, ghosts, aspect],
  )
  const lines = [...new Set(p.sim.legs.flatMap((l) => (l.kind === 'ride' ? [l.line] : [])))]
  return (
    <section className="panel overflow-hidden">
      <div ref={ref} className="relative" style={{ aspectRatio: `1 / ${aspect}` }}>
        <RouteMap net={net} geo={geo} plan={p} city={city} cam={cam} u={cam.vw / width} now={p.sim.arrival + 1} ghosts={ghosts}
          className="absolute inset-0 h-full w-full" />
        <div className="absolute left-3 top-3 flex flex-wrap gap-x-3 gap-y-1 rounded-lg bg-void/80 px-2.5 py-1.5 text-xs backdrop-blur">
          {lines.map((id) => {
            const l = net.lines.get(id)!
            return <LineBadge key={id} mode={l.mode} color={l.color} label={l.name} size="sm" />
          })}
          <span className="inline-flex items-center gap-1.5 text-mute"><Icon name="walk" size={14} style={{ color: WALK_COLOR }} /> Caminata</span>
          {ghosts.length > 0 && (
            <span className="inline-flex items-center gap-1.5" style={{ color: GHOST }}>
              <span className="h-0.5 w-5 rounded" style={{ background: `repeating-linear-gradient(90deg, ${GHOST} 0 4px, transparent 4px 7px)` }} /> Alterna
            </span>
          )}
        </div>
        <p className="absolute bottom-2 right-3 text-[10px] uppercase tracking-widest text-mute">
          {placeLabel(origin)} → {placeLabel(dest)}
        </p>
      </div>
    </section>
  )
}

function Endpoint({ icon, color, time, text }: { icon: IconName; color: string; time: number; text: string }) {
  return (
    <li className="flex items-center gap-3 px-1">
      <span className="grid h-10 w-10 place-items-center rounded-full border-2 bg-void"
        style={{ borderColor: color, color, boxShadow: `0 0 16px ${color}77` }}>
        <Icon name={icon} size={20} />
      </span>
      <span className="font-display text-lg font-bold tabular-nums" style={{ color }}>{fmtTime(time)}</span>
      <span className="text-sm text-ink">{text}</span>
    </li>
  )
}

function Leg({ leg, net, stopName, scenario }: { leg: SimLeg; net: Network; stopName: (id: string) => string; scenario?: Scenario }) {
  if (leg.kind === 'walk') {
    const fromLine = net.lines.get(net.stops.get(leg.from)!.line_id)!
    const toLine = net.lines.get(net.stops.get(leg.to)!.line_id)!
    return (
      <li className="ml-5 rounded-xl border border-warn/70 bg-warn/10 px-4 py-3 shadow-[0_0_18px_rgba(255,216,74,.25)]">
        <p className="flex items-center gap-2 font-display text-[11px] font-bold tracking-widest text-warn">
          <Icon name="swap" size={16} /> CAMBIO DE RUTA
        </p>
        <p className="mt-1.5 flex items-center gap-2 text-sm">
          <Icon name="walk" size={20} style={{ color: WALK_COLOR }} />
          <span>
            Camina <b>{leg.minutes} min</b> de <b style={{ color: fromLine.color }}>{modeName(fromLine.mode)}</b> a{' '}
            <b style={{ color: toLine.color }}>{modeName(toLine.mode)}</b>
          </span>
        </p>
      </li>
    )
  }
  const line = net.lines.get(leg.line)!
  const sevColor = scenario ? SEVERITY_COLOR[scenario.severity] : line.color
  return (
    <li className="panel ml-5 space-y-3 p-4" style={{ borderLeft: `3px solid ${line.color}`, boxShadow: `0 0 22px ${line.color}22` }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <LineBadge mode={line.mode} color={line.color} label={`${modeName(line.mode)} · ${shortLine(line.name)}`} />
          <p className="mt-1 pl-10 text-xs text-mute">{MODE_HINT[line.mode]}</p>
        </div>
        <div className="text-right">
          <p className="label">Sale a las</p>
          <p className="font-display text-3xl font-bold tabular-nums leading-none" style={{ color: line.color }}>{fmtTime(leg.board)}</p>
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <span>Sube en <b>{stopName(leg.from)}</b></span>
        {leg.wait > 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-warn/60 bg-warn/10 px-2.5 py-1 text-xs font-semibold text-warn">
            <Icon name="hourglass" size={14} /> esperas {leg.wait} min
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-go/50 bg-go/10 px-2.5 py-1 text-xs font-semibold text-go">
            <Icon name="check" size={14} /> sin espera
          </span>
        )}
        {leg.pct > 80 && (
          <span className="inline-flex items-center gap-1.5 text-xs text-stop"><Icon name="users" size={14} /> suele ir lleno</span>
        )}
      </p>

      <p className="flex items-center gap-2 text-sm text-mute">
        <Icon name={modeIcon(line.mode)} size={16} style={{ color: line.color }} />
        <span>Baja en <b className="text-ink">{stopName(leg.to)}</b> a las <b className="text-ink">{fmtTime(leg.alight)}</b> · {leg.onboard} min a bordo</span>
      </p>

      {scenario && (
        <div className="space-y-2 rounded-xl border px-3.5 py-3 text-sm"
          style={{ borderColor: `${sevColor}55`, background: `${sevColor}0f` }}>
          <p className="flex items-center gap-2 font-display text-[11px] font-bold tracking-widest" style={{ color: sevColor }}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: sevColor, boxShadow: `0 0 8px ${sevColor}` }} />
            SI LO PIERDES
          </p>
          <p className="flex items-center gap-2">
            <Icon name="clock" size={16} className="shrink-0" style={{ color: sevColor }} />
            <span>El siguiente sale a las <b>{fmtTime(scenario.nextBoard)}</b> <span className="text-mute">({scenario.nextWait} min después)</span></span>
          </p>
          {scenario.chain.length > 0 ? (
            <div className="flex items-start gap-2">
              <Icon name="swap" size={16} className="mt-0.5 shrink-0 text-warn" />
              <div>
                <p className="text-mute">Se mueven tus siguientes transportes:</p>
                <ul className="mt-1 space-y-0.5">
                  {scenario.chain.map((c) => {
                    const cl = net.lines.get(c.line)!
                    return (
                      <li key={c.legIndex} className="flex items-center gap-2">
                        <span style={{ color: cl.color }}>{modeName(cl.mode)} · {shortLine(cl.name)}</span>
                        <span className="tabular-nums text-mute line-through">{fmtTime(c.board)}</span>
                        <Icon name="arrow" size={12} className="text-mute" />
                        <b className="tabular-nums text-warn">{fmtTime(c.newBoard)}</b>
                      </li>
                    )
                  })}
                </ul>
              </div>
            </div>
          ) : (
            <p className="flex items-center gap-2 text-mute">
              <Icon name="check" size={16} className="shrink-0 text-go" /> No cambia la hora de tus demás transportes.
            </p>
          )}
          <p className="flex items-center gap-2 border-t pt-2 font-semibold" style={{ borderColor: `${sevColor}33`, color: sevColor }}>
            <Icon name="flag" size={16} className="shrink-0" />
            {scenario.delay > 0 ? (
              <span>Llegas a las {fmtTime(scenario.newArrival)} · {scenario.delay} min más tarde</span>
            ) : (
              <span>Llegas a las {fmtTime(scenario.newArrival)} · a la misma hora</span>
            )}
          </p>
        </div>
      )}
    </li>
  )
}

function Summary({ plan: p }: { plan: Plan }) {
  const s = p.summary
  const rows: { icon: IconName; label: string; v: number; color: string }[] = [
    { icon: 'hourglass', label: 'Esperando', v: s.waiting, color: '#ffd84a' },
    { icon: 'bus', label: 'En transporte', v: s.riding, color: '#22d3ee' },
    { icon: 'walk', label: 'Caminando', v: s.walking, color: WALK_COLOR },
    { icon: 'flag', label: 'Hasta terminar de usar transportes', v: s.untilLastRide, color: '#2f8bff' },
  ]
  return (
    <section className="panel space-y-4 p-5">
      <h2 className="label flex items-center gap-2 text-neon"><Icon name="clock" size={14} /> Resumen del viaje</h2>
      <div className="flex h-4 overflow-hidden rounded-full bg-white/5">
        {[rows[0], rows[1], rows[2]].map((r) => (
          <div key={r.label} style={{ width: `${(r.v / s.total) * 100}%`, background: r.color, boxShadow: `0 0 10px ${r.color}88` }} title={`${r.label}: ${r.v} min`} />
        ))}
      </div>
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-3 text-sm">
            <Icon name={r.icon} size={18} style={{ color: r.color }} />
            <span className="flex-1 text-mute">{r.label}</span>
            <span className="font-display font-bold tabular-nums">{r.v} min</span>
          </li>
        ))}
        <li className="flex items-center gap-3 border-t border-neon/20 pt-3">
          <Icon name="home" size={20} style={{ color: HOME }} />
          <span className="flex-1 font-semibold">Total hasta el destino</span>
          <span className="glow font-display text-xl font-black tabular-nums" style={{ color: HOME }}>{s.total} min</span>
        </li>
      </ul>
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
        : `${fmtTime(l.board)} sube a ${net.lines.get(l.line)!.name} en ${name(l.from)} baja en ${name(l.to)} a las ${fmtTime(l.alight)}`,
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
  return (
    <p className="mt-4 flex items-start gap-2.5 rounded-xl border border-neon/30 bg-neon/5 px-3 py-2.5 text-sm text-ink">
      <Icon name="sparkle" size={18} className="mt-0.5 shrink-0 text-neon" /> {text}
    </p>
  )
}

function ShareReport() {
  const url = `${location.href.split('#')[0]}#/reportar`
  return (
    <section className="panel flex items-center gap-4 p-4">
      <div className="rounded-xl bg-white p-2 shadow-[0_0_22px_rgba(34,211,238,.45)]">
        <QRCodeSVG value={url} size={92} />
      </div>
      <div className="text-sm">
        <p className="mb-1 flex items-center gap-2 font-display text-sm font-bold tracking-wide text-neon">
          <Icon name="users" size={18} /> ¿VAS EN UN TRANSPORTE LLENO?
        </p>
        <p className="text-mute">Escanea y repórtalo: el itinerario se recalcula en todos los celulares al instante.</p>
      </div>
    </section>
  )
}

function Alternatives({ net, base, alts }: { net: Network; base: Plan; alts: Plan[] }) {
  return (
    <section className="space-y-3">
      <h2 className="label flex items-center gap-2" style={{ color: GHOST }}>
        <Icon name="swap" size={14} /> Otras rutas posibles (no las tomas)
      </h2>
      {alts.map((a, i) => {
        const delay = a.sim.arrival - base.sim.arrival
        const rides = a.sim.legs.flatMap((l) => (l.kind === 'ride' ? [net.lines.get(l.line)!] : []))
        return (
          <div key={i} className="rounded-2xl border border-dashed p-4"
            style={{ borderColor: `${GHOST}77`, background: `${GHOST}0f` }}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {rides.map((l, j) => (
                  <span key={j} className="flex items-center gap-2">
                    {j > 0 && <Icon name="arrow" size={12} className="text-mute" />}
                    <LineBadge mode={l.mode} color={l.color} label={l.name} size="sm" />
                  </span>
                ))}
              </div>
              <span className="font-display text-xl font-bold tabular-nums" style={{ color: GHOST }}>{fmtTime(a.sim.arrival)}</span>
            </div>
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-mute">
              <span style={{ color: GHOST }} className="font-semibold">
                {delay > 0 ? `+${delay} min más tarde` : `${Math.abs(delay)} min antes`}
              </span>
              <span>{a.summary.walking} min caminando</span>
              <span>{a.summary.waiting} min esperando</span>
              {a.crowdedMinutes > 0 ? (
                <span className="flex items-center gap-1 text-stop"><Icon name="users" size={14} /> {a.crowdedMinutes} min en transporte lleno</span>
              ) : (
                <span className="flex items-center gap-1 text-go"><Icon name="check" size={14} /> sin transporte lleno</span>
              )}
            </p>
          </div>
        )
      })}
    </section>
  )
}
