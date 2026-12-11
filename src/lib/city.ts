import { useEffect, useState } from 'react'
import type { Bounds } from './geo'

// Ciudad de fondo estilo Tron: calles y avenidas con brillo, un río con puentes, parques y edificios
// con volumen. Se dibuja una sola vez en un canvas (determinista) y se usa como imagen del mapa.

export type City = { href: string; x: number; y: number; w: number; h: number }

const PAD = 520 // unidades (100 = 1 km) alrededor de la red
const PITCH = 46 // tamaño de manzana
const GAP = 9 // ancho de calle

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function draw(b: Bounds): HTMLCanvasElement {
  const x = b.x0 - PAD
  const y = b.y0 - PAD
  const w = b.x1 - b.x0 + PAD * 2
  const h = b.y1 - b.y0 + PAD * 2
  const px = Math.min(3000 / w, 3000 / h)
  const cv = document.createElement('canvas')
  cv.width = Math.round(w * px)
  cv.height = Math.round(h * px)
  const g = cv.getContext('2d')!
  const X = (ux: number) => (ux - x) * px
  const Y = (uy: number) => (uy - y) * px
  const S = (n: number) => n * px
  const rnd = mulberry32(20261210)
  const cx0 = (b.x0 + b.x1) / 2
  const cy0 = (b.y0 + b.y1) / 2

  g.fillStyle = '#020611'
  g.fillRect(0, 0, cv.width, cv.height)

  // Río al sur, con la orilla brillante.
  const riverY = (ux: number) => b.y1 + 250 + Math.sin(ux * 0.006) * 55
  const RIVER_HALF = 40
  g.beginPath()
  for (let ux = x; ux <= x + w; ux += 12) g.lineTo(X(ux), Y(riverY(ux) - RIVER_HALF))
  for (let ux = x + w; ux >= x; ux -= 12) g.lineTo(X(ux), Y(riverY(ux) + RIVER_HALF))
  g.closePath()
  const rg = g.createLinearGradient(0, Y(b.y1 + 250), 0, Y(b.y1 + 420))
  rg.addColorStop(0, '#04223f')
  rg.addColorStop(1, '#021226')
  g.fillStyle = rg
  g.fill()

  // Manzanas: parques y edificios.
  const cols = Math.ceil(w / PITCH)
  const rows = Math.ceil(h / PITCH)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const bx = x + i * PITCH + GAP / 2
      const by = y + j * PITCH + GAP / 2
      const size = PITCH - GAP
      const mx = bx + size / 2
      const my = by + size / 2
      if (Math.abs(my - riverY(mx)) < RIVER_HALF + 14) continue
      const d = Math.min(1, Math.hypot(mx - cx0, my - cy0) / (w * 0.5))

      if (rnd() < 0.045) {
        g.fillStyle = 'rgba(16, 96, 74, 0.30)'
        g.strokeStyle = 'rgba(44, 255, 138, 0.28)'
        g.lineWidth = 1
        g.fillRect(X(bx), Y(by), S(size), S(size))
        g.strokeRect(X(bx), Y(by), S(size), S(size))
        g.fillStyle = 'rgba(44, 255, 138, 0.35)'
        for (let k = 0; k < 7; k++) {
          g.beginPath()
          g.arc(X(bx + 4 + rnd() * (size - 8)), Y(by + 4 + rnd() * (size - 8)), S(1.1), 0, Math.PI * 2)
          g.fill()
        }
        continue
      }

      // Contorno de la manzana: las calles se leen como canales oscuros entre bordes brillantes.
      g.strokeStyle = 'rgba(34, 211, 238, 0.2)'
      g.lineWidth = 1
      g.strokeRect(X(bx), Y(by), S(size), S(size))

      const n = rnd() < 0.18 ? 3 : 2
      const lot = size / n
      for (let lj = 0; lj < n; lj++) {
        for (let li = 0; li < n; li++) {
          if (rnd() < 0.05) continue
          const inset = 1.2 + rnd() * 1.6
          const lx = bx + li * lot + inset
          const ly = by + lj * lot + inset
          const lw = lot - inset * 2
          const tall = rnd() < 0.08 + 0.4 * (1 - d)
          if (!tall) {
            g.fillStyle = '#071328'
            g.strokeStyle = 'rgba(60, 175, 225, 0.2)'
            g.lineWidth = 0.7
            g.fillRect(X(lx), Y(ly), S(lw), S(lw))
            g.strokeRect(X(lx), Y(ly), S(lw), S(lw))
            continue
          }
          // Edificio alto: caras laterales oscuras y azotea clara, desplazada hacia arriba-izquierda.
          const H = 8 + rnd() * 30 * (1 - d * 0.5)
          const dx = -H * 0.26
          const dy = -H * 0.5
          g.fillStyle = '#060e20'
          g.beginPath()
          g.moveTo(X(lx), Y(ly + lw)); g.lineTo(X(lx + lw), Y(ly + lw))
          g.lineTo(X(lx + lw + dx), Y(ly + lw + dy)); g.lineTo(X(lx + dx), Y(ly + lw + dy))
          g.closePath(); g.fill()
          g.fillStyle = '#091a36'
          g.beginPath()
          g.moveTo(X(lx + lw), Y(ly)); g.lineTo(X(lx + lw), Y(ly + lw))
          g.lineTo(X(lx + lw + dx), Y(ly + lw + dy)); g.lineTo(X(lx + lw + dx), Y(ly + dy))
          g.closePath(); g.fill()
          g.strokeStyle = 'rgba(70, 190, 245, 0.28)'
          g.lineWidth = 0.7
          g.stroke()
          g.fillStyle = '#0d2347'
          g.fillRect(X(lx + dx), Y(ly + dy), S(lw), S(lw))
          g.strokeStyle = `rgba(90, 215, 255, ${0.35 + 0.35 * (1 - d)})`
          g.lineWidth = 0.9
          g.strokeRect(X(lx + dx), Y(ly + dy), S(lw), S(lw))
        }
      }
    }
  }

  // Avenida diagonal: franja oscura con bordes brillantes.
  const dA = { x1: x, y1: y + h * 0.12, x2: x + w, y2: y + h * 0.52 }
  g.save()
  g.lineCap = 'butt'
  g.strokeStyle = '#020611'
  g.lineWidth = S(11)
  g.beginPath(); g.moveTo(X(dA.x1), Y(dA.y1)); g.lineTo(X(dA.x2), Y(dA.y2)); g.stroke()
  g.shadowColor = '#22d3ee'; g.shadowBlur = S(5)
  g.strokeStyle = 'rgba(34, 211, 238, 0.5)'
  g.lineWidth = 1.4
  for (const off of [-5.5, 5.5]) {
    g.beginPath(); g.moveTo(X(dA.x1), Y(dA.y1 + off)); g.lineTo(X(dA.x2), Y(dA.y2 + off)); g.stroke()
  }
  g.restore()

  // Calles y avenidas (cada 4 manzanas) con brillo.
  g.save()
  for (let i = 0; i <= cols; i++) {
    const ux = x + i * PITCH
    const avenue = i % 3 === 0
    g.strokeStyle = avenue ? 'rgba(34, 211, 238, 0.42)' : 'rgba(34, 211, 238, 0)'
    g.lineWidth = avenue ? 2.2 : 0.9
    g.shadowColor = '#22d3ee'; g.shadowBlur = avenue ? S(4) : 0
    g.beginPath(); g.moveTo(X(ux), 0); g.lineTo(X(ux), cv.height); g.stroke()
  }
  for (let j = 0; j <= rows; j++) {
    const uy = y + j * PITCH
    const avenue = j % 3 === 0
    g.strokeStyle = avenue ? 'rgba(34, 211, 238, 0.42)' : 'rgba(34, 211, 238, 0)'
    g.lineWidth = avenue ? 2.2 : 0.9
    g.shadowColor = '#22d3ee'; g.shadowBlur = avenue ? S(4) : 0
    g.beginPath(); g.moveTo(0, Y(uy)); g.lineTo(cv.width, Y(uy)); g.stroke()
  }
  g.restore()

  // Orilla del río encima de las calles (los puentes quedan debajo de las avenidas ya trazadas).
  g.save()
  g.shadowColor = '#22d3ee'; g.shadowBlur = S(6)
  g.strokeStyle = 'rgba(34, 211, 238, 0.55)'
  g.lineWidth = 1.5
  for (const sgn of [-1, 1]) {
    g.beginPath()
    for (let ux = x; ux <= x + w; ux += 12) g.lineTo(X(ux), Y(riverY(ux) + sgn * RIVER_HALF))
    g.stroke()
  }
  g.restore()

  // Viñeta: la ciudad se desvanece hacia el borde.
  const vg = g.createRadialGradient(cv.width / 2, cv.height / 2, cv.width * 0.28, cv.width / 2, cv.height / 2, cv.width * 0.72)
  vg.addColorStop(0, 'rgba(2, 6, 17, 0)')
  vg.addColorStop(1, 'rgba(2, 6, 17, 0.97)')
  g.fillStyle = vg
  g.fillRect(0, 0, cv.width, cv.height)
  return cv
}

const cache = new Map<string, Promise<City>>()

export function makeCity(b: Bounds): Promise<City> {
  const key = [b.x0, b.x1, b.y0, b.y1].map(Math.round).join(',')
  let p = cache.get(key)
  if (!p) {
    p = new Promise<City>((resolve, reject) => {
      // Se dibuja fuera del primer pintado para no congelar la pantalla de carga.
      setTimeout(() => {
        const cv = draw(b)
        cv.toBlob((blob) => {
          if (!blob) return reject(new Error('canvas'))
          resolve({
            href: URL.createObjectURL(blob),
            x: b.x0 - PAD, y: b.y0 - PAD, w: b.x1 - b.x0 + PAD * 2, h: b.y1 - b.y0 + PAD * 2,
          })
        }, 'image/png')
      }, 30)
    })
    cache.set(key, p)
  }
  return p
}

export function useCity(bounds: Bounds | undefined) {
  const [city, setCity] = useState<City>()
  const key = bounds ? [bounds.x0, bounds.x1, bounds.y0, bounds.y1].join(',') : ''
  useEffect(() => {
    if (!bounds) return
    let live = true
    makeCity(bounds).then((c) => live && setCity(c)).catch(() => {})
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return city
}
