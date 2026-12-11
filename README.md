# Transporte inteligente CDMX — Supabase × Claude Builder Day

App que planea viajes combinados (BRT, Metro, camión y caminata) y responde tres cosas juntas:

1. **A qué hora llegas** (con margen ±3 min).
2. **Qué pasa si pierdes cada transporte** (semáforo verde ≤4 min, amarillo 5–9, rojo ≥10).
3. **Qué tan lleno viene cada uno**, y si conviene dejar pasar uno lleno.

> **Datos simulados:** la red (3 líneas, 12 paradas), los horarios y la ocupación base son de ejemplo.
> Los reportes de ocupación de la gente sí son reales y se reflejan en vivo.

## Cómo funciona

- `src/lib/planner.ts`: motor puro (enumera caminos, simula horarios, calcula escenarios). Tests en `planner.test.ts`.
- Supabase: Postgres (red, horarios, ocupación) con RLS, Realtime para los reportes y Auth anónima para reportar sin cuenta.
- `supabase/migrations/`: esquema, datos de ejemplo y ajuste de la demo.

## Correrlo

```bash
cp .env.example .env   # pon la URL y la llave publishable de tu proyecto
npm install
npm run dev
npx vitest run
```

Se despliega solo a GitHub Pages con cada push a `main`.
