// =====================================================================
// Perfil MONITOR/A: agenda, pasar lista, sesiones, avisos y datos
// =====================================================================
import { supabase } from "./db.js";
import { $, $$, esc, hoyISO, hora, fechaLarga, fechaCorta, fechaHora, esHoy, claveSesion, errorTexto, toast, vacio } from "./util.js";
import { vistasAdmin } from "./admin.js";

export const tabs = [
  { id: "agenda", ico: "📅", label: "Agenda" },
  { id: "sesiones", ico: "🗂️", label: "Actividades" },
  { id: "avisos", ico: "📣", label: "Avisos" },
  { id: "datos", ico: "⚙️", label: "Datos" },
];

const sumarDias = (iso, n) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
const iniciales = (n) => n.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();

async function misActividades(ctx) {
  const { data, error } = await supabase.from("imparte").select("actividad").eq("dni_monitor", ctx.perfil.dni);
  if (error) throw error;
  let acts = data.map((r) => r.actividad);
  if (!acts.length) {
    const { data: todas } = await supabase.from("actividad_extra").select("nombre");
    acts = (todas || []).map((a) => a.nombre);
  }
  return acts;
}

// Estado de una sesión: cancelada (manual), realizada (lista pasada) o programada
const ESTADOS = {
  programada: `<span class="estado e-programada">Programada</span>`,
  realizada: `<span class="estado e-realizada">✓ Realizada</span>`,
  cancelada: `<span class="estado e-cancelada">✗ Cancelada</span>`,
};
const estadoDe = (s, listaPasada = false) =>
  s.estado === "cancelada" ? "cancelada" : (listaPasada || s.estado === "realizada") ? "realizada" : "programada";

function itemSesion(s, extra = "", titulo = s.actividad, derecha = `<span class="chev">›</span>`, atenuar = true) {
  const lugar = s.actividad_extra?.lugar;
  const est = s._estado ? `borde-${s._estado} ${s._estado === "cancelada" ? "cancelada" : ""}` : "";
  return `<div class="item click ${est} ${atenuar && s.fecha < hoyISO() ? "pasado" : ""}" data-sesion='${esc(JSON.stringify({ actividad: s.actividad, fecha: s.fecha, hora: s.hora }))}'>
    <div class="hora">${hora(s.hora)}</div>
    <div class="main"><div class="t">${esc(titulo)}</div>${lugar ? `<div class="s">${esc(lugar)}</div>` : ""}${extra}</div>
    ${derecha}</div>`;
}

