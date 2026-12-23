-- Objetivos de cada sesión (uno por línea)
alter table public.sesion add column objetivos text;
comment on column public.sesion.objetivos is 'Objetivos de la sesión, uno por línea';
