-- Estado de cada sesión
alter table public.sesion add column estado text not null default 'programada'
  check (estado in ('programada', 'realizada', 'cancelada'));
update public.sesion s set estado = 'realizada'
 where exists (select 1 from public.asistencia a
                where a.actividad = s.actividad and a.fecha = s.fecha and a.hora = s.hora
                  and a.asistencia_real is not null);

-- Plantillas de sesión (por actividad)
create table public.plantilla_sesion (
  actividad  text not null references public.actividad_extra(nombre) on update cascade on delete cascade,
  nombre     text not null,
  objetivos  text,
  ejercicios jsonb not null default '[]'::jsonb,
  creada     timestamptz not null default now(),
  primary key (actividad, nombre)
);
alter table public.plantilla_sesion enable row level security;
create policy plantilla_sesion_leer on public.plantilla_sesion for select to authenticated
  using ((select private.es_monitor()));
create policy plantilla_sesion_crear on public.plantilla_sesion for insert to authenticated
  with check ((select private.es_monitor()));
create policy plantilla_sesion_editar on public.plantilla_sesion for update to authenticated
  using ((select private.es_monitor())) with check ((select private.es_monitor()));
create policy plantilla_sesion_borrar on public.plantilla_sesion for delete to authenticated
  using ((select private.es_monitor()));