// Objetivos de una sesión (texto con un objetivo por línea)
const separarObjetivos = (t) => String(t || "").split("\n").map((x) => x.trim()).filter(Boolean);
function lineaObjetivos(s) {
  const o = separarObjetivos(s.objetivos);
  return o.length ? `<div class="obj">🎯 ${o.map(esc).join(" · ")}</div>` : `<div class="s">Sin objetivos todavía</div>`;
}
function listaObjetivos(t) {
  const o = separarObjetivos(t);
  return o.length ? `<ul class="obj-lista">${o.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
                  : `<p class="muted" style="margin:0">Sin objetivos todavía. Pulsa «Editar» para añadirlos.</p>`;
}

// Recuadro con el número de alumnos: asistieron (lista pasada) o previstos (lista sin pasar)
function cuentaAlumnos(c) {
  return c.pasada
    ? `<div class="cuenta ok"><b>${c.presentes}/${c.total}</b><small>asistieron</small></div>`
    : `<div class="cuenta"><b>${c.previstos}/${c.total}</b><small>previstos</small></div>`;
}
function enlazarSesiones(root, ctx) {
  $$("[data-sesion]", root).forEach((el) => el.addEventListener("click", () => ctx.ir("lista", JSON.parse(el.dataset.sesion))));
}

// ---------------------------------------------------------------------
// AGENDA
// ---------------------------------------------------------------------
async function agenda(main, _p, ctx) {
  ctx.titulo("Agenda", `Hola, ${ctx.perfil.nombre}`);
  const acts = await misActividades(ctx);
  const hoy = hoyISO(), hace7 = sumarDias(hoy, -7);

  const [ses, asis, ins] = await Promise.all([
    supabase.from("sesion").select("actividad, fecha, hora, estado, actividad_extra(lugar)").in("actividad", acts)
      .gte("fecha", hace7).order("fecha").order("hora").limit(60),
    supabase.from("asistencia").select("actividad, fecha, hora, asistencia_prevista, asistencia_real")
      .in("actividad", acts).gte("fecha", hace7),
    supabase.from("inscripcion").select("actividad").in("actividad", acts),
  ]);
  if (ses.error) throw ses.error;
  if (ins.error) throw ins.error;

  // Inscritos por actividad
  const inscritos = {};
  for (const i of ins.data) inscritos[i.actividad] = (inscritos[i.actividad] || 0) + 1;

  // Recuento por sesión: avisos de falta, alumnos con lista pasada y presentes
  const faltas = {}, pasada = new Set(), listados = {}, presentes = {};
  for (const a of asis.data || []) {
    const k = claveSesion(a);
    if (a.asistencia_prevista === false) faltas[k] = (faltas[k] || 0) + 1;
    if (a.asistencia_real !== null) {
      pasada.add(k);
      listados[k] = (listados[k] || 0) + 1;
      if (a.asistencia_real) presentes[k] = (presentes[k] || 0) + 1;
    }
  }
  const cuenta = (s) => {
    const k = claveSesion(s), total = inscritos[s.actividad] || 0;
    return pasada.has(k)
      ? { pasada: true, presentes: presentes[k] || 0, total: listados[k] }
      : { pasada: false, previstos: Math.max(total - (faltas[k] || 0), 0), total };
  };

  for (const s of ses.data) s._estado = estadoDe(s, pasada.has(claveSesion(s)));
  const pendientes = ses.data.filter((s) => s.fecha < hoy && s._estado === "programada");
  const ultimas = ses.data.filter((s) => s.fecha < hoy && s._estado !== "programada");
  const proximas = ses.data.filter((s) => s.fecha >= hoy).slice(0, 25);

  const chips = (s) => {
    const k = claveSesion(s), c = [ESTADOS[s._estado]];
    if (faltas[k] && s._estado === "programada") c.push(`<span class="chip warn">${faltas[k]} aviso${faltas[k] > 1 ? "s" : ""} de falta</span>`);
    return `<div class="chips" style="margin-top:.35rem">${c.join("")}</div>`;
  };
  // Las sesiones canceladas no muestran número de alumnos
  const derecha = (s) => s._estado === "cancelada" ? `<span class="chev">›</span>` : cuentaAlumnos(cuenta(s));

  let html = "";
  if (pendientes.length) {
    html += `<div class="seccion" style="color:var(--bad)">Listas sin pasar</div>
      <div class="lista">${pendientes.map((s) => itemSesion(s, `<div class="s">${fechaCorta(s.fecha)}</div>`, s.actividad, derecha(s))).join("")}</div>`;
  }
  if (ultimas.length) {
    html += `<div class="seccion" style="color:var(--ok)">Últimos días</div>
      <div class="lista">${ultimas.map((s) => itemSesion(s, chips(s), `${s.actividad} · ${fechaCorta(s.fecha)}`, derecha(s), false)).join("")}</div>`;
  }
  if (!proximas.length) html += vacio("No hay sesiones próximas. Créalas en Actividades.");
  let fechaActual = "";
  let abierto = false;
  for (const s of proximas) {
    if (s.fecha !== fechaActual) {
      if (abierto) html += `</div>`;
      fechaActual = s.fecha;
      html += `<div class="seccion ${esHoy(s.fecha) ? "hoy" : ""}">${esHoy(s.fecha) ? "Hoy · " : ""}${fechaLarga(s.fecha)}</div><div class="lista">`;
      abierto = true;
    }
    html += itemSesion(s, chips(s), s.actividad, derecha(s));
  }
  if (abierto) html += `</div>`;
  main.innerHTML = html;
  enlazarSesiones(main, ctx);
}

// ---------------------------------------------------------------------
// PASAR LISTA (detalle de una sesión)
// ---------------------------------------------------------------------
async function lista(main, s, ctx) {
  ctx.titulo(`${s.actividad} · ${hora(s.hora)}`, fechaLarga(s.fecha));
  const filtro = (q) => q.eq("actividad", s.actividad).eq("fecha", s.fecha).eq("hora", s.hora);

  const [ins, asis, ejs, ses] = await Promise.all([
    supabase.from("inscripcion").select("dni_alumno, alumno(nombre, notas_medicas)").eq("actividad", s.actividad),
    filtro(supabase.from("asistencia").select("*")),
    filtro(supabase.from("ejercicio").select("*")).order("nombre"),
    filtro(supabase.from("sesion").select("objetivos, estado")).maybeSingle(),
  ]);
  if (ins.error) throw ins.error;
  const objetivos = ses.data?.objetivos || "";

  const previa = Object.fromEntries((asis.data || []).map((a) => [a.dni_alumno, a]));
  const alumnos = ins.data.map((i) => ({ dni: i.dni_alumno, ...i.alumno })).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const estado = {};
  for (const a of alumnos) {
    const p = previa[a.dni];
    estado[a.dni] = { real: p?.asistencia_real ?? !(p?.asistencia_prevista === false), just: p?.justificacion_falta || "" };
  }
  const yaPasada = (asis.data || []).some((a) => a.asistencia_real !== null);
  const estadoSesion = estadoDe(ses.data || {}, yaPasada);
  const cancelada = estadoSesion === "cancelada";

  const pintarResumen = () => {
    const pres = alumnos.filter((a) => estado[a.dni].real).length;
    $("#res-pres").textContent = pres;
    $("#res-aus").textContent = alumnos.length - pres;
  };

  main.innerHTML = `
    <div class="card estado-card">${ESTADOS[estadoSesion]}<span style="flex:1"></span>
      ${cancelada ? `<button id="reactivar" class="btn small soft">↺ Reactivar sesión</button>`
                  : `<button id="cancelar-ses" class="btn small danger">✗ Cancelar sesión</button>`}</div>
    ${cancelada ? `<div class="card muted">Esta sesión está cancelada: no hace falta pasar lista. Si se vuelve a hacer, pulsa «Reactivar sesión».</div>` : ""}
    <div class="card obj-card">
      <h2>🎯 Objetivos <button id="obj-editar" class="btn small soft">Editar</button></h2>
      <div id="obj-ver">${listaObjetivos(objetivos)}</div>
      <form id="obj-form" class="form hidden">
        <textarea name="objetivos" rows="3" placeholder="Uno por línea">${esc(objetivos)}</textarea>
        <div class="fila"><button type="button" id="obj-cancelar" class="btn ghost">Cancelar</button><button class="btn primary">Guardar</button></div>
      </form>
    </div>
    <div class="${cancelada ? "hidden" : "bloque-lista"}">
    <div class="resumen">
      <div class="card"><b id="res-pres">0</b><span>Presentes</span></div>
      <div class="card"><b id="res-aus">0</b><span>Ausentes</span></div>
      <div class="card"><b>${Object.values(previa).filter((p) => p.asistencia_prevista === false).length}</b><span>Avisos familia</span></div>
    </div>
    ${yaPasada ? `<span class="chip ok" style="align-self:flex-start">✓ Lista ya guardada · puedes corregirla</span>` : ""}
    <div class="cab-alumnos"><div class="seccion" style="margin:0 .25rem">Alumnos (${alumnos.length})</div>
      ${alumnos.length ? `<button id="todos-presentes" class="btn small soft">✓ Todos presentes</button>` : ""}</div>
    <div class="lista">${alumnos.length ? alumnos.map((a) => {
      const p = previa[a.dni];
      return `<div class="alumno" data-dni="${esc(a.dni)}">
        <div class="alumno-cab"><div class="avatar">${esc(iniciales(a.nombre))}</div>
          <div class="main"><div class="t">${esc(a.nombre)}</div>${a.notas_medicas ? `<div class="medica">⚕︎ ${esc(a.notas_medicas)}</div>` : ""}</div></div>
        ${p?.asistencia_prevista === false ? `<div class="aviso-familia">La familia avisó que no vendrá${p.motivo_previo ? `: «${esc(p.motivo_previo)}»` : ""}</div>` : ""}
        <div class="segmento"><button class="si" data-v="1">✓ Presente</button><button class="no" data-v="0">✗ Falta</button></div>
        <input class="just hidden" placeholder="Justificación de la falta (opcional)" value="${esc(estado[a.dni].just)}" />
      </div>`;
    }).join("") : vacio("No hay alumnos inscritos en esta actividad.")}</div>
    ${alumnos.length ? `<div class="sticky-bottom"><button id="guardar" class="btn primary block">Guardar lista</button></div>` : ""}
    </div>

    <div class="seccion">Ejercicios de la sesión</div>
    <div class="lista" id="ejercicios">${(ejs.data || []).length ? ejs.data.map((e) => `
      <div class="item"><div class="main"><div class="t">${esc(e.nombre)}</div>
        <div class="s">${[e.duracion_min && `${e.duracion_min} min`, e.nivel_dificultad, e.material].filter(Boolean).map(esc).join(" · ")}</div>
        ${e.descripcion ? `<div class="s">${esc(e.descripcion)}</div>` : ""}</div>
        <button class="btn small danger" data-borrar-ej="${esc(e.nombre)}">Borrar</button></div>`).join("") : vacio("Sin ejercicios todavía.")}</div>
    <details class="card"><summary><b>＋ Añadir ejercicio</b></summary>
      <form id="form-ej" class="form" style="margin-top:.8rem">
        <label>Nombre<input name="nombre" required /></label>
        <div class="fila"><label>Duración (min)<input name="duracion_min" type="number" min="1" inputmode="numeric" /></label>
          <label>Dificultad<select name="nivel_dificultad"><option value="">—</option><option>Bajo</option><option>Medio</option><option>Alto</option></select></label></div>
        <label>Material<input name="material" /></label>
        <label>Descripción<textarea name="descripcion"></textarea></label>
        <button class="btn soft block">Añadir</button>
      </form></details>
    <button id="guardar-plantilla" class="btn ghost block">📋 Guardar como plantilla</button>`;

  // Interacción de la lista
  const pintores = {};
  for (const el of $$(".alumno", main)) {
    const dni = el.dataset.dni;
    const pintar = () => {
      const r = estado[dni].real;
      $$(".segmento button", el).forEach((b) => b.classList.toggle("on", (b.dataset.v === "1") === r));
      $(".just", el).classList.toggle("hidden", r);
    };
    pintores[dni] = pintar;
    $$(".segmento button", el).forEach((b) => b.addEventListener("click", () => { estado[dni].real = b.dataset.v === "1"; pintar(); pintarResumen(); }));
    $(".just", el).addEventListener("input", (e) => { estado[dni].just = e.target.value; });
    pintar();
  }
  if (alumnos.length) pintarResumen();

  // Todos presentes (menos los que la familia avisó que no vendrían)
  $("#todos-presentes")?.addEventListener("click", () => {
    let avisados = 0;
    for (const a of alumnos) {
      if (previa[a.dni]?.asistencia_prevista === false) { avisados++; continue; }
      estado[a.dni].real = true;
      pintores[a.dni]();
    }
    pintarResumen();
    toast(avisados ? `Todos presentes, salvo ${avisados} avisado${avisados > 1 ? "s" : ""} por la familia` : "Todos marcados como presentes");
  });

  // Cancelar / reactivar la sesión
  const cambiarEstado = async (nuevo, msg) => {
    const { error } = await filtro(supabase.from("sesion").update({ estado: nuevo }));
    if (error) return toast(errorTexto(error), "error");
    toast(msg);
    ctx.recargar();
  };
  $("#cancelar-ses")?.addEventListener("click", () => {
    if (confirm("¿Cancelar esta sesión?")) cambiarEstado("cancelada", "Sesión cancelada");
  });
  $("#reactivar")?.addEventListener("click", () => cambiarEstado(yaPasada ? "realizada" : "programada", "Sesión reactivada"));

  // Guardar como plantilla (objetivos + ejercicios de esta sesión)
  $("#guardar-plantilla").addEventListener("click", async () => {
    const nombre = prompt("Nombre de la plantilla (por ejemplo «Entrenamiento de pases»):", "");
    if (!nombre || !nombre.trim()) return;
    const ejercicios = (ejs.data || []).map(({ nombre, duracion_min, nivel_dificultad, material, descripcion }) =>
      ({ nombre, duracion_min, nivel_dificultad, material, descripcion }));
    const { error } = await supabase.from("plantilla_sesion").upsert(
      { actividad: s.actividad, nombre: nombre.trim(), objetivos: objetivos || null, ejercicios },
      { onConflict: "actividad,nombre" });
    if (error) return toast(errorTexto(error), "error");
    toast(`Plantilla «${nombre.trim()}» guardada ✓`);
  });

  $("#guardar")?.addEventListener("click", async (e) => {
    e.target.disabled = true;
    const filas = alumnos.map((a) => ({
      dni_alumno: a.dni, actividad: s.actividad, fecha: s.fecha, hora: s.hora,
      asistencia_real: estado[a.dni].real,
      justificacion_falta: estado[a.dni].real ? null : (estado[a.dni].just.trim() || null),
    }));
    const { error } = await supabase.from("asistencia").upsert(filas, { onConflict: "dni_alumno,actividad,fecha,hora" });
    e.target.disabled = false;
    if (error) return toast(errorTexto(error), "error");
    // Al pasar lista, la sesión queda como realizada
    await filtro(supabase.from("sesion").update({ estado: "realizada" }));
    toast("Lista guardada ✓");
    ctx.recargar();
  });

  // Objetivos de la sesión: ver / editar
  const modoEdicion = (on) => {
    $("#obj-ver").classList.toggle("hidden", on);
    $("#obj-form").classList.toggle("hidden", !on);
    $("#obj-editar").classList.toggle("hidden", on);
  };
  $("#obj-editar").addEventListener("click", () => { modoEdicion(true); $("#obj-form textarea").focus(); });
  $("#obj-cancelar").addEventListener("click", () => modoEdicion(false));
  $("#obj-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const texto = e.target.elements.objetivos.value.trim() || null;
    const { error } = await filtro(supabase.from("sesion").update({ objetivos: texto }));
    if (error) return toast(errorTexto(error), "error");
    toast("Objetivos guardados ✓");
    ctx.recargar();
  });

  $("#form-ej").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const fila = { actividad: s.actividad, fecha: s.fecha, hora: s.hora, nombre: f.nombre.trim(),
      duracion_min: f.duracion_min ? Number(f.duracion_min) : null, nivel_dificultad: f.nivel_dificultad || null,
      material: f.material || null, descripcion: f.descripcion || null };
    const { error } = await supabase.from("ejercicio").insert(fila);
    if (error) return toast(errorTexto(error), "error");
    toast("Ejercicio añadido");
    ctx.recargar();
  });
  $$("[data-borrar-ej]", main).forEach((b) => b.addEventListener("click", async () => {
    if (!confirm("¿Borrar este ejercicio?")) return;
    const { error } = await filtro(supabase.from("ejercicio").delete()).eq("nombre", b.dataset.borrarEj);
    if (error) return toast(errorTexto(error), "error");
    ctx.recargar();
  }));
}

// ---------------------------------------------------------------------
// ACTIVIDADES Y SESIONES
// ---------------------------------------------------------------------
async function sesiones(main, _p, ctx) {
  ctx.titulo("Mis actividades", "Sesiones y alumnos inscritos");
  const acts = await misActividades(ctx);
  const [info, ins, prox] = await Promise.all([
    supabase.from("actividad_extra").select("*").in("nombre", acts).order("nombre"),
    supabase.from("inscripcion").select("actividad").in("actividad", acts),
    supabase.from("sesion").select("actividad, fecha, hora").in("actividad", acts).gte("fecha", hoyISO()).order("fecha").order("hora"),
  ]);
  if (info.error) throw info.error;
  const nIns = {}; (ins.data || []).forEach((i) => (nIns[i.actividad] = (nIns[i.actividad] || 0) + 1));
  const sig = {}; (prox.data || []).forEach((s) => (sig[s.actividad] ??= s));

  main.innerHTML = info.data.length ? `<div class="lista">${info.data.map((a) => `
    <div class="item click" data-act="${esc(a.nombre)}"><div class="main">
      <div class="t">${esc(a.nombre)}</div>
      <div class="s">${esc([a.horario, a.lugar].filter(Boolean).join(" · "))}</div>
      <div class="chips" style="margin-top:.35rem"><span class="chip gris">${nIns[a.nombre] || 0} alumnos</span>
        ${sig[a.nombre] ? `<span class="chip">Próxima: ${fechaCorta(sig[a.nombre].fecha)} ${hora(sig[a.nombre].hora)}</span>` : `<span class="chip warn">Sin sesiones próximas</span>`}</div>
    </div><span class="chev">›</span></div>`).join("")}</div>` : vacio("No hay actividades. Créalas en Datos.");
  $$("[data-act]", main).forEach((el) => el.addEventListener("click", () => ctx.ir("actividad", { actividad: el.dataset.act })));
}

async function actividad(main, { actividad: act }, ctx) {
  const [info, ses, ins, pls] = await Promise.all([
    supabase.from("actividad_extra").select("*").eq("nombre", act).single(),
    supabase.from("sesion").select("actividad, fecha, hora, objetivos, estado").eq("actividad", act).order("fecha").order("hora"),
    supabase.from("inscripcion").select("alumno(nombre)").eq("actividad", act),
    supabase.from("plantilla_sesion").select("*").eq("actividad", act).order("nombre"),
  ]);
  if (info.error) throw info.error;
  ctx.titulo(act, [info.data.horario, info.data.lugar].filter(Boolean).join(" · "));
  const plantillas = pls.data || [];
  for (const s of ses.data) s._estado = estadoDe(s);
  const conEstado = (s) => `${lineaObjetivos(s)}<div class="chips" style="margin-top:.35rem">${ESTADOS[s._estado]}</div>`;
  const resumenPlantilla = (p) => {
    const o = separarObjetivos(p.objetivos).length, e = p.ejercicios.length;
    const min = p.ejercicios.reduce((t, x) => t + (Number(x.duracion_min) || 0), 0);
    return [`${o} objetivo${o === 1 ? "" : "s"}`, `${e} ejercicio${e === 1 ? "" : "s"}`, min ? `${min} min` : ""].filter(Boolean).join(" · ");
  };
  const hoy = hoyISO();
  const futuras = ses.data.filter((s) => s.fecha >= hoy);
  const pasadas = ses.data.filter((s) => s.fecha < hoy).reverse().slice(0, 8);
  const ultimaHora = hora(ses.data.at(-1)?.hora || "17:00");

  main.innerHTML = `
    <details class="card" ${futuras.length ? "" : "open"}><summary><b>＋ Programar sesiones</b></summary>
      <form id="form-ses" class="form" style="margin-top:.8rem">
        ${plantillas.length ? `<label>📋 Usar plantilla<select name="plantilla"><option value="">— Sin plantilla —</option>${
          plantillas.map((p, i) => `<option value="${i}">${esc(p.nombre)}</option>`).join("")}</select></label>` : ""}
        <div class="fila"><label>Fecha<input name="fecha" type="date" required value="${hoy}" /></label>
          <label>Hora<input name="hora" type="time" required value="${ultimaHora}" /></label></div>
        <label>Repetir cada semana<select name="semanas">${[1, 2, 4, 8, 12].map((n) => `<option value="${n}">${n === 1 ? "Solo este día" : `Durante ${n} semanas`}</option>`).join("")}</select></label>
        <label>🎯 Objetivos de la sesión<textarea name="objetivos" rows="2" placeholder="Uno por línea. Ej.: Mejorar el pase corto"></textarea></label>
        <label>Representación gráfica (enlace, opcional)<input name="representacion_grafica" type="url" placeholder="https://…" /></label>
        <div id="nota-plantilla" class="muted hidden" style="font-size:.85rem"></div>
        <button id="btn-crear" class="btn primary block">Crear</button>
      </form></details>
    <div class="seccion">Próximas sesiones (${futuras.length})</div>
    <div class="lista">${futuras.length ? futuras.map((s) => itemSesion(s, conEstado(s), fechaLarga(s.fecha))).join("") : vacio("No hay sesiones programadas.")}</div>
    ${pasadas.length ? `<div class="seccion">Últimas sesiones</div><div class="lista">${pasadas.map((s) => itemSesion(s, conEstado(s), fechaLarga(s.fecha))).join("")}</div>` : ""}
    <div class="seccion">Plantillas (${plantillas.length})</div>
    <div class="lista">${plantillas.length ? plantillas.map((p, i) => `
      <div class="item"><div class="main"><div class="t">${esc(p.nombre)}</div><div class="s">${esc(resumenPlantilla(p))}</div></div>
        <button class="btn small danger" data-borrar-pl="${i}">Borrar</button></div>`).join("")
      : vacio("Aún no hay plantillas. Entra en una sesión y pulsa «Guardar como plantilla».")}</div>
    <div class="seccion">Inscritos (${ins.data.length})</div>
    <div class="card chips">${ins.data.map((i) => `<span class="chip gris">${esc(i.alumno.nombre)}</span>`).join("") || "<span class='muted'>Nadie inscrito</span>"}</div>`;

  enlazarSesiones(main, ctx);
  const form = $("#form-ses");
  const plantillaElegida = () => plantillas[form.elements.plantilla?.value] || null;
  const actualizarForm = () => {
    const n = Number(form.elements.semanas.value), p = plantillaElegida();
    $("#btn-crear").textContent = n > 1 ? `Crear ${n} sesiones` : "Crear";
    const nota = $("#nota-plantilla");
    nota.classList.toggle("hidden", !p?.ejercicios.length);
    if (p?.ejercicios.length) nota.textContent = `Se añadirán ${p.ejercicios.length} ejercicio${p.ejercicios.length > 1 ? "s" : ""} de la plantilla a cada sesión.`;
  };
  form.elements.semanas.addEventListener("change", actualizarForm);
  form.elements.plantilla?.addEventListener("change", () => {
    const p = plantillaElegida();
    form.elements.objetivos.value = p?.objetivos || "";
    actualizarForm();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const p = plantillaElegida();
    const filas = Array.from({ length: Number(f.semanas) }, (_, i) => ({
      actividad: act, fecha: sumarDias(f.fecha, i * 7), hora: f.hora, representacion_grafica: f.representacion_grafica || null,
      objetivos: f.objetivos.trim() || null }));
    const { error } = await supabase.from("sesion").upsert(filas, { onConflict: "actividad,fecha,hora", ignoreDuplicates: true });
    if (error) return toast(errorTexto(error), "error");
    if (p?.ejercicios.length) {
      const ejercicios = filas.flatMap((s) => p.ejercicios.map((x) => ({ ...x, actividad: s.actividad, fecha: s.fecha, hora: s.hora })));
      const r = await supabase.from("ejercicio").upsert(ejercicios, { onConflict: "actividad,fecha,hora,nombre", ignoreDuplicates: true });
      if (r.error) return toast(errorTexto(r.error), "error");
    }
    toast(filas.length > 1 ? `${filas.length} sesiones creadas` : "Sesión creada");
    ctx.recargar();
  });

  $$("[data-borrar-pl]", main).forEach((b) => b.addEventListener("click", async () => {
    const p = plantillas[b.dataset.borrarPl];
    if (!confirm(`¿Borrar la plantilla «${p.nombre}»? Las sesiones ya creadas no cambian.`)) return;
    const { error } = await supabase.from("plantilla_sesion").delete().match({ actividad: act, nombre: p.nombre });
    if (error) return toast(errorTexto(error), "error");
    toast("Plantilla borrada");
    ctx.recargar();
  }));
}

// ---------------------------------------------------------------------
// AVISOS A LAS FAMILIAS
// ---------------------------------------------------------------------
async function avisos(main, _p, ctx) {
  ctx.titulo("Avisos", "Mensajes a las familias");
  const acts = await misActividades(ctx);
  const { data, error } = await supabase.from("aviso").select("fecha_hora, asunto, recibe(dni_tutor, leido)")
    .eq("dni_monitor", ctx.perfil.dni).order("fecha_hora", { ascending: false }).limit(30);
  if (error) throw error;

  main.innerHTML = `
    <form id="form-aviso" class="card form">
      <h2>Nuevo aviso</h2>
      <label>Para<select name="para">
        ${acts.map((a) => `<option value="${esc(a)}">Familias de ${esc(a)}</option>`).join("")}
        <option value="*">Todas las familias</option></select></label>
      <label>Mensaje<textarea name="asunto" required rows="4" placeholder="Ej.: Mañana la sesión será en el gimnasio."></textarea></label>
      <button class="btn primary block">Enviar aviso</button>
    </form>
    <div class="seccion">Enviados</div>
    ${data.length ? data.map((a) => {
      const total = a.recibe.length, leidos = a.recibe.filter((r) => r.leido).length;
      return `<div class="card aviso"><div class="cab"><span>${fechaHora(a.fecha_hora)}</span><span>Leído por ${leidos} de ${total}</span></div>
        <p>${esc(a.asunto)}</p><div class="progreso"><div style="width:${total ? (leidos / total) * 100 : 0}%"></div></div></div>`;
    }).join("") : vacio("Todavía no has enviado avisos.")}`;

  $("#form-aviso").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("button", e.target); btn.disabled = true;
    try {
      const f = Object.fromEntries(new FormData(e.target));
      let tutores;
      if (f.para === "*") {
        const r = await supabase.from("tutor_legal").select("dni"); if (r.error) throw r.error;
        tutores = r.data.map((t) => t.dni);
      } else {
        const r1 = await supabase.from("inscripcion").select("dni_alumno").eq("actividad", f.para); if (r1.error) throw r1.error;
        const r2 = await supabase.from("tutor_alumno").select("dni_tutor").in("dni_alumno", r1.data.map((i) => i.dni_alumno)); if (r2.error) throw r2.error;
        tutores = [...new Set(r2.data.map((t) => t.dni_tutor))];
      }
      if (!tutores.length) throw new Error("No hay familias a las que enviar este aviso.");
      const aviso = { fecha_hora: new Date().toISOString(), dni_monitor: ctx.perfil.dni, asunto: f.asunto.trim() };
      const r3 = await supabase.from("aviso").insert(aviso); if (r3.error) throw r3.error;
      const r4 = await supabase.from("recibe").insert(tutores.map((dni) => ({ fecha_hora: aviso.fecha_hora, dni_monitor: aviso.dni_monitor, dni_tutor: dni })));
      if (r4.error) { await supabase.from("aviso").delete().match({ fecha_hora: aviso.fecha_hora, dni_monitor: aviso.dni_monitor }); throw r4.error; }
      toast(`Aviso enviado a ${tutores.length} familia${tutores.length > 1 ? "s" : ""}`);
      ctx.recargar();
    } catch (err) { toast(errorTexto(err), "error"); btn.disabled = false; }
  });
}

export const vistas = { agenda, lista, sesiones, actividad, avisos, ...vistasAdmin };
