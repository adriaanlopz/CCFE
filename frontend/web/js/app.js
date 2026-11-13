import { api, cerrarSesion, entrar, onCaducada, sesion } from "./api.js";
import { acciones, estado } from "./estado.js";
import { avisar, esc, hace, pintarIconos } from "./util.js";
import * as alertas from "./vistas/alertas.js";
import * as detalle from "./vistas/detalle.js";
import * as estaciones from "./vistas/estaciones.js";
import * as fuentes from "./vistas/fuentes.js";
import * as mapa from "./vistas/mapa.js";
import * as trenes from "./vistas/trenes.js";

const VISTAS = { mapa, trenes, estaciones, alertas, fuentes };
const RAPIDOS = [["adrian.operador@trenops.es", "operador123", "Adrián · operador"], ["adrian.supervisor@trenops.es", "supervisor123", "Adrián · supervisor"]];
const INTERVALO_MS = 10000;
const $ = (id) => document.getElementById(id);

let temporizador = null;
let reloj = null;
let ocupado = false;
let vistas = null;

function mostrarAcceso() {
  clearInterval(temporizador);
  clearInterval(reloj);
  mapa.desmontar();
  $("aplicacion").hidden = true;
  $("acceso").hidden = false;
}

function prepararAcceso() {
  $("usuarios-rapidos").innerHTML = RAPIDOS.map(([email, clave, texto]) => `<button type="button" class="boton fantasma" data-email="${email}" data-clave="${clave}">${texto}</button>`).join("");
  $("usuarios-rapidos").onclick = (e) => {
    const boton = e.target.closest("button");
    if (!boton) return;
    $("email").value = boton.dataset.email;
    $("password").value = boton.dataset.clave;
    $("formulario-acceso").requestSubmit();
  };
  $("formulario-acceso").onsubmit = async (e) => {
    e.preventDefault();
    $("mensaje-acceso").textContent = "";
    try {
      iniciar(await entrar($("email").value.trim(), $("password").value));
    } catch (error) {
      $("mensaje-acceso").textContent = error.message;
    }
  };
}

async function iniciar(usuario) {
  estado.usuario = usuario;
  vistas = null;
  $("acceso").hidden = true;
  $("aplicacion").hidden = false;
  $("usuario-nombre").textContent = usuario.nombre;
  $("usuario-rol").textContent = usuario.rol;
  cambiarVista();
  await refrescar();
  clearInterval(temporizador);
  clearInterval(reloj);
  temporizador = setInterval(refrescar, INTERVALO_MS);
  reloj = setInterval(pintarReloj, 1000);
  pintarReloj();
}

async function refrescar() {
  if (ocupado || !estado.usuario) return;
  ocupado = true;
  try {
    const [lista, estadisticas, resumen, recientes] = await Promise.all([
      api("/trenes/trenes"), api("/trenes/estadisticas"), api("/alertas/alertas/resumen"), api("/alertas/alertas?limite=60"),
    ]);
    avisarNuevas(recientes);
    Object.assign(estado, { trenes: lista, estadisticas, resumenAlertas: resumen, alertas: recientes });
    pintar();
  } catch (error) {
    if (estado.usuario) avisar(error.message, "error");
  } finally {
    ocupado = false;
  }
}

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

function pintar() {
  pintarCabecera();
  pintarAlertas();
  VISTAS[estado.vista].actualizar();
  detalle.actualizar();
}

function pintarReloj() {
  const ahora = new Date();
  $("reloj-hora").textContent = ahora.toLocaleTimeString("es-ES");
  const e = estado.estadisticas;
  const segundos = e?.actualizado ? (Date.now() - new Date(e.actualizado)) / 1000 : Infinity;
  const vivo = e?.modo === "directo" && segundos < 90;
  $("punto-vivo").className = `punto-vivo ${e?.modo === "grabado" ? "" : vivo ? "vivo" : "caido"}`;
  $("reloj-estado").textContent = !e ? "conectando..." : e.modo === "grabado" ? "datos grabados" : vivo ? `en directo · ${hace(e.actualizado)}` : "sin datos recientes";
}

