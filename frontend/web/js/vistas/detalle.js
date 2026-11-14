import { api } from "../api.js";
import { acciones, estado } from "../estado.js";
import { chipCategoria, chipEstado, chipLinea, esc, graficaSerie, hace, hora, icono, textoRetraso, velocidadTexto } from "../util.js";
import * as mapa from "./mapa.js";

const $ = (id) => document.getElementById(id);

function dato(titulo, valor, extra = "") {
  return `<div class="dato"><small>${titulo}</small><b>${valor}</b>${extra ? `<em>${extra}</em>` : ""}</div>`;
}

const RUMBOS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];

function cardinal(grados) {
  return grados === null || grados === undefined ? "-" : RUMBOS[Math.round(grados / 45) % 8];
}

function minutosHasta(horaTexto) {
  if (!horaTexto) return null;
  const [h, m] = horaTexto.split(":").map(Number);
  const ahora = new Date();
  const objetivo = new Date(ahora);
  objetivo.setHours(h, m, 0, 0);
  let minutos = Math.round((objetivo - ahora) / 60000);
  if (minutos < -720) minutos += 1440;
  if (minutos > 720) minutos -= 1440;
  return minutos;
}

function cuentaAtras(minutos) {
  if (minutos === null) return "";
  if (minutos <= 0) return "llegando";
  if (minutos < 60) return `en ${minutos} min`;
  return `en ${Math.floor(minutos / 60)} h ${minutos % 60} min`;
}

function progreso(detalle) {
  const paradas = detalle.recorrido || [];
  if (paradas.length < 2) return "";
  const pasadas = paradas.filter((p) => p.pasada).length;
  const porcentaje = Math.round((Math.max(0, pasadas - 1) / (paradas.length - 1)) * 100);
  return `<div class="progreso-viaje">
    <div class="progreso-extremos"><span>${esc(paradas[0].nombre)}<small>${esc(paradas[0].salida || paradas[0].llegada || "")}</small></span>
      <span>${esc(paradas[paradas.length - 1].nombre)}<small>${esc(paradas[paradas.length - 1].estimada || paradas[paradas.length - 1].llegada || "")}</small></span></div>
    <div class="progreso-barra" style="--c:#e9edf1"><i style="width:${porcentaje}%"></i></div>
    <small class="tenue">${pasadas} de ${paradas.length} paradas hechas</small></div>`;
}

function paradas(detalle) {
  if (!detalle.recorrido?.length) {
    return detalle.categoria === "cercanias"
      ? `<p class="tenue">Renfe no publica las paradas de Cercanías en tiempo real. En el mapa se dibuja el trazado de la línea ${esc(detalle.linea || "")}.</p>`
      : '<p class="tenue">Renfe no ha publicado el recorrido de este tren.</p>';
  }
  const siguiente = detalle.recorrido.findIndex((p) => !p.pasada);
  return `<ol class="linea-tiempo" style="--c:#e9edf1">${detalle.recorrido.map((p, i) => {
    const retrasada = p.estimada && p.estimada !== (p.llegada || p.salida);
    const proxima = siguiente >= 0 && i >= siguiente && i < siguiente + 3;
    const cuenta = proxima ? cuentaAtras(minutosHasta(p.estimada || p.llegada || p.salida)) : "";
    return `<li class="${p.pasada ? "pasada" : i === siguiente ? "siguiente" : ""}">
      <span class="nombre">${esc(p.nombre || p.codigo)}${cuenta ? `<small class="cuenta">${cuenta}</small>` : ""}</span>
      <span class="horas"><span class="programada ${retrasada ? "tachada" : ""}">${esc(p.llegada || p.salida || "")}</span>${retrasada ? `<span class="estimada">${esc(p.estimada)}</span>` : ""}</span>
    </li>`;
  }).join("")}</ol>`;
}

