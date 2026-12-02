// =====================================================================
// Extraescolares · arranque, acceso y navegación
// =====================================================================
import { supabase } from "./db.js";
import { $, esc, toast, cargando, errorTexto } from "./util.js";
import * as monitor from "./monitor.js";
import * as familia from "./familia.js";

let modulo = null;       // monitor o familia
let pila = [];           // historial de pantallas para el botón "atrás"
let perfilActual = null;

const ctx = {
  get perfil() { return perfilActual; },
  titulo(t, sub = "") { $("#titulo").textContent = t; $("#subtitulo").textContent = sub; },
  ir(vista, params = {}, { raiz = false } = {}) {
    if (raiz) pila = [];
    pila.push({ vista, params });
    pintar();
  },
  atras() { if (pila.length > 1) { pila.pop(); pintar(); } },
  recargar() { pintar(); },
  badge(tab, n) {
    const b = document.querySelector(`.tabs [data-tab="${tab}"] .badge`);
    if (b) { b.textContent = n; b.classList.toggle("hidden", !n); }
  },
};

async function pintar() {
  const { vista, params } = pila[pila.length - 1];
  const main = $("#main");
  $("#btn-atras").classList.toggle("hidden", pila.length <= 1);
  const tabRaiz = pila[0].vista;
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabRaiz));
  main.innerHTML = cargando();
  window.scrollTo(0, 0);
  try {
    await modulo.vistas[vista](main, params, ctx);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="card"><p class="msg error">${esc(errorTexto(e))}</p></div>`;
  }
}

function montarTabs() {
  $("#tabs").innerHTML = modulo.tabs.map((t) =>
    `<button data-tab="${t.id}"><span class="ico">${t.ico}</span>${esc(t.label)}<span class="badge hidden"></span></button>`).join("");
  document.querySelectorAll(".tabs button").forEach((b) =>
    b.addEventListener("click", () => ctx.ir(b.dataset.tab, {}, { raiz: true })));
}

function mostrar(id) {
  for (const s of ["auth", "sin-perfil", "app"]) $("#" + s).classList.toggle("hidden", s !== id);
}

async function entrar(session) {
  if (!session) { modulo = null; pila = []; return mostrar("auth"); }
  const { data: perfil, error } = await supabase.rpc("mi_perfil");
  if (error) { toast(errorTexto(error), "error"); return mostrar("auth"); }
  if (perfil.rol === "ninguno") {
    $("#sp-email").textContent = session.user.email;
    return mostrar("sin-perfil");
  }
  if (perfilActual?.dni === perfil.dni && modulo) return; // ya dentro
  perfilActual = perfil;
  modulo = perfil.rol === "monitor" ? monitor : familia;
  montarTabs();
  mostrar("app");
  ctx.ir(modulo.tabs[0].id, {}, { raiz: true });
  modulo.alEntrar?.(ctx);
}

// ---------- Acceso ----------
$("#auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = $("#auth-msg");
  msg.className = "msg"; msg.textContent = "Entrando…";
  const { error } = await supabase.auth.signInWithPassword({ email: $("#auth-email").value.trim(), password: $("#auth-pass").value });
  if (error) {
    msg.className = "msg error";
    msg.textContent = error.message === "Email not confirmed" ? "Confirma tu email antes de entrar (revisa tu correo)." : "Email o contraseña incorrectos.";
  } else msg.textContent = "";
});

$("#btn-signup").addEventListener("click", async () => {
  const msg = $("#auth-msg");
  if (!$("#auth-form").reportValidity()) return;
  msg.className = "msg"; msg.textContent = "Creando cuenta…";
  const { data, error } = await supabase.auth.signUp({
    email: $("#auth-email").value.trim(), password: $("#auth-pass").value,
    options: { emailRedirectTo: location.origin },
  });
  if (error) { msg.className = "msg error"; msg.textContent = error.message; return; }
  msg.className = "msg ok";
  msg.textContent = data.session ? "" : "Cuenta creada. Confirma tu email y después entra.";
});

const salir = async () => { perfilActual = null; await supabase.auth.signOut(); };
$("#btn-salir").addEventListener("click", salir);
$("#sp-salir").addEventListener("click", salir);
$("#btn-atras").addEventListener("click", () => ctx.atras());

supabase.auth.onAuthStateChange((evento, session) => {
  if (evento === "TOKEN_REFRESHED") return;
  setTimeout(() => entrar(session), 0); // fuera del callback, como recomienda supabase-js
});