function indicador(titulo, valor, clase = "") {
  return `<div class="indicador ${clase}"><small>${titulo}</small><b>${valor}</b></div>`;
}

function pintarCabecera() {
  const e = estado.estadisticas;
  if (e) {
    const parados = e.por_estado.parado_via;
    $("indicadores").innerHTML = [
      indicador("En circulación", e.total),
      indicador("En marcha", e.por_estado.en_marcha),
      indicador("Parados en estación", e.por_estado.parado_estacion),
      indicador("Parados en vía", parados, parados ? "malo" : "bueno"),
      indicador("Puntualidad (≤5 min)", `${e.puntualidad}%`, e.puntualidad >= 85 ? "bueno" : e.puntualidad >= 70 ? "regular" : "malo"),
      indicador("Retraso medio", `${e.retraso_medio} min`, e.retraso_medio > 10 ? "regular" : ""),
      indicador("Retraso ≥30 min", e.retraso_grave, `extra ${e.retraso_grave ? "regular" : ""}`),
      indicador("Avisos Renfe", e.avisos_renfe, "extra"),
    ].join("");
  }
  const sinLeer = estado.resumenAlertas?.sin_leer || 0;
  $("contador-alertas").hidden = sinLeer === 0;
  $("contador-alertas").textContent = sinLeer > 99 ? "99+" : sinLeer;
}

function pintarAlertas() {
  if ($("panel-alertas").hidden) return;
  $("lista-alertas").innerHTML = estado.alertas.map((a) => `<div class="alerta ${esc(a.nivel)} ${a.leida ? "leida" : ""}"><b>${esc(a.titulo)}</b>${esc(a.mensaje)}<small>${hace(a.fecha)} · ${esc(a.tipo)}</small></div>`).join("")
    || '<p class="suave">Sin alertas</p>';
}

function cambiarVista() {
  const nombre = (location.hash || "#mapa").slice(1);
  const nueva = VISTAS[nombre] ? nombre : "mapa";
  if (estado.vista === "mapa" && nueva !== "mapa") mapa.desmontar();
  estado.vista = nueva;
  document.querySelectorAll("#navegacion a").forEach((a) => a.classList.toggle("activa", a.dataset.vista === estado.vista));
  VISTAS[estado.vista].montar($("vista"));
  VISTAS[estado.vista].actualizar();
}

function abrirDetalle(id) {
  estado.detalleId = id;
  $("panel-alertas").hidden = true;
  $("panel-detalle").hidden = false;
  $("detalle-cuerpo").innerHTML = '<div class="detalle"><p class="tenue">Cargando...</p></div>';
  detalle.actualizar();
  if (estado.vista === "mapa") mapa.actualizar();
}

function irAEstacion(estacion) {
  estado.estacionSeleccionada = estacion;
  location.hash = "#estaciones";
}

acciones.refrescar = refrescar;
acciones.abrirDetalle = abrirDetalle;
acciones.irAEstacion = irAEstacion;

pintarIconos();
window.addEventListener("hashchange", cambiarVista);
$("salir").onclick = () => { cerrarSesion(); estado.usuario = null; mostrarAcceso(); };
$("boton-alertas").onclick = () => {
  $("panel-detalle").hidden = true;
  detalle.cerrar();
  $("panel-alertas").hidden = !$("panel-alertas").hidden;
  pintarAlertas();
};
$("leer-alertas").onclick = async () => { await api("/alertas/alertas/leidas", { method: "PATCH" }); refrescar(); };
document.addEventListener("click", (e) => {
  const cerrar = e.target.closest("[data-cerrar]");
  if (!cerrar) return;
  $(cerrar.dataset.cerrar).hidden = true;
  if (cerrar.dataset.cerrar === "panel-detalle") detalle.cerrar();
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  $("panel-detalle").hidden = true;
  $("panel-alertas").hidden = true;
  detalle.cerrar();
});
onCaducada(() => { estado.usuario = null; mostrarAcceso(); avisar("La sesión ha caducado: vuelve a entrar", "aviso"); });

prepararAcceso();
const guardada = sesion();
if (guardada) iniciar(guardada);
else mostrarAcceso();
