-- =====================================================================
-- Perfiles y permisos
--   * Monitor/a  -> su email está en public.monitor     -> acceso completo
--   * Familia    -> su email está en public.tutor_legal -> solo sus hijos
-- Las funciones auxiliares viven en el esquema "private" (no expuesto por la API).
-- =====================================================================

create schema if not exists private;
grant usage on schema private to authenticated;

create or replace function private.mi_email() returns text
language sql stable security definer set search_path = ''
as $$ select lower(coalesce(auth.jwt() ->> 'email', '')) $$;

create or replace function private.es_monitor() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.monitor m where lower(m.email) = private.mi_email()) $$;

create or replace function private.mi_dni_tutor() returns text
language sql stable security definer set search_path = ''
as $$ select t.dni from public.tutor_legal t where lower(t.email) = private.mi_email() limit 1 $$;

create or replace function private.mis_alumnos() returns text[]
language sql stable security definer set search_path = ''
as $$ select coalesce(array_agg(ta.dni_alumno::text), '{}') from public.tutor_alumno ta
      where ta.dni_tutor = private.mi_dni_tutor() $$;

revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

-- Perfil del usuario conectado (lo usa la app para saber qué pantallas mostrar)
create or replace function public.mi_perfil() returns json
language sql stable security invoker set search_path = ''
as $$
  select coalesce(
    (select json_build_object('rol', 'monitor', 'dni', m.dni, 'nombre', m.nombre)
       from public.monitor m where lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', '')) limit 1),
    (select json_build_object('rol', 'familia', 'dni', t.dni, 'nombre', t.nombre)
       from public.tutor_legal t where lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', '')) limit 1),
    json_build_object('rol', 'ninguno')
  )
$$;
revoke execute on function public.mi_perfil() from public, anon;
grant execute on function public.mi_perfil() to authenticated;

-- ---------- Sustituir las políticas genéricas ----------
do $$
declare t text;
begin
  foreach t in array array['monitor','tutor_legal','alumno','actividad_extra','aviso','sesion',
                           'ejercicio','recibe','tutor_alumno','inscripcion','imparte','asistencia'] loop
    execute format('drop policy if exists %I on public.%I', t || '_autenticados', t);
  end loop;
end $$;

-- Tablas que todos los usuarios conectados pueden leer y solo el monitor modifica
do $$
declare t text;
begin
  foreach t in array array['monitor','actividad_extra','sesion','ejercicio','imparte'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select auth.uid()) is not null)', t || '_leer', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.es_monitor()))', t || '_crear', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.es_monitor())) with check ((select private.es_monitor()))', t || '_editar', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select private.es_monitor()))', t || '_borrar', t);
  end loop;
end $$;

-- Tablas de solo monitor para escribir, con lectura limitada para las familias
do $$
declare t text;
begin
  foreach t in array array['tutor_legal','alumno','tutor_alumno','inscripcion','aviso'] loop
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.es_monitor()))', t || '_crear', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.es_monitor())) with check ((select private.es_monitor()))', t || '_editar', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select private.es_monitor()))', t || '_borrar', t);
  end loop;
end $$;

create policy tutor_legal_leer on public.tutor_legal for select to authenticated
  using ((select private.es_monitor()) or dni = (select private.mi_dni_tutor()));
create policy alumno_leer on public.alumno for select to authenticated
  using ((select private.es_monitor()) or dni = any (coalesce((select private.mis_alumnos()), '{}'::text[])));
create policy tutor_alumno_leer on public.tutor_alumno for select to authenticated
  using ((select private.es_monitor()) or dni_tutor = (select private.mi_dni_tutor()));
create policy inscripcion_leer on public.inscripcion for select to authenticated
  using ((select private.es_monitor()) or dni_alumno = any (coalesce((select private.mis_alumnos()), '{}'::text[])));
create policy aviso_leer on public.aviso for select to authenticated
  using ((select private.es_monitor()) or exists (
    select 1 from public.recibe r
     where r.fecha_hora = aviso.fecha_hora and r.dni_monitor = aviso.dni_monitor
       and r.dni_tutor = (select private.mi_dni_tutor())));

-- recibe: la familia ve sus avisos y puede marcarlos como leídos
create policy recibe_leer on public.recibe for select to authenticated
  using ((select private.es_monitor()) or dni_tutor = (select private.mi_dni_tutor()));
create policy recibe_crear on public.recibe for insert to authenticated
  with check ((select private.es_monitor()));
create policy recibe_editar on public.recibe for update to authenticated
  using ((select private.es_monitor()) or dni_tutor = (select private.mi_dni_tutor()))
  with check ((select private.es_monitor()) or dni_tutor = (select private.mi_dni_tutor()));
create policy recibe_borrar on public.recibe for delete to authenticated
  using ((select private.es_monitor()));

-- asistencia: la familia avisa de faltas de sus hijos; el monitor pasa lista
create policy asistencia_leer on public.asistencia for select to authenticated
  using ((select private.es_monitor()) or dni_alumno = any (coalesce((select private.mis_alumnos()), '{}'::text[])));
create policy asistencia_crear on public.asistencia for insert to authenticated
  with check ((select private.es_monitor()) or dni_alumno = any (coalesce((select private.mis_alumnos()), '{}'::text[])));
create policy asistencia_editar on public.asistencia for update to authenticated
  using ((select private.es_monitor()) or dni_alumno = any (coalesce((select private.mis_alumnos()), '{}'::text[])))
  with check ((select private.es_monitor()) or dni_alumno = any (coalesce((select private.mis_alumnos()), '{}'::text[])));
create policy asistencia_borrar on public.asistencia for delete to authenticated
  using ((select private.es_monitor()));

-- Las familias no pueden tocar la asistencia real ni la justificación (son del monitor)
create or replace function private.proteger_asistencia() returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- auth.uid() es null cuando se ejecuta desde el panel de Supabase (administración)
  if auth.uid() is not null and not private.es_monitor() then
    if tg_op = 'INSERT' then
      new.asistencia_real := null;
      new.justificacion_falta := null;
    else
      new.asistencia_real := old.asistencia_real;
      new.justificacion_falta := old.justificacion_falta;
    end if;
  end if;
  return new;
end $$;

create trigger proteger_asistencia
  before insert or update on public.asistencia
  for each row execute function private.proteger_asistencia();
