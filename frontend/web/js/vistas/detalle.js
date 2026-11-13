import { api } from "../api.js";
import { estado } from "../estado.js";
import { chipCategoria, chipEstado, chipLinea, esc, hace, hora, textoRetraso } from "../util.js";
import * as mapa from "./mapa.js";

const $ = (id) => document.getElementById(id);
let ultimo = null;

function dato(titulo, valor, extra = "") {
  return `<div class="dato"><small>${titulo}</small><b>${valor}</b>${extra ? `<br><small>${extra}</small>` : ""}</div>`;
}

function paradas(detalle) {
  if (!detalle.recorrido?.length) {
    return detalle.categoria === "cercanias"
      ? '<p class="tenue">Renfe no publica el recorrido de Cercanías en tiempo real; se muestra la próxima parada.</p>'
      : '<p class="tenue">Sin recorrido publicado para este tren.</p>';
  }
  const siguiente = detalle.recorrido.findIndex((p) => !p.pasada);
  return `<ul class="paradas">${detalle.recorrido.map((p, i) => `
    <li class="${p.pasada ? "pasada" : i === siguiente ? "siguiente" : ""}">
      <span>${esc(p.nombre || p.codigo)}</span>
      <span class="num tenue">${esc(p.llegada || p.salida || "")}</span>
      <span class="num ${p.estimada && p.estimada !== (p.llegada || p.salida) ? "retraso" : ""}">${esc(p.estimada || "")}</span>
    </li>`).join("")}</ul>`;
}

function pintar(detalle) {
  $("detalle-titulo").textContent = detalle.titulo;
  const recorrido = detalle.origen && detalle.destino ? `${esc(detalle.origen)} → ${esc(detalle.destino)}` : esc(detalle.destino || "Recorrido sin publicar");
  $("detalle-cuerpo").innerHTML = `
    <div class="detalle">
      <div>${chipCategoria(detalle)} ${chipLinea(detalle)} ${chipEstado(detalle.estado)}</div>
      <div class="detalle-ruta">${recorrido}</div>
      <div class="datos">
        ${dato("Retraso", textoRetraso(detalle.retraso_min))}
        ${dato("Velocidad", detalle.estado !== "en_marcha" ? "0 km/h" : !(detalle.velocidad_kmh >= 1) ? "-" : `${Math.round(detalle.velocidad_kmh)} km/h`, "estimada por GPS")}
        ${dato("Parado", detalle.estado === "en_marcha" ? "-" : `${Math.round(detalle.segundos_parado / 60)} min`)}
        ${dato("Anterior", esc(detalle.estacion_anterior || "-"))}
        ${dato("Siguiente", esc(detalle.estacion_siguiente || "-"), detalle.hora_llegada_siguiente ? `llegada ${hora(detalle.hora_llegada_siguiente)}` : detalle.via ? `vía ${esc(detalle.via)}` : "")}
        ${dato("Material", esc(detalle.material?.join(" + ") || "-"), detalle.material?.length > 1 ? "doble composición" : "")}
      </div>
      <div class="linea">
        <button class="boton" id="det-centrar">Centrar en el mapa</button>
        <button class="boton ${estado.seguir ? "activo" : ""}" id="det-seguir">${estado.seguir ? "Siguiendo" : "Seguir tren"}</button>
        <span class="tenue">Posición ${hace(detalle.actualizado)}${detalle.accesible ? " · accesible" : ""}</span>
      </div>
    </div>
    <div class="seccion"><h4>Recorrido</h4>${paradas(detalle)}</div>`;
  $("det-centrar").onclick = () => { if (location.hash !== "#mapa") location.hash = "#mapa"; setTimeout(() => mapa.centrarEn(detalle.lat, detalle.lon), 150); };
  $("det-seguir").onclick = () => { estado.seguir = !estado.seguir; pintar(detalle); if (estado.seguir) mapa.centrarEn(detalle.lat, detalle.lon); };
}

export async function actualizar() {
  if (!estado.detalleId || $("panel-detalle").hidden) return;
  try {
    ultimo = await api(`/trenes/trenes/${encodeURIComponent(estado.detalleId)}`);
    pintar(ultimo);
    mapa.mostrarRecorrido(ultimo);
  } catch (error) {
    $("detalle-cuerpo").innerHTML = `<div class="detalle"><p class="error">${esc(error.message)}</p></div>`;
    mapa.limpiarRecorrido();
  }
}

export function cerrar() {
  estado.detalleId = null;
  estado.seguir = false;
  ultimo = null;
  mapa.limpiarRecorrido();
}
