// =====================================================================
// Perfil FAMILIA: mis hijos, avisar de faltas, avisos recibidos, historial
// =====================================================================
import { supabase } from "./db.js";
import { $, $$, esc, hoyISO, hora, fechaLarga, fechaCorta, fechaHora, claveSesion, errorTexto, toast, vacio } from "./util.js";

export const tabs = [
  { id: "inicio", ico: "🏠", label: "Mis hijos" },
  { id: "avisos", ico: "🔔", label: "Avisos" },
  { id: "historial", ico: "📋", label: "Asistencia" },
];

export async function alEntrar(ctx) { await contarNoLeidos(ctx); }

async function contarNoLeidos(ctx) {
  const { count } = await supabase.from("recibe").select("*", { count: "exact", head: true })
    .eq("dni_tutor", ctx.perfil.dni).eq("leido", false);
  ctx.badge("avisos", count || 0);
  return count || 0;
}

async function misHijos(ctx) {
  const { data, error } = await supabase.from("tutor_alumno").select("alumno(dni, nombre, curso, notas_medicas)").eq("dni_tutor", ctx.perfil.dni);
  if (error) throw error;
  return data.map((r) => r.alumno).sort((a, b) => a.nombre.localeCompare(b.nombre));
}

// ---------------------------------------------------------------------
// MIS HIJOS: próximas sesiones y avisar de una falta
// ---------------------------------------------------------------------
async function inicio(main, _p, ctx) {
  ctx.titulo("Mis hijos", `Hola, ${ctx.perfil.nombre}`);
  const hijos = await misHijos(ctx);
  if (!hijos.length) { main.innerHTML = vacio("No tienes alumnos asociados. Habla con el centro."); return; }
  const dnis = hijos.map((h) => h.dni);
  const hoy = hoyISO();

  const ins = await supabase.from("inscripcion").select("dni_alumno, actividad, actividad_extra(horario, lugar)").in("dni_alumno", dnis);
  if (ins.error) throw ins.error;
  const acts = [...new Set(ins.data.map((i) => i.actividad))];
  const [ses, asis, noLeidos] = await Promise.all([
    supabase.from("sesion").select("actividad, fecha, hora").in("actividad", acts).gte("fecha", hoy).order("fecha").order("hora").limit(200),
    supabase.from("asistencia").select("*").in("dni_alumno", dnis).gte("fecha", hoy),
    contarNoLeidos(ctx),
  ]);
  const aviso = {}; (asis.data || []).forEach((a) => (aviso[a.dni_alumno + "|" + claveSesion(a)] = a));

  let html = noLeidos ? `<button id="ir-avisos" class="card" style="text-align:left;border-color:var(--accent);font:inherit;cursor:pointer">
      🔔 <b>Tienes ${noLeidos} aviso${noLeidos > 1 ? "s" : ""} sin leer</b><div class="muted" style="font-size:.85rem">Pulsa para verlos</div></button>` : "";

  for (const h of hijos) {
    const susActs = ins.data.filter((i) => i.dni_alumno === h.dni);
    const proximas = (ses.data || []).filter((s) => susActs.some((a) => a.actividad === s.actividad)).slice(0, 6);
    html += `<div class="card"><h2>${esc(h.nombre)}</h2>
      <div class="muted" style="font-size:.85rem;margin:-.4rem 0 .6rem">${esc(h.curso || "")}</div>
      <div class="chips">${susActs.map((a) => `<span class="chip">${esc(a.actividad)}</span>`).join("") || `<span class="muted">Sin actividades</span>`}</div></div>
      <div class="seccion">Próximas sesiones de ${esc(h.nombre.split(" ")[0])}</div>
      <div class="lista">${proximas.length ? proximas.map((s) => {
        const a = aviso[h.dni + "|" + claveSesion(s)];
        const falta = a?.asistencia_prevista === false;
        const datos = esc(JSON.stringify({ dni: h.dni, nombre: h.nombre, actividad: s.actividad, fecha: s.fecha, hora: s.hora }));
        return `<div class="item" style="flex-wrap:wrap">
          <div class="hora">${hora(s.hora)}</div>
          <div class="main"><div class="t">${esc(s.actividad)}</div><div class="s">${fechaLarga(s.fecha)}</div>
            ${falta ? `<div class="chips" style="margin-top:.3rem"><span class="chip warn">No irá${a.motivo_previo ? ` · ${esc(a.motivo_previo)}` : ""}</span></div>` : ""}</div>
          ${falta ? `<button class="btn small ghost" data-anular='${datos}'>Sí irá</button>`
                  : `<button class="btn small soft" data-falta='${datos}'>Avisar falta</button>`}
        </div>`;
      }).join("") : vacio("No hay sesiones próximas.")}</div>`;
  }
  main.innerHTML = html;

  $("#ir-avisos")?.addEventListener("click", () => ctx.ir("avisos", {}, { raiz: true }));
  $$("[data-falta]", main).forEach((b) => b.addEventListener("click", () => ctx.ir("avisarFalta", JSON.parse(b.dataset.falta))));
  $$("[data-anular]", main).forEach((b) => b.addEventListener("click", async () => {
    const d = JSON.parse(b.dataset.anular);
    const { error } = await supabase.from("asistencia").update({ asistencia_prevista: true, motivo_previo: null })
      .match({ dni_alumno: d.dni, actividad: d.actividad, fecha: d.fecha, hora: d.hora });
    if (error) return toast(errorTexto(error), "error");
    toast("Aviso de falta anulado");
    ctx.recargar();
  }));
}

