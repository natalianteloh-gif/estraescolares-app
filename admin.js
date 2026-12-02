// =====================================================================
// Datos del centro (solo monitor/a): alumnos, familias, monitores, actividades
// =====================================================================
import { supabase } from "./db.js";
import { $, $$, esc, errorTexto, toast, vacio } from "./util.js";

const persona = (r) => `${r.nombre} (${r.dni})`;
const TABLAS = {
  alumno: { ico: "🧒", label: "Alumnos", pk: ["dni"], orden: "nombre", campos: [
    { n: "dni", l: "DNI", req: 1 }, { n: "nombre", l: "Nombre", req: 1 }, { n: "fecha_nacimiento", l: "Fecha de nacimiento", t: "date" },
    { n: "curso", l: "Curso" }, { n: "telefono", l: "Teléfono", t: "tel" }, { n: "notas_medicas", l: "Notas médicas", t: "textarea" }] },
  tutor_legal: { ico: "👪", label: "Familias (tutores legales)", pk: ["dni"], orden: "nombre", campos: [
    { n: "dni", l: "DNI", req: 1 }, { n: "nombre", l: "Nombre", req: 1 }, { n: "telefono", l: "Teléfono", t: "tel" },
    { n: "email", l: "Email (con el que entra en la app)", t: "email" }] },
  tutor_alumno: { ico: "🔗", label: "Hijos de cada familia", pk: ["dni_tutor", "dni_alumno"], orden: "dni_tutor", campos: [
    { n: "dni_tutor", l: "Tutor legal", t: "ref", tabla: "tutor_legal", col: "dni", ver: persona, req: 1 },
    { n: "dni_alumno", l: "Alumno", t: "ref", tabla: "alumno", col: "dni", ver: persona, req: 1 }] },
  actividad_extra: { ico: "🏅", label: "Actividades", pk: ["nombre"], orden: "nombre", campos: [
    { n: "nombre", l: "Nombre", req: 1 }, { n: "horario", l: "Horario" }, { n: "lugar", l: "Lugar" }] },
  inscripcion: { ico: "📝", label: "Inscripciones", pk: ["dni_alumno", "actividad"], orden: "actividad", campos: [
    { n: "dni_alumno", l: "Alumno", t: "ref", tabla: "alumno", col: "dni", ver: persona, req: 1 },
    { n: "actividad", l: "Actividad", t: "ref", tabla: "actividad_extra", col: "nombre", ver: (r) => r.nombre, req: 1 }] },
  monitor: { ico: "🧑‍🏫", label: "Monitores/as", pk: ["dni"], orden: "nombre", campos: [
    { n: "dni", l: "DNI", req: 1 }, { n: "nombre", l: "Nombre", req: 1 }, { n: "telefono", l: "Teléfono", t: "tel" },
    { n: "horario", l: "Horario" }, { n: "email", l: "Email (con el que entra en la app)", t: "email" }] },
  imparte: { ico: "🎯", label: "Quién imparte cada actividad", pk: ["dni_monitor", "actividad"], orden: "actividad", campos: [
    { n: "dni_monitor", l: "Monitor/a", t: "ref", tabla: "monitor", col: "dni", ver: persona, req: 1 },
    { n: "actividad", l: "Actividad", t: "ref", tabla: "actividad_extra", col: "nombre", ver: (r) => r.nombre, req: 1 }] },
};

async function datos(main, _p, ctx) {
  ctx.titulo("Datos del centro", "Alumnos, familias y actividades");
  main.innerHTML = `<div class="lista">${Object.entries(TABLAS).map(([k, t]) =>
    `<div class="item click" data-t="${k}"><span style="font-size:1.4rem">${t.ico}</span><div class="main"><div class="t">${esc(t.label)}</div></div><span class="chev">›</span></div>`).join("")}</div>`;
  $$("[data-t]", main).forEach((el) => el.addEventListener("click", () => ctx.ir("tabla", { tabla: el.dataset.t })));
}

