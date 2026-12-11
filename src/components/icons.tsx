import type { CSSProperties } from 'react'

// Íconos de trazo simple (24×24). Los mismos paths se usan en HTML y dentro del mapa SVG.
export const ICON_PATHS = {
  work: 'M3 8h18v11H3z M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2 M3 13h18',
  home: 'M3 11l9-7 9 7 M5 10v10h5v-6h4v6h5V10',
  bus: 'M5 4h14a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z M4 11h16 M7 20v-3 M17 20v-3 M8 14.5h.01 M16 14.5h.01',
  metro:
    'M7 3h10a2 2 0 0 1 2 2v10a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2z M5 11h14 M9 18l-2 3 M15 18l2 3 M9 14.5h.01 M15 14.5h.01',
  brt: 'M3 5h18v11H3z M3 10h18 M8 5v5 M16 5v5 M7 19h.01 M17 19h.01 M5 16v3 M19 16v3',
  walk: 'M13 4.5a1.5 1.5 0 1 0 .01 0 M12.5 8l-2.5 4.5 3 2.5-1 6 M10 12.5l-3 1.5 M13 10l3 2.5 2 .5 M13 15l3 2 .5 4',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M12 7v5l3 2',
  hourglass: 'M6 3h12 M6 21h12 M7 3c0 5 5 6 5 9s-5 4-5 9 M17 3c0 5-5 6-5 9s5 4 5 9',
  flag: 'M5 21V4 M5 4h11l-2 4 2 4H5',
  users:
    'M16 20v-1a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v1 M10 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7 M20 20v-1a4 4 0 0 0-3-3.8 M15 4.2a3.5 3.5 0 0 1 0 6.6',
  user: 'M18 20v-1a4 4 0 0 0-4-4h-4a4 4 0 0 0-4 4v1 M12 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  comfort:
    'M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3 M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3z M6 18v2 M18 18v2',
  alert: 'M12 3l10 18H2z M12 10v5 M12 18h.01',
  sparkle: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
  qr: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h2v2h-2z M18 14h2v2 M14 18h2 M18 18h2v2',
  pin: 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z M12 12a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5',
  swap: 'M7 7h11l-3-3 M17 17H6l3 3',
  arrow: 'M5 12h14 M13 6l6 6-6 6',
  check: 'M5 13l4 4L19 7',
  play: 'M7 4l13 8-13 8z',
} as const

export type IconName = keyof typeof ICON_PATHS

export function Icon({
  name, size = 20, className, style, strokeWidth = 1.8,
}: { name: IconName; size?: number; className?: string; style?: CSSProperties; strokeWidth?: number }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
      className={className} style={style} aria-hidden
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  )
}

/** Nombre claro del tipo de transporte, para quien nunca ha usado la línea. */
export const MODE_NAME: Record<string, string> = { metro: 'Metro', brt: 'BRT', bus: 'Camión' }
export const MODE_HINT: Record<string, string> = {
  metro: 'tren',
  brt: 'autobús de carril exclusivo',
  bus: 'camión urbano',
}
export const modeName = (mode: string) => MODE_NAME[mode] ?? mode
/** "Línea 2 (Metro)" -> "Línea 2" */
export const shortLine = (name: string) => name.replace(/\s*\(.*\)\s*$/, '')

export const modeIcon = (mode: string): IconName => (mode === 'metro' ? 'metro' : mode === 'brt' ? 'brt' : 'bus')

/** Insignia de una línea: ícono del tipo de transporte sobre su color neón. */
export function LineBadge({ mode, color, label, size = 'md' }: { mode: string; color: string; label: string; size?: 'sm' | 'md' }) {
  const s = size === 'sm' ? 22 : 30
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className="grid place-items-center rounded-full"
        style={{
          width: s, height: s, color: '#02060f', background: color,
          boxShadow: `0 0 14px ${color}aa, 0 0 2px ${color}`,
        }}
      >
        <Icon name={modeIcon(mode)} size={s * 0.62} strokeWidth={2.1} />
      </span>
      <span className="font-semibold" style={{ color }}>{label}</span>
    </span>
  )
}

export const SEVERITY_COLOR = { green: '#2cff8a', yellow: '#ffd84a', red: '#ff4d6d' } as const

export const occupancyColor = (pct: number) => (pct > 80 ? '#ff4d6d' : pct > 50 ? '#ffd84a' : '#2cff8a')
export const occupancyLabel = (pct: number) => (pct > 80 ? 'Lleno' : pct > 50 ? 'Algo lleno' : pct > 30 ? 'Normal' : 'Vacío')

/** Medidor de ocupación: 10 segmentos que se encienden según el porcentaje. */
export function OccupancyMeter({ pct, compact }: { pct: number; compact?: boolean }) {
  const lit = Math.round(pct / 10)
  const color = occupancyColor(pct)
  return (
    <span className="inline-flex items-center gap-2" title={`${pct}% de ocupación`}>
      <Icon name={pct > 50 ? 'users' : 'user'} size={compact ? 14 : 16} style={{ color }} />
      <span className="flex gap-[3px]">
        {Array.from({ length: 10 }, (_, i) => (
          <span
            key={i}
            className="h-3 w-1.5 rounded-[2px]"
            style={{
              background: i < lit ? color : 'rgba(127,163,192,.22)',
              boxShadow: i < lit ? `0 0 6px ${color}` : undefined,
            }}
          />
        ))}
      </span>
      <span className="text-xs font-semibold tabular-nums" style={{ color }}>
        {pct}%{compact ? '' : ` · ${occupancyLabel(pct)}`}
      </span>
    </span>
  )
}
