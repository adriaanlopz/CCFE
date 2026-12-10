/* Arranque del panel: acceso, cabecera con indicadores, refresco periódico y cambio de vistas. */

import { api, cerrarSesion, entrar, entrarComoInvitado, onCaducada, sesion } from "./api.js";
import { acciones, estado } from "./estado.js";
import { desmontarPortada, montarPortada } from "./portada.js";
import { animarNumero, avisar, esc, hace, miniGrafica, pintarIconos } from "./util.js";
import * as incidencias from "./vistas/incidencias.js";
import * as detalle from "./vistas/detalle.js";
import * as mapa from "./vistas/mapa.js";
import * as trenes from "./vistas/trenes.js";

const VISTAS = { mapa, trenes, incidencias };
const ALIAS = { alertas: "incidencias" };
const ROLES = { supervisor: "Supervisor", operador: "Operador", mantenimiento: "Mantenimiento", consulta: "Consulta" };
const INTERVALO_MS = 5000;
const TIPOS_ALERTA = { retraso: "Retraso", parado_via: "Parado en vía", fuente: "Fuente de datos", sistema: "Sistema" };
const PUNTOS_MINI = 120;
const KPIS = [
  ["total", "En circulación"],
  ["en_marcha", "En marcha"],
  ["parado_estacion", "En estación"],
  ["parado_via", "Parados en vía"],
  ["puntualidad", "Puntualidad"],
  ["retraso_medio", "Retraso medio"],
];
const $ = (id) => document.getElementById(id);

let temporizador = null;
let reloj = null;
let ocupado = false;
let vistas = null;

/** Vuelve a la portada pública y para el refresco del panel. */
function mostrarAcceso() {
  clearInterval(temporizador);
  clearInterval(reloj);
  mapa.desmontar();
  $("aplicacion").hidden = true;
  $("portada").hidden = false;
  history.replaceState(null, "", location.pathname);
  montarPortada(abrirAcceso);
}

/** Abre la ventana de inicio de sesión. */
function abrirAcceso() {
  $("acceso").hidden = false;
  $("mensaje-acceso").textContent = "";
  setTimeout(() => $("email").focus(), 50);
}

/** Cierra la ventana de inicio de sesión. */
function cerrarAcceso() {
  $("acceso").hidden = true;
}

/** Conecta el formulario de acceso y el botón de invitado. */
function prepararAcceso() {
  $("formulario-acceso").onsubmit = async (e) => {
    e.preventDefault();
    $("mensaje-acceso").textContent = "";
    try {
      iniciar(await entrar($("email").value.trim(), $("password").value));
    } catch (error) {
      $("mensaje-acceso").textContent = error.message;
    }
  };
  $("entrar-invitado").onclick = async () => {
    const boton = $("entrar-invitado");
    $("mensaje-acceso").textContent = "";
    boton.disabled = true;
    try {
      iniciar(await entrarComoInvitado());
    } catch (error) {
      $("mensaje-acceso").textContent = error.message;
    } finally {
      boton.disabled = false;
    }
  };
}

/** Crea los indicadores de la cabecera y conecta sus botones. */
function prepararCabecera() {
  $("indicadores").innerHTML = KPIS.map(([clave, titulo]) => `
    <div class="kpi" data-kpi="${clave}"><small>${titulo}</small><div class="kpi-fila"><b data-valor="">-</b><span class="kpi-mini"></span></div></div>`).join("");
}

/** Abre el panel para el usuario y empieza el refresco periódico. */
async function iniciar(usuario) {
  estado.usuario = usuario;
  vistas = null;
  $("acceso").hidden = true;
  $("portada").hidden = true;
  desmontarPortada();
  $("aplicacion").hidden = false;
  $("usuario-nombre").textContent = usuario.nombre;
  $("usuario-rol").textContent = ROLES[usuario.rol] || usuario.rol;
  $("usuario-avatar").textContent = (usuario.nombre || "?").trim().charAt(0).toUpperCase();
  prepararCabecera();
  cambiarVista();
  await refrescar();
  clearInterval(temporizador);
  clearInterval(reloj);
  temporizador = setInterval(refrescar, INTERVALO_MS);
  reloj = setInterval(pintarReloj, 250);
  pintarReloj();
}

/** Pide trenes, estadísticas, alertas e incidencias y repinta lo que esté a la vista. */
async function refrescar() {
  if (ocupado || !estado.usuario) return;
  ocupado = true;
  try {
    const [lista, estadisticas, resumen, recientes] = await Promise.all([
      api("/trenes/trenes"), api("/trenes/estadisticas"), api("/alertas/alertas/resumen"), api("/alertas/alertas?limite=60"),
    ]);
    const activas = await api("/incidencias/incidencias?activas=true").catch(() => estado.incidencias || []);
    avisarNuevas(recientes);
    Object.assign(estado, { trenes: lista, estadisticas, resumenAlertas: resumen, alertas: recientes, incidencias: activas, ultimaLectura: Date.now() });
    pintar();
  } catch (error) {
    if (estado.usuario) avisar(error.message, "error");
  } finally {
    ocupado = false;
  }
}