function campoHtml(c, v, refs, bloqueado) {
  const dis = bloqueado ? "disabled" : "", req = c.req ? "required" : "";
  const lab = esc(c.l) + (c.req ? " *" : "");
  if (c.t === "textarea") return `<label>${lab}<textarea name="${c.n}" ${req} ${dis}>${esc(v)}</textarea></label>`;
  if (c.t === "ref") return `<label>${lab}<select name="${c.n}" ${req} ${dis}><option value="">— elegir —</option>${
    (refs[c.tabla] || []).map((r) => `<option value="${esc(r[c.col])}" ${r[c.col] === v ? "selected" : ""}>${esc(c.ver(r))}</option>`).join("")}</select></label>`;
  return `<label>${lab}<input name="${c.n}" type="${c.t || "text"}" value="${esc(v)}" ${req} ${dis} /></label>`;
}

async function tabla(main, { tabla: key }, ctx) {
  const t = TABLAS[key];
  ctx.titulo(t.label);
  const tablasRef = [...new Set(t.campos.filter((c) => c.t === "ref").map((c) => c.tabla))];
  const [res, ...refRes] = await Promise.all([
    supabase.from(key).select("*").order(t.orden),
    ...tablasRef.map((r) => supabase.from(r).select("*").order("nombre")),
  ]);
  if (res.error) throw res.error;
  const refs = Object.fromEntries(tablasRef.map((r, i) => [r, refRes[i].data || []]));
  const texto = (c, fila) => {
    if (c.t === "ref") { const r = refs[c.tabla].find((x) => x[c.col] === fila[c.n]); return r ? c.ver(r) : fila[c.n]; }
    if (c.t === "date" && fila[c.n]) return new Date(fila[c.n] + "T00:00:00").toLocaleDateString("es-ES");
    return fila[c.n];
  };
  let editando = null;

  const pintarForm = () => {
    $("#form-reg").innerHTML = t.campos.map((c) => campoHtml(c, editando?.[c.n] ?? "", refs, editando && t.pk.includes(c.n))).join("") +
      `<button class="btn primary block">${editando ? "Guardar cambios" : "Añadir"}</button>` +
      (editando ? `<button type="button" id="cancelar" class="btn ghost block">Cancelar</button>` : "");
    $("#cancelar")?.addEventListener("click", () => { editando = null; $("#det").open = false; pintarForm(); });
  };

  main.innerHTML = `
    <details id="det" class="card"><summary><b id="det-tit">＋ Añadir</b></summary><form id="form-reg" class="form" style="margin-top:.8rem"></form></details>
    <div class="seccion">${res.data.length} registro${res.data.length === 1 ? "" : "s"}</div>
    <div class="lista">${res.data.length ? res.data.map((f, i) => {
      const [c0, ...resto] = t.campos;
      return `<div class="item"><div class="main registro"><div class="t">${esc(texto(c0, f))}</div>
        ${resto.filter((c) => f[c.n] != null && f[c.n] !== "").map((c) => `<div class="kv">${esc(c.l.replace(/ \(.*\)/, ""))}: <b>${esc(texto(c, f))}</b></div>`).join("")}</div>
        <div class="acciones" style="flex-direction:column"><button class="btn small soft" data-e="${i}">Editar</button><button class="btn small danger" data-b="${i}">Borrar</button></div></div>`;
    }).join("") : vacio("Todavía no hay registros.")}</div>`;
  pintarForm();

  $("#form-reg").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fila = {};
    for (const c of t.campos) {
      const el = e.target.elements[c.n];
      if (el.disabled) continue;
      fila[c.n] = el.value.trim() === "" ? null : el.value.trim();
    }
    const q = editando
      ? supabase.from(key).update(fila).match(Object.fromEntries(t.pk.map((k) => [k, editando[k]])))
      : supabase.from(key).insert(fila);
    const { error } = await q;
    if (error) return toast(errorTexto(error), "error");
    toast(editando ? "Cambios guardados" : "Añadido");
    ctx.recargar();
  });
  $$("[data-e]", main).forEach((b) => b.addEventListener("click", () => {
    editando = res.data[b.dataset.e];
    pintarForm();
    $("#det-tit").textContent = "✎ Editar";
    $("#det").open = true;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }));
  $$("[data-b]", main).forEach((b) => b.addEventListener("click", async () => {
    if (!confirm("¿Borrar este registro? También se borrarán los datos relacionados.")) return;
    const f = res.data[b.dataset.b];
    const { error } = await supabase.from(key).delete().match(Object.fromEntries(t.pk.map((k) => [k, f[k]])));
    if (error) return toast(errorTexto(error), "error");
    toast("Borrado");
    ctx.recargar();
  }));
}

export const vistasAdmin = { datos, tabla };
