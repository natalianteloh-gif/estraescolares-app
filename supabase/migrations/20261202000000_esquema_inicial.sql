-- =====================================================================
-- Esquema de la app de actividades extraescolares
-- Generado a partir del modelo Entidad-Correspondencia (diagrama-er)
-- Pensado para Supabase (PostgreSQL). Ejecutar en SQL Editor o como migración.
-- Incluye RLS + índices en claves foráneas para que el Security/Performance
-- Advisor de Supabase no muestre avisos.
-- =====================================================================

-- ---------- ENTIDADES ----------

create table public.monitor (
  dni       varchar(9)  primary key,
  nombre    text        not null,
  telefono  varchar(15),
  horario   text,
  email     text
);

create table public.tutor_legal (
  dni       varchar(9)  primary key,
  nombre    text        not null,
  telefono  varchar(15),
  email     text
);

create table public.alumno (
  dni               varchar(9) primary key,
  nombre            text       not null,
  fecha_nacimiento  date,
  curso             text,
  telefono          varchar(15),
  notas_medicas     text
);

create table public.actividad_extra (
  nombre   text primary key,
  horario  text,
  lugar    text
);

-- AVISO: lo envía un monitor (envía 1:N)
create table public.aviso (
  fecha_hora   timestamptz not null,
  dni_monitor  varchar(9)  not null references public.monitor(dni) on update cascade,
  asunto       text        not null,
  primary key (fecha_hora, dni_monitor)
);

-- SESIÓN: pertenece a una actividad extraescolar (tiene 1:N)
create table public.sesion (
  actividad             text not null references public.actividad_extra(nombre) on update cascade on delete cascade,
  fecha                 date not null,
  hora                  time not null,
  representacion_grafica text,
  primary key (actividad, fecha, hora)
);

-- EJERCICIO/TAREA: incluido en una sesión (incluye 1:N)
create table public.ejercicio (
  actividad          text not null,
  fecha              date not null,
  hora               time not null,
  nombre             text not null,
  duracion_min       integer check (duracion_min > 0),
  nivel_dificultad   text,
  material           text,
  descripcion        text,
  primary key (actividad, fecha, hora, nombre),
  foreign key (actividad, fecha, hora)
    references public.sesion(actividad, fecha, hora) on update cascade on delete cascade
);

-- ---------- CORRESPONDENCIAS N:M ----------

-- recibe (AVISO M : N TUTOR LEGAL)
create table public.recibe (
  fecha_hora   timestamptz not null,
  dni_monitor  varchar(9)  not null,
  dni_tutor    varchar(9)  not null references public.tutor_legal(dni) on update cascade on delete cascade,
  leido        boolean     not null default false,
  primary key (fecha_hora, dni_monitor, dni_tutor),
  foreign key (fecha_hora, dni_monitor)
    references public.aviso(fecha_hora, dni_monitor) on update cascade on delete cascade
);

-- tiene (TUTOR LEGAL N : M ALUMNO)
create table public.tutor_alumno (
  dni_tutor   varchar(9) not null references public.tutor_legal(dni) on update cascade on delete cascade,
  dni_alumno  varchar(9) not null references public.alumno(dni)      on update cascade on delete cascade,
  primary key (dni_tutor, dni_alumno)
);

-- se inscribe (ALUMNO M : N ACTI. EXTRA)
create table public.inscripcion (
  dni_alumno  varchar(9) not null references public.alumno(dni)             on update cascade on delete cascade,
  actividad   text       not null references public.actividad_extra(nombre) on update cascade on delete cascade,
  primary key (dni_alumno, actividad)
);

-- imparte (MONITOR M : N ACTI. EXTRA)
create table public.imparte (
  dni_monitor  varchar(9) not null references public.monitor(dni)             on update cascade on delete cascade,
  actividad    text       not null references public.actividad_extra(nombre) on update cascade on delete cascade,
  primary key (dni_monitor, actividad)
);

-- asiste (ALUMNO N : M SESIÓN)
create table public.asistencia (
  dni_alumno           varchar(9) not null references public.alumno(dni) on update cascade on delete cascade,
  actividad            text       not null,
  fecha                date       not null,
  hora                 time       not null,
  asistencia_prevista  boolean    not null default true,
  motivo_previo        text,       -- lo rellenan los padres
  asistencia_real      boolean,
  justificacion_falta  text,       -- lo rellena el monitor
  primary key (dni_alumno, actividad, fecha, hora),
  foreign key (actividad, fecha, hora)
    references public.sesion(actividad, fecha, hora) on update cascade on delete cascade
);

-- ---------- ÍNDICES EN CLAVES FORÁNEAS ----------
-- (las FK que no son prefijo de la PK; evita el aviso "unindexed foreign keys")
create index aviso_dni_monitor_idx      on public.aviso (dni_monitor);
create index recibe_dni_tutor_idx       on public.recibe (dni_tutor);
create index tutor_alumno_alumno_idx    on public.tutor_alumno (dni_alumno);
create index inscripcion_actividad_idx  on public.inscripcion (actividad);
create index imparte_actividad_idx      on public.imparte (actividad);
create index asistencia_sesion_idx      on public.asistencia (actividad, fecha, hora);

-- ---------- SEGURIDAD (RLS) ----------
-- Todas las tablas con RLS activado y una única política por tabla:
-- solo usuarios autenticados pueden leer y escribir.
do $$
declare t text;
begin
  foreach t in array array[
    'monitor','tutor_legal','alumno','actividad_extra','aviso','sesion',
    'ejercicio','recibe','tutor_alumno','inscripcion','imparte','asistencia'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "%s_autenticados" on public.%I for all to authenticated
         using ((select auth.uid()) is not null)
         with check ((select auth.uid()) is not null)', t, t);
  end loop;
end $$;