async function avisarFalta(main, d, ctx) {
  ctx.titulo("Avisar de una falta", d.nombre);
  main.innerHTML = `
    <div class="card"><div class="muted" style="font-size:.85rem">Sesión</div>
      <h2 style="margin:.2rem 0 0">${esc(d.actividad)}</h2><div>${fechaLarga(d.fecha)} · ${hora(d.hora)}</div></div>
    <form id="form-falta" class="card form">
      <label>Motivo<select name="tipo">
        <option>Enfermedad</option><option>Cita médica</option><option>Asunto familiar</option><option>Otro</option></select></label>
      <label>Comentario para el monitor/a (opcional)<textarea name="comentario" rows="3"></textarea></label>
      <button class="btn primary block">Enviar aviso al monitor/a</button>
    </form>`;
  $("#form-falta").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const motivo = [f.tipo, f.comentario.trim()].filter(Boolean).join(": ");
    const { error } = await supabase.from("asistencia").upsert({
      dni_alumno: d.dni, actividad: d.actividad, fecha: d.fecha, hora: d.hora, asistencia_prevista: false, motivo_previo: motivo,
    }, { onConflict: "dni_alumno,actividad,fecha,hora" });
    if (error) return toast(errorTexto(error), "error");
    toast("Aviso enviado al monitor/a ✓");
    ctx.atras();
  });
}

// ---------------------------------------------------------------------
// AVISOS RECIBIDOS
// ---------------------------------------------------------------------
async function avisos(main, _p, ctx) {
  ctx.titulo("Avisos", "Mensajes de los monitores");
  const { data, error } = await supabase.from("recibe")
    .select("fecha_hora, dni_monitor, leido, aviso(asunto, monitor(nombre))")
    .eq("dni_tutor", ctx.perfil.dni).order("fecha_hora", { ascending: false }).limit(50);
  if (error) throw error;
  main.innerHTML = data.length ? data.map((r, i) => `
    <div class="card aviso ${r.leido ? "" : "nuevo"}">
      <div class="cab"><span>${esc(r.aviso?.monitor?.nombre || "Monitor/a")}</span><span>${fechaHora(r.fecha_hora)}</span></div>
      <p>${esc(r.aviso?.asunto)}</p>
      ${r.leido ? `<span class="chip gris" style="align-self:flex-start">Leído</span>` : `<button class="btn small soft" style="align-self:flex-start" data-leer="${i}">Marcar como leído</button>`}
    </div>`).join("") : vacio("No has recibido avisos.");
  $$("[data-leer]", main).forEach((b) => b.addEventListener("click", async () => {
    const r = data[b.dataset.leer];
    const { error } = await supabase.from("recibe").update({ leido: true })
      .match({ fecha_hora: r.fecha_hora, dni_monitor: r.dni_monitor, dni_tutor: ctx.perfil.dni });
    if (error) return toast(errorTexto(error), "error");
    ctx.recargar();
    contarNoLeidos(ctx);
  }));
}

// ---------------------------------------------------------------------
// HISTORIAL DE ASISTENCIA
// ---------------------------------------------------------------------
async function historial(main, _p, ctx) {
  ctx.titulo("Asistencia", "Lo que ha registrado el monitor/a");
  const hijos = await misHijos(ctx);
  const nombre = Object.fromEntries(hijos.map((h) => [h.dni, h.nombre]));
  const { data, error } = await supabase.from("asistencia").select("*")
    .in("dni_alumno", hijos.map((h) => h.dni)).not("asistencia_real", "is", null)
    .order("fecha", { ascending: false }).order("hora", { ascending: false }).limit(60);
  if (error) throw error;
  const faltas = data.filter((a) => !a.asistencia_real).length;
  main.innerHTML = `
    <div class="resumen">
      <div class="card"><b>${data.length}</b><span>Sesiones</span></div>
      <div class="card"><b>${data.length - faltas}</b><span>Asistencias</span></div>
      <div class="card"><b>${faltas}</b><span>Faltas</span></div>
    </div>
    <div class="lista">${data.length ? data.map((a) => `
      <div class="item"><div class="main">
        <div class="t">${esc(a.actividad)} <span class="muted" style="font-weight:400">· ${esc(nombre[a.dni_alumno] || "")}</span></div>
        <div class="s">${fechaCorta(a.fecha)} · ${hora(a.hora)}</div>
        ${a.justificacion_falta ? `<div class="s">Monitor/a: ${esc(a.justificacion_falta)}</div>` : ""}</div>
        <span class="chip ${a.asistencia_real ? "ok" : "bad"}">${a.asistencia_real ? "Asistió" : "Faltó"}</span></div>`).join("") : vacio("Todavía no hay registros de asistencia.")}</div>`;
}

export const vistas = { inicio, avisarFalta, avisos, historial };
