-- Red de transporte (datos SIMULADOS) y reportes de ocupación.
-- Los tiempos son minutos desde la medianoche (7:05 = 425).

create table public.lines (
  id text primary key,
  name text not null,
  mode text not null check (mode in ('brt', 'metro', 'bus')),
  color text not null,
  headway_min int not null check (headway_min > 0),
  offset_min int not null check (offset_min >= 0),
  capacity int not null default 100
);

create table public.stops (
  id text primary key,
  name text not null,
  line_id text not null references public.lines (id),
  lat double precision,
  lng double precision
);

create table public.line_stops (
  line_id text not null references public.lines (id),
  stop_id text not null references public.stops (id),
  seq int not null,
  min_from_prev int not null default 0,
  primary key (line_id, seq),
  unique (line_id, stop_id)
);

create table public.walk_links (
  from_stop text not null references public.stops (id),
  to_stop text not null references public.stops (id),
  minutes int not null check (minutes >= 0),
  primary key (from_stop, to_stop)
);

-- Ocupación base simulada por salida (minuto de salida en la primera parada).
create table public.occupancy_baseline (
  line_id text not null references public.lines (id),
  dep_min int not null,
  pct int not null check (pct between 0 and 100),
  primary key (line_id, dep_min)
);

create table public.occupancy_readings (
  id bigint generated always as identity primary key,
  line_id text not null references public.lines (id),
  dep_min int not null,
  level text not null check (level in ('vacio', 'normal', 'lleno')),
  source text not null default 'manual' check (source in ('manual', 'gps', 'sensor', 'camera')),
  confidence real not null default 1 check (confidence between 0 and 1),
  user_id uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

create index occupancy_readings_lookup on public.occupancy_readings (line_id, dep_min, created_at desc);

alter table public.lines enable row level security;
alter table public.stops enable row level security;
alter table public.line_stops enable row level security;
alter table public.walk_links enable row level security;
alter table public.occupancy_baseline enable row level security;
alter table public.occupancy_readings enable row level security;

create policy "lectura publica" on public.lines for select using (true);
create policy "lectura publica" on public.stops for select using (true);
create policy "lectura publica" on public.line_stops for select using (true);
create policy "lectura publica" on public.walk_links for select using (true);
create policy "lectura publica" on public.occupancy_baseline for select using (true);
create policy "lectura publica" on public.occupancy_readings for select using (true);

-- Reportar solo con sesión (anónima o no), solo reportes manuales y a nombre propio.
create policy "reportar ocupacion" on public.occupancy_readings
  for insert to authenticated
  with check (source = 'manual' and user_id = (select auth.uid()));

alter publication supabase_realtime add table public.occupancy_readings;
