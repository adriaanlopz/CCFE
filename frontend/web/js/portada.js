/* Portada pública: mapa con todos los trenes y cifras en directo, sin necesidad de entrar. */

import { api } from "./api.js";
import { Fondo, RedLineas, crearPanes } from "./mapa/fondos.js";
import { CapaTrenes } from "./mapa/trenes.js";
import { animarNumero, hace } from "./util.js";

const ESPANA = [[35.9, -9.4], [43.9, 4.4]];
const INTERVALO_MS = 10000;
const $ = (id) => document.getElementById(id);

let mapa = null;
let capa = null;
let temporizador = null;
let reloj = null;
let ultimo = null;

/** Ajusta el mapa de la portada a España. */
function encuadrar() {
  if (!mapa) return;
  mapa.invalidateSize();
  const ancho = mapa.getSize().x;
  mapa.fitBounds(ESPANA, { paddingTopLeft: [ancho > 980 ? ancho * 0.44 : 20, 80], paddingBottomRight: [30, 40], animate: false });
}

/** Pide los datos públicos de los trenes y repinta la portada. */
async function leer() {
  try {
    ultimo = await api("/trenes/publico");
    capa?.datos(ultimo.trenes, () => true);
    pintarCifras();
  } catch (error) {
    $("pc-estado").textContent = "Sin conexión con CCFE";
  }
}

/** Actualiza las cifras de la portada con animación. */
function pintarCifras() {
  if (!ultimo) return;
  animarNumero($("pc-total"), ultimo.total);
  animarNumero($("pc-marcha"), ultimo.por_estado.en_marcha);
  animarNumero($("pc-puntualidad"), ultimo.puntualidad, (v) => `${Math.round(v)}%`);
  pintarEstado();
}

/** Muestra si los datos son en directo o de una muestra grabada. */
function pintarEstado() {
  if (!ultimo) return;
  const grabado = ultimo.modo === "grabado";
  $("pc-estado").textContent = grabado ? "Muestra grabada de datos reales" : `En directo · Renfe ${hace(ultimo.actualizado)}`;
  $("pc-punto").className = `punto-vivo ${grabado ? "" : "vivo"}`;
}

/** Crea el mapa de la portada y empieza a actualizarlo. */
export function montarPortada(alEntrar) {
  if (mapa) return;
  const caja = $("portada-mapa");
  mapa = L.map(caja, {
    zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false,
    keyboard: false, touchZoom: false, zoomSnap: 0.5, attributionControl: true,
  });
  mapa.attributionControl.setPrefix(false).addAttribution("Datos: Renfe (CC BY 4.0)");
  crearPanes(mapa);
  encuadrar();
  new Fondo(mapa, () => {}).poner("oscuro");
  const red = new RedLineas(mapa);
  red.mostrar(true, "oscuro");
  capa = new CapaTrenes(mapa, caja, {
    alPulsar: () => alEntrar(), alPasar: () => {}, tono: () => "oscuro", atenuar: () => false, nombres: () => false, escala: 1.7,
    indice: () => red.indice,
  });
  leer();
  temporizador = setInterval(leer, INTERVALO_MS);
  reloj = setInterval(pintarEstado, 1000);
  window.addEventListener("resize", encuadrar);
}

/** Para las actualizaciones y quita el mapa de la portada. */
export function desmontarPortada() {
  clearInterval(temporizador);
  clearInterval(reloj);
  window.removeEventListener("resize", encuadrar);
  if (capa) capa.destruir();
  if (mapa) mapa.remove();
  mapa = null;
  capa = null;
}