/** Muestra un aviso por cada alerta nueva desde el último refresco. */
function avisarNuevas(recientes) {
  if (vistas === null) {
    vistas = new Set(recientes.map((a) => a.id));
    return;
  }
  recientes.filter((a) => !vistas.has(a.id)).reverse().forEach((a) => {
    vistas.add(a.id);
    if (a.nivel !== "info") avisar(`${a.titulo}. ${a.mensaje}`, a.nivel);
  });
}

/** Repinta la cabecera, la navegación, las alertas y la vista activa. */
function pintar() {
  pintarCabecera();
  pintarNavegacion();
  pintarAlertas();
  VISTAS[estado.vista].actualizar();
  detalle.actualizar();
}

/** Actualiza el reloj de la cabecera. */
function pintarReloj() {
  const ahora = new Date();
  $("reloj-hora").textContent = ahora.toLocaleTimeString("es-ES");
  $("reloj-fecha").textContent = ahora.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
  const e = estado.estadisticas;
  const segundos = e?.actualizado ? (Date.now() - new Date(e.actualizado)) / 1000 : Infinity;
  const vivo = e?.modo === "directo" && segundos < 90;
  $("punto-vivo").className = `punto-vivo ${e?.modo === "grabado" ? "" : vivo ? "vivo" : "caido"}`;
  $("reloj-estado").textContent = !e ? "conectando..." : e.modo === "grabado" ? "datos grabados" : vivo ? `En directo · Renfe ${hace(e.actualizado)}` : "sin datos recientes";
  const avance = estado.ultimaLectura ? Math.min(1, (Date.now() - estado.ultimaLectura) / INTERVALO_MS) : 0;
  $("progreso-ciclo").style.transform = `scaleX(${avance})`;
}

/** Actualiza los indicadores de la cabecera. */
function pintarCabecera() {
  const e = estado.estadisticas;
  if (!e) return;
  const valores = {
    total: e.total, en_marcha: e.por_estado.en_marcha, parado_estacion: e.por_estado.parado_estacion,
    parado_via: e.por_estado.parado_via, puntualidad: e.puntualidad, retraso_medio: e.retraso_medio,
  };
  for (const [clave] of KPIS) {
    const caja = document.querySelector(`[data-kpi="${clave}"]`);
    if (!caja) continue;
    const formato = clave === "puntualidad" ? (v) => `${Math.round(v)}%` : clave === "retraso_medio" ? (v) => `${v.toFixed(1)} min` : undefined;
    animarNumero(caja.querySelector("b"), valores[clave], formato);
    const serie = (e.serie || []).slice(-PUNTOS_MINI).map((p) => p[clave]).filter((v) => typeof v === "number");
    caja.querySelector(".kpi-mini").innerHTML = miniGrafica(serie);
    if (serie.length > 1) caja.title = `Última media hora: mínimo ${Math.round(Math.min(...serie) * 10) / 10}, máximo ${Math.round(Math.max(...serie) * 10) / 10}`;
  }
  const via = document.querySelector('[data-kpi="parado_via"]');
  via.className = `kpi ${e.por_estado.parado_via ? "malo" : "bueno"}`;
  const puntual = document.querySelector('[data-kpi="puntualidad"]');
  puntual.className = `kpi ${e.puntualidad >= 85 ? "bueno" : e.puntualidad >= 70 ? "regular" : "malo"}`;
  document.querySelector('[data-kpi="retraso_medio"]').className = `kpi ${e.retraso_medio > 10 ? "regular" : ""}`;
  const sinLeer = estado.resumenAlertas?.sin_leer || 0;
  $("contador-alertas").hidden = sinLeer === 0;
  $("contador-alertas").textContent = sinLeer > 99 ? "99+" : sinLeer;
}

/** Actualiza los contadores del menú. */
function pintarNavegacion() {
  $("insignia-trenes").textContent = estado.trenes.length || "";
  const sinLeer = estado.resumenAlertas?.sin_leer || 0;
  const activas = (estado.incidencias || []).length;
  $("insignia-incidencias").hidden = activas === 0;
  $("insignia-incidencias").textContent = activas;
  $("insignia-incidencias").title = `${activas} incidencias activas · ${sinLeer} alertas sin leer`;
  $("nav-modo").textContent = estado.estadisticas?.modo === "grabado" ? "modo grabado" : "en directo";
  $("nav-modo").className = `modo ${estado.estadisticas?.modo === "grabado" ? "grabado" : ""}`;
}

