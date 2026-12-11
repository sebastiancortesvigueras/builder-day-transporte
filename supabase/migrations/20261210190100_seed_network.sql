-- Red de ejemplo SIMULADA: 3 líneas, 12 paradas, 3 transbordos a pie.

insert into public.lines (id, name, mode, color, headway_min, offset_min, capacity) values
  ('L1', 'Línea 1 (BRT)', 'brt',   '#e11d48', 6, 5, 120),
  ('M2', 'Línea 2 (Metro)', 'metro', '#2563eb', 6, 5, 300),
  ('R3', 'Ruta 3 (camión)', 'bus',   '#16a34a', 15, 6, 60);

insert into public.stops (id, name, line_id, lat, lng) values
  ('L1-norte',  'Norte',       'L1', 19.4900, -99.1400),
  ('L1-centro', 'Centro',      'L1', 19.4600, -99.1400),
  ('L1-plaza',  'Plaza',       'L1', 19.4350, -99.1400),
  ('L1-sur',    'Sur',         'L1', 19.4000, -99.1400),
  ('M2-uni',    'Universidad', 'M2', 19.4350, -99.1900),
  ('M2-plaza',  'Plaza',       'M2', 19.4350, -99.1400),
  ('M2-mercado','Mercado',     'M2', 19.4350, -99.1000),
  ('M2-estadio','Estadio',     'M2', 19.4350, -99.0700),
  ('R3-mercado','Mercado',     'R3', 19.4350, -99.1000),
  ('R3-colonia','Colonia',     'R3', 19.4200, -99.0900),
  ('R3-parque', 'Parque',      'R3', 19.4000, -99.1000),
  ('R3-destino','Destino',     'R3', 19.3800, -99.1100);

insert into public.line_stops (line_id, stop_id, seq, min_from_prev) values
  ('L1','L1-norte',1,0), ('L1','L1-centro',2,6), ('L1','L1-plaza',3,6), ('L1','L1-sur',4,6),
  ('M2','M2-uni',1,0), ('M2','M2-plaza',2,6), ('M2','M2-mercado',3,9), ('M2','M2-estadio',4,7),
  ('R3','R3-mercado',1,0), ('R3','R3-colonia',2,6), ('R3','R3-parque',3,5), ('R3','R3-destino',4,8);

-- Transbordos a pie (en ambos sentidos).
insert into public.walk_links (from_stop, to_stop, minutes) values
  ('L1-plaza','M2-plaza',3),   ('M2-plaza','L1-plaza',3),
  ('M2-mercado','R3-mercado',4), ('R3-mercado','M2-mercado',4),
  ('L1-sur','R3-parque',6),    ('R3-parque','L1-sur',6);

-- Ocupación base simulada entre las 6:00 y las 10:00, con un patrón repetible.
insert into public.occupancy_baseline (line_id, dep_min, pct)
select l.id, d, 25 + ((d * 7 + length(l.id) * 13) % 45)
from public.lines l,
     lateral generate_series(360, 600) d
where d % l.headway_min = l.offset_min;

-- Casos de la demo: el Metro de las 7:23 en Plaza (sale 7:17 de Universidad) va al 90%
-- y el siguiente al 45%.
update public.occupancy_baseline set pct = 90 where line_id = 'M2' and dep_min = 437;
update public.occupancy_baseline set pct = 45 where line_id = 'M2' and dep_min = 443;
