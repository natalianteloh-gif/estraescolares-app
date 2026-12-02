-- Datos de ejemplo para probar la app (fechas relativas a hoy)

insert into public.actividad_extra (nombre, horario, lugar) values
  ('Fútbol',   'Lunes y miércoles 16:30', 'Pista polideportiva'),
  ('Robótica', 'Martes 16:30',            'Aula de informática'),
  ('Teatro',   'Jueves 17:00',            'Salón de actos');

insert into public.monitor (dni, nombre, telefono, horario, email) values
  ('11111111A', 'Laura Gómez', '600111222', 'Lunes a jueves, tardes', 'monitora@extraescolares.demo'),
  ('22222222B', 'Carlos Ruiz', '600333444', 'Martes, tardes',         'carlos@extraescolares.demo');

insert into public.imparte (dni_monitor, actividad) values
  ('11111111A', 'Fútbol'), ('11111111A', 'Teatro'), ('22222222B', 'Robótica'), ('11111111A', 'Robótica');

insert into public.tutor_legal (dni, nombre, telefono, email) values
  ('33333333C', 'Ana Martín',   '611222333', 'familia@extraescolares.demo'),
  ('44444444D', 'Javier López', '622333444', 'javier@extraescolares.demo');

insert into public.alumno (dni, nombre, fecha_nacimiento, curso, telefono, notas_medicas) values
  ('55555555E', 'Lucía Martín', '2015-03-12', '4º Primaria', null, 'Alergia a los frutos secos'),
  ('66666666F', 'Pablo Martín', '2017-09-02', '2º Primaria', null, null),
  ('77777777G', 'Marta López',  '2014-06-20', '5º Primaria', null, 'Asma: lleva inhalador');

insert into public.tutor_alumno (dni_tutor, dni_alumno) values
  ('33333333C', '55555555E'), ('33333333C', '66666666F'), ('44444444D', '77777777G');

insert into public.inscripcion (dni_alumno, actividad) values
  ('55555555E', 'Fútbol'), ('55555555E', 'Robótica'),
  ('66666666F', 'Fútbol'), ('66666666F', 'Teatro'),
  ('77777777G', 'Robótica'), ('77777777G', 'Teatro'), ('77777777G', 'Fútbol');

-- Sesiones: desde hace 2 semanas hasta dentro de 4 semanas
insert into public.sesion (actividad, fecha, hora)
select a.actividad, d::date, a.hora::time
from generate_series(current_date - 14, current_date + 28, interval '1 day') d
join (values ('Fútbol', 1, '16:30'), ('Fútbol', 3, '16:30'),
             ('Robótica', 2, '16:30'), ('Teatro', 4, '17:00')) as a(actividad, dow, hora)
  on extract(isodow from d) = a.dow;

-- Ejercicios de la próxima sesión de fútbol
insert into public.ejercicio (actividad, fecha, hora, nombre, duracion_min, nivel_dificultad, material, descripcion)
select s.actividad, s.fecha, s.hora, e.nombre, e.dur, e.niv, e.mat, e.descr
from (select * from public.sesion where actividad = 'Fútbol' and fecha >= current_date order by fecha limit 1) s
cross join (values
  ('Calentamiento', 10, 'Bajo',  'Conos',   'Carrera suave y movilidad articular'),
  ('Pases en triángulo', 20, 'Medio', 'Balones', 'Grupos de 3, pase y desplazamiento'),
  ('Partidillo', 25, 'Medio', 'Petos',   'Dos equipos, campo reducido')) as e(nombre, dur, niv, mat, descr);

-- Asistencia de las sesiones pasadas (todos vinieron salvo una falta justificada)
insert into public.asistencia (dni_alumno, actividad, fecha, hora, asistencia_prevista, asistencia_real, justificacion_falta)
select i.dni_alumno, s.actividad, s.fecha, s.hora, true,
       not (i.dni_alumno = '66666666F' and s.fecha = (select max(fecha) from public.sesion where actividad = 'Fútbol' and fecha < current_date)),
       case when i.dni_alumno = '66666666F' and s.fecha = (select max(fecha) from public.sesion where actividad = 'Fútbol' and fecha < current_date)
            then 'Estaba enfermo' end
from public.sesion s join public.inscripcion i on i.actividad = s.actividad
where s.fecha < current_date;

-- Una familia ya ha avisado de que su hijo faltará a la próxima sesión de teatro
insert into public.asistencia (dni_alumno, actividad, fecha, hora, asistencia_prevista, motivo_previo)
select '66666666F', actividad, fecha, hora, false, 'Cita con el pediatra'
from public.sesion where actividad = 'Teatro' and fecha >= current_date order by fecha limit 1;

-- Un aviso enviado a las familias de fútbol
insert into public.aviso (fecha_hora, dni_monitor, asunto) values
  (date_trunc('minute', now()) - interval '1 day', '11111111A',
   'Recordad traer ropa deportiva y una botella de agua. ¡El viernes hay foto de grupo!');
insert into public.recibe (fecha_hora, dni_monitor, dni_tutor, leido)
select fecha_hora, dni_monitor, t.dni, t.dni = '44444444D'
from public.aviso, (values ('33333333C'), ('44444444D')) as t(dni);