/** Pinta la lista de alertas del panel lateral. */
function pintarAlertas() {
  if ($("panel-alertas").hidden) return;
  $("lista-alertas").innerHTML = estado.alertas.map((a) => `<div class="alerta ${esc(a.nivel)} ${a.leida ? "leida" : ""}" ${a.tren_id ? `data-tren="${esc(a.tren_id)}"` : ""}><b>${esc(a.titulo)}</b><p>${esc(a.mensaje)}</p><small>${hace(a.fecha)} · ${esc(TIPOS_ALERTA[a.tipo] || a.tipo)}</small></div>`).join("")
    || '<p class="vacio">Sin alertas</p>';
}

/** Monta la vista que indica la dirección (#mapa, #trenes o #incidencias). */
function cambiarVista() {
  if (!estado.usuario) return;
  const nombre = (location.hash || "#mapa").slice(1);
  const pedida = ALIAS[nombre] || nombre;
  const nueva = VISTAS[pedida] ? pedida : "mapa";
  if (estado.vista === "mapa" && nueva !== "mapa") mapa.desmontar();
  estado.vista = nueva;
  document.querySelectorAll("#navegacion a").forEach((a) => a.classList.toggle("activa", a.dataset.vista === estado.vista));
  const contenedor = $("vista");
  contenedor.classList.remove("entrando");
  void contenedor.offsetWidth;
  contenedor.classList.add("entrando");
  VISTAS[estado.vista].montar(contenedor);
  VISTAS[estado.vista].actualizar();
  if (nueva === "mapa" && estado.detalle) mapa.mostrarRecorrido(estado.detalle);
}

/** Abre la ficha de un tren. */
function abrirDetalle(id) {
  if (!id) return;
  if (estado.detalleId !== id) {
    estado.seguir = false;
    estado.detalle = null;
  }
  estado.detalleId = id;
  $("panel-alertas").hidden = true;
  $("panel-detalle").hidden = false;
  if (!estado.detalle) $("detalle-cuerpo").innerHTML = '<div class="detalle"><div class="cargando"></div></div>';
  detalle.actualizar();
  if (estado.vista === "mapa") mapa.actualizar();
}

/** Cierra la ficha del tren. */
function cerrarDetalle() {
  $("panel-detalle").hidden = true;
  detalle.cerrar();
  if (estado.vista === "mapa") mapa.actualizar();
}

acciones.refrescar = refrescar;
acciones.abrirDetalle = abrirDetalle;
acciones.enfocarIncidencia = (id) => mapa.enfocarIncidencia(id);

pintarIconos();
window.addEventListener("hashchange", cambiarVista);
$("salir").onclick = () => { cerrarSesion(); estado.usuario = null; mostrarAcceso(); };
$("boton-alertas").onclick = () => {
  cerrarDetalle();
  $("panel-alertas").hidden = !$("panel-alertas").hidden;
  pintarAlertas();
};
$("lista-alertas").onclick = (e) => {
  const tren = e.target.closest("[data-tren]");
  if (tren) abrirDetalle(tren.dataset.tren);
};
$("leer-alertas").onclick = async () => { await api("/alertas/alertas/leidas", { method: "PATCH" }); refrescar(); };
document.addEventListener("click", (e) => {
  const cerrar = e.target.closest("[data-cerrar]");
  if (!cerrar) return;
  if (cerrar.dataset.cerrar === "panel-detalle") cerrarDetalle();
  else $(cerrar.dataset.cerrar).hidden = true;
});
document.querySelectorAll("[data-entrar]").forEach((b) => { b.onclick = abrirAcceso; });
$("cerrar-acceso").onclick = cerrarAcceso;
$("acceso").onclick = (e) => { if (e.target === $("acceso")) cerrarAcceso(); };
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("acceso").hidden) cerrarAcceso();
  if (e.key === "Escape") {
    $("panel-alertas").hidden = true;
    incidencias.cerrarFormulario();
    if (!$("panel-detalle").hidden) cerrarDetalle();
  }
  if (e.key === "/" && estado.vista === "mapa" && document.activeElement?.tagName !== "INPUT") {
    e.preventDefault();
    $("mapa-buscar")?.focus();
  }
});
onCaducada(() => { estado.usuario = null; mostrarAcceso(); avisar("La sesión ha caducado: vuelve a entrar", "aviso"); });

prepararAcceso();
const guardada = sesion();
if (guardada) iniciar(guardada);
else mostrarAcceso();
