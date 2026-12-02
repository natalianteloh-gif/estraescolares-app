# Extraescolares · App de actividades extraescolares

App móvil para organizar las actividades extraescolares de un centro:

- **Monitores/as**: agenda de sesiones, **pasar lista**, programar sesiones y ejercicios, y **enviar avisos** a las familias.
- **Familias**: ver las próximas sesiones de sus hijos, **avisar si van a faltar**, leer los avisos y consultar el historial de asistencia.

🔗 **App publicada:** https://extraescolares-app-beta.vercel.app

## Cómo está conectado

```
GitHub (este repositorio) ──push──▶ Vercel (publica la URL) ──▶ navegador / móvil
                                                                   │
                                                                   ▼
                                                    Supabase (base de datos + login)
```

| Pieza | Servicio | Qué hace |
|---|---|---|
| Código | GitHub | Este repositorio |
| Publicación | Vercel | Cada cambio en `main` se publica solo en la URL |
| Base de datos y acceso | Supabase (proyecto `extraescolares-app`) | Tablas del modelo E-C, login por email y permisos por perfil |

## Perfiles y permisos

La app decide qué pantallas mostrar según el email con el que se entra:

- Email en la tabla `monitor` → perfil **monitor/a** (acceso completo).
- Email en la tabla `tutor_legal` → perfil **familia** (solo ve los datos de sus hijos).

Los permisos están en la base de datos (Row Level Security), no solo en la app. Una familia no puede modificar la asistencia real ni la justificación que registra el monitor/a.

## Del modelo Entidad-Correspondencia a las tablas

| Modelo E-C | Tabla |
|---|---|
| ALUMNO | `alumno` |
| TUTOR LEGAL | `tutor_legal` |
| MONITOR/A | `monitor` |
| ACTI. EXTRA | `actividad_extra` |
| SESIÓN (pertenece a ACTI. EXTRA, 1:N) | `sesion` |
| EJERCICIO/TAREA (incluye, 1:N) | `ejercicio` |
| AVISO (envía, 1:N) | `aviso` |
| recibe (N:M) | `recibe` |
| tiene (N:M) | `tutor_alumno` |
| se inscribe (N:M) | `inscripcion` |
| imparte (N:M) | `imparte` |
| asiste (N:M) | `asistencia` |

El modelo está en [`docs/diagrama-er.json`](docs/diagrama-er.json).

## Estructura del código

```
index.html        Estructura de la app
style.css         Diseño móvil
app.js            Acceso, perfiles y navegación
monitor.js        Pantallas del monitor/a
familia.js        Pantallas de la familia
admin.js          Gestión de datos (alumnos, familias, actividades…)
util.js, db.js    Utilidades y conexión a Supabase
config.js         URL y clave pública de Supabase
supabase/migrations/   SQL: tablas, permisos y datos de ejemplo
```

No necesita compilación: son ficheros HTML, CSS y JavaScript que Vercel sirve tal cual.

---
Última actualización: 2 de diciembre de 2026.
