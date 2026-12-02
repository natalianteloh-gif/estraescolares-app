// Utilidades comunes
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const p2 = (n) => String(n).padStart(2, "0");
export const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const hora = (t) => String(t ?? "").slice(0, 5);
export const fechaLarga = (iso) => {
  const s = new Date(iso + "T00:00:00").toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const fechaCorta = (iso) => new Date(iso + "T00:00:00").toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
export const fechaHora = (ts) => new Date(ts).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const esHoy = (iso) => iso === hoyISO();

// Clave única de una sesión
export const claveSesion = (s) => `${s.actividad}|${s.fecha}|${hora(s.hora)}`;

export function errorTexto(err) {
  if (!err) return "";
  if (err.code === "23505") return "Ya existe un registro con esos datos.";
  if (err.code === "23503") return "Hay datos relacionados que lo impiden.";
  if (err.code === "42501") return "No tienes permiso para hacer esto.";
  return err.message || String(err);
}

let toastTimer;
export function toast(msg, tipo = "ok") {
  const t = $("#toast");
  t.textContent = msg;
  t.className = `toast show ${tipo}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = "toast"), 2600);
}

export const cargando = () => `<div class="vacio"><span class="spinner"></span></div>`;
export const vacio = (txt) => `<div class="vacio">${esc(txt)}</div>`;
