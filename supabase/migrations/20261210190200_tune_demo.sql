-- Ajuste de la red simulada para que la demo tenga escenarios distintos:
-- el Metro pasa cada 4 min, la Ruta 3 cada 12, y el atajo por Sur es más lento
-- pero evita el Metro lleno.

update public.lines set headway_min = 4, offset_min = 1 where id = 'M2';
update public.lines set headway_min = 12, offset_min = 4 where id = 'R3';

update public.line_stops set min_from_prev = 5 where line_id = 'R3' and stop_id = 'R3-colonia';
update public.line_stops set min_from_prev = 4 where line_id = 'R3' and stop_id = 'R3-parque';
update public.line_stops set min_from_prev = 6 where line_id = 'R3' and stop_id = 'R3-destino';
update public.line_stops set min_from_prev = 28 where line_id = 'L1' and stop_id = 'L1-sur';

-- Ocupación base simulada (20 a 44 %), con el Metro de las 7:23 en Plaza lleno.
delete from public.occupancy_baseline;

insert into public.occupancy_baseline (line_id, dep_min, pct)
select l.id, d, 20 + ((d * 7 + length(l.id) * 13) % 25)
from public.lines l,
     lateral generate_series(360, 600) d
where d % l.headway_min = l.offset_min;

update public.occupancy_baseline set pct = 90 where line_id = 'M2' and dep_min = 437;
update public.occupancy_baseline set pct = 45 where line_id = 'M2' and dep_min = 441;