function pintar(detalle) {
  $("detalle-titulo").innerHTML = `${chipLinea(detalle)}<span>${esc(detalle.titulo)}</span>`;
  const recorrido = detalle.origen && detalle.destino ? `${esc(detalle.origen)} <span class="flecha">→</span> ${esc(detalle.destino)}` : esc(detalle.destino || "Recorrido sin publicar");
  $("detalle-cuerpo").innerHTML = `
    <div class="detalle">
      <div class="detalle-chips">${chipCategoria(detalle)} ${chipEstado(detalle.estado)}${detalle.accesible ? '<span class="etiqueta">Accesible</span>' : ""}</div>
      <div class="detalle-ruta">${recorrido}</div>
      ${progreso(detalle)}
      <div class="acciones-detalle">
        <button class="boton ${estado.seguir ? "activo" : "primario"}" id="det-seguir">${icono("seguir")}${estado.seguir ? "Siguiendo en el mapa" : "Seguir en el mapa"}</button>
        <button class="boton" id="det-centrar">${icono("pin")}Centrar</button>
      </div>
      <div class="datos">
        ${dato("Retraso", textoRetraso(detalle.retraso_min))}
        ${dato("Velocidad", velocidadTexto(detalle), "estimada por GPS")}
        ${dato("Parado", detalle.estado === "en_marcha" ? "-" : `${Math.round(detalle.segundos_parado / 60)} min`)}
        ${dato("Anterior", esc(detalle.estacion_anterior || "-"))}
        ${dato("Siguiente", esc(detalle.estacion_siguiente || "-"), detalle.hora_llegada_siguiente ? `${hora(detalle.hora_llegada_siguiente)} · ${cuentaAtras(minutosHasta(hora(detalle.hora_llegada_siguiente)))}` : detalle.via ? `vía ${esc(detalle.via)}` : "")}
        ${dato("Material", esc(detalle.material?.join(" + ") || "-"), detalle.material?.length > 1 ? "doble composición" : "")}
      </div>
      <p class="tenue pie-detalle">${icono("reloj")}Posición GPS ${hace(detalle.actualizado)} · ${detalle.lat?.toFixed(4)}, ${detalle.lon?.toFixed(4)} · rumbo ${cardinal(detalle.rumbo)}${detalle.via ? ` · vía ${esc(detalle.via)}` : ""}</p>
    </div>
    <div class="seccion"><h4>Evolución del retraso</h4>${graficaSerie(detalle.serie_retraso, "min")}</div>
    <div class="seccion"><h4>Velocidad medida por GPS</h4>${graficaSerie(detalle.serie_velocidad, "km/h")}</div>
    <div class="seccion"><h4>Recorrido</h4>${paradas(detalle)}</div>`;
  $("det-centrar").onclick = () => irAlMapa(() => mapa.centrarEn(detalle.lat, detalle.lon, 12));
  $("det-seguir").onclick = () => irAlMapa(() => mapa.seguir(!estado.seguir));
}

function irAlMapa(accion) {
  if (location.hash !== "#mapa" && location.hash !== "") {
    location.hash = "#mapa";
    setTimeout(() => { if (estado.detalle) mapa.mostrarRecorrido(estado.detalle); accion(); }, 250);
  } else {
    accion();
  }
}

export async function actualizar() {
  if (!estado.detalleId || $("panel-detalle").hidden) return;
  const id = estado.detalleId;
  try {
    const detalle = await api(`/trenes/trenes/${encodeURIComponent(id)}`);
    if (estado.detalleId !== id) return;
    estado.detalle = detalle;
    pintar(detalle);
    mapa.mostrarRecorrido(detalle);
  } catch (error) {
    $("detalle-cuerpo").innerHTML = `<div class="detalle"><p class="error">${esc(error.message)}</p></div>`;
    mapa.limpiarRecorrido();
  }
}

export function repintar() {
  if (estado.detalle && !$("panel-detalle").hidden) pintar(estado.detalle);
}

export function cerrar() {
  estado.detalleId = null;
  estado.detalle = null;
  estado.seguir = false;
  mapa.limpiarRecorrido();
}

acciones.seguirCambiado = repintar;
