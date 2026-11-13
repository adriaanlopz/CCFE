import { api } from "../api.js";
import { acciones, estado, pasaFiltros } from "../estado.js";
import { CATEGORIAS, COLORES, ESTADOS, chipEstado, colorTren, esc, hace, textoRetraso } from "../util.js";

const CENTRO = [40.2, -3.7];
const DURACION_ANIMACION = 1500;
let mapa = null;
let marcadores = new Map();
let capaEstaciones = null;
let capaRecorrido = null;
let capaVias = null;
let vistaGuardada = null;

function svgTren(tren) {
  const color = colorTren(tren);
  const borde = tren.estado === "parado_via" ? "#e5685c" : (tren.retraso_min || 0) >= 15 ? "#e3a93b" : tren.estado === "parado_estacion" ? "#98a3ad" : "#0d1013";
  const grosor = tren.estado === "parado_via" || (tren.retraso_min || 0) >= 15 ? 2.5 : 1.5;
  const flecha = tren.rumbo === null || tren.rumbo === undefined || tren.estado !== "en_marcha" ? ""
    : `<g transform="rotate(${tren.rumbo})"><path d="M0,-11 L4.5,-5 L-4.5,-5 Z" fill="${color}"/></g>`;
  const opacidad = tren.estado === "sin_senal" ? 0.45 : 1;
  return `<svg width="24" height="24" viewBox="-12 -12 24 24" style="opacity:${opacidad}">${flecha}<circle r="5.5" fill="${color}" stroke="${borde}" stroke-width="${grosor}"/></svg>`;
}

function icono(tren) {
  return L.divIcon({ className: "tren-icono", html: svgTren(tren), iconSize: [24, 24], iconAnchor: [12, 12] });
}

function textoTooltip(tren) {
  const recorrido = tren.origen && tren.destino ? `${tren.origen} → ${tren.destino}` : tren.destino || "";
  return `<b>${esc(tren.titulo)}</b><br>${esc(recorrido)}<br>${chipEstado(tren.estado)} · ${textoRetraso(tren.retraso_min)}`;
}

function animar(marcador, destino) {
  const origen = marcador.getLatLng();
  if (origen.distanceTo(destino) < 5 || origen.distanceTo(destino) > 30000) {
    marcador.setLatLng(destino);
    return;
  }
  const inicio = performance.now();
  const paso = (ahora) => {
    const t = Math.min(1, (ahora - inicio) / DURACION_ANIMACION);
    marcador.setLatLng([origen.lat + (destino.lat - origen.lat) * t, origen.lng + (destino.lng - origen.lng) * t]);
    if (t < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

function filtrosHtml() {
  const f = estado.filtros;
  return `
    <input type="search" id="mapa-buscar" placeholder="Buscar tren, línea o estación" value="${esc(f.texto)}">
    <h4>Tipo de tren</h4>
    ${Object.entries(CATEGORIAS).map(([clave, texto]) => `<label><input type="checkbox" data-categoria="${clave}" ${f.categorias.has(clave) ? "checked" : ""}><span class="punto" style="background:${COLORES[clave]}"></span>${texto}<b data-cuenta-categoria="${clave}">0</b></label>`).join("")}
    <hr><h4>Estado</h4>
    ${Object.entries(ESTADOS).map(([clave, texto]) => `<label><input type="checkbox" data-estado="${clave}" ${f.estados.has(clave) ? "checked" : ""}>${texto}<b data-cuenta-estado="${clave}">0</b></label>`).join("")}
    <hr>
    <label><input type="checkbox" id="mapa-retraso" ${f.soloRetraso ? "checked" : ""}>Solo con 15 min o más de retraso</label>
    <label><input type="checkbox" id="mapa-estaciones" ${f.estaciones ? "checked" : ""}>Mostrar estaciones</label>
    <label><input type="checkbox" id="mapa-vias" ${f.vias ? "checked" : ""}>Mostrar vías de tren</label>`;
}

export function montar(destino) {
  destino.classList.add("sin-margen");
  destino.innerHTML = `<div class="mapa-contenedor"><div id="mapa"></div>
    <div class="capa-mapa filtros-mapa" id="mapa-filtros">${filtrosHtml()}</div>
    <div class="capa-mapa estado-datos" id="mapa-estado"></div></div>`;
  if (mapa) mapa.remove();
  marcadores = new Map();
  capaEstaciones = null;
  capaRecorrido = null;
  capaVias = null;
  mapa = L.map("mapa", { zoomControl: false, preferCanvas: true, worldCopyJump: false }).setView(vistaGuardada?.centro || CENTRO, vistaGuardada?.zoom || 6);
  L.control.zoom({ position: "topright" }).addTo(mapa);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19, className: "teselas-oscuras",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Datos: Renfe (CC BY 4.0)',
  }).addTo(mapa);
  capaVias = L.tileLayer("https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png", {
    maxZoom: 19, subdomains: "abc", opacity: 0.35, className: "teselas-vias",
    attribution: 'Vías: <a href="https://www.openrailwaymap.org/">OpenRailwayMap</a> (CC BY-SA)',
  });
  if (estado.filtros.vias) capaVias.addTo(mapa);
  mapa.on("moveend", () => { vistaGuardada = { centro: mapa.getCenter(), zoom: mapa.getZoom() }; });
  mapa.on("dragstart", () => { estado.seguir = false; });
  const filtros = destino.querySelector("#mapa-filtros");
  L.DomEvent.disableClickPropagation(filtros);
  L.DomEvent.disableScrollPropagation(filtros);
  filtros.addEventListener("change", (e) => {
    const f = estado.filtros;
    if (e.target.dataset.categoria) e.target.checked ? f.categorias.add(e.target.dataset.categoria) : f.categorias.delete(e.target.dataset.categoria);
    if (e.target.dataset.estado) e.target.checked ? f.estados.add(e.target.dataset.estado) : f.estados.delete(e.target.dataset.estado);
    if (e.target.id === "mapa-retraso") f.soloRetraso = e.target.checked;
    if (e.target.id === "mapa-estaciones") { f.estaciones = e.target.checked; pintarEstaciones(); }
    if (e.target.id === "mapa-vias") { f.vias = e.target.checked; f.vias ? capaVias.addTo(mapa) : capaVias.remove(); }
    actualizar();
  });
  filtros.querySelector("#mapa-buscar").addEventListener("input", (e) => { estado.filtros.texto = e.target.value.trim(); actualizar(); });
  pintarEstaciones();
  setTimeout(() => mapa && mapa.invalidateSize(), 50);
}

async function pintarEstaciones() {
  if (!mapa) return;
  if (!estado.filtros.estaciones) {
    if (capaEstaciones) capaEstaciones.remove();
    return;
  }
  if (!capaEstaciones) {
    try {
      const estaciones = await api("/red/estaciones?servicio=ld");
      capaEstaciones = L.layerGroup(estaciones.map((e) => L.circleMarker([e.lat, e.lon], { radius: 2.5, color: "#69757f", weight: 1, fillColor: "#98a3ad", fillOpacity: 0.8 })
        .bindTooltip(esc(e.nombre), { direction: "top" })
        .on("click", () => acciones.irAEstacion(e))));
    } catch (error) {
      return;
    }
  }
  if (mapa && estado.filtros.estaciones) capaEstaciones.addTo(mapa);
}

export function actualizar() {
  if (!mapa) return;
  const visibles = estado.trenes.filter((t) => t.lat !== null && pasaFiltros(t));
  const ids = new Set(visibles.map((t) => t.id));
  for (const [id, marcador] of marcadores) {
    if (!ids.has(id)) {
      marcador.remove();
      marcadores.delete(id);
    }
  }
  for (const tren of visibles) {
    let marcador = marcadores.get(tren.id);
    if (!marcador) {
      marcador = L.marker([tren.lat, tren.lon], { icon: icono(tren), riseOnHover: true })
        .bindTooltip(textoTooltip(tren), { direction: "top", offset: [0, -8] })
        .on("click", () => acciones.abrirDetalle(tren.id))
        .addTo(mapa);
      marcadores.set(tren.id, marcador);
    } else {
      marcador.setIcon(icono(tren));
      marcador.setTooltipContent(textoTooltip(tren));
      animar(marcador, L.latLng(tren.lat, tren.lon));
    }
    if (tren.id === estado.detalleId) marcador.setZIndexOffset(1000);
  }
  document.querySelectorAll("[data-cuenta-categoria]").forEach((n) => { n.textContent = estado.trenes.filter((t) => t.categoria === n.dataset.cuentaCategoria).length; });
  document.querySelectorAll("[data-cuenta-estado]").forEach((n) => { n.textContent = estado.trenes.filter((t) => t.estado === n.dataset.cuentaEstado).length; });
  const caja = document.getElementById("mapa-estado");
  if (caja) caja.innerHTML = `${visibles.length} de ${estado.trenes.length} trenes en el mapa · datos de Renfe ${hace(estado.estadisticas?.actualizado)}${estado.estadisticas?.modo === "grabado" ? " · <b>modo grabado</b>" : ""}`;
  if (estado.seguir && estado.detalleId) {
    const tren = estado.trenes.find((t) => t.id === estado.detalleId);
    if (tren) mapa.panTo([tren.lat, tren.lon]);
  }
}

export function mostrarRecorrido(detalle) {
  if (!mapa) return;
  if (capaRecorrido) capaRecorrido.remove();
  const capas = [];
  if (detalle.trazado?.length) capas.push(L.polyline(detalle.trazado, { color: colorTren(detalle), weight: 3, opacity: 0.55 }));
  if (detalle.historial?.length > 1) capas.push(L.polyline(detalle.historial, { color: "#dfe5ea", weight: 2, opacity: 0.8, dashArray: "4 4" }));
  capaRecorrido = L.layerGroup(capas).addTo(mapa);
}

export function limpiarRecorrido() {
  if (capaRecorrido) capaRecorrido.remove();
  capaRecorrido = null;
}

export function centrarEn(lat, lon, zoom = 11) {
  if (mapa) mapa.flyTo([lat, lon], Math.max(mapa.getZoom(), zoom), { duration: 0.8 });
}

export function desmontar() {
  if (mapa) {
    vistaGuardada = { centro: mapa.getCenter(), zoom: mapa.getZoom() };
    mapa.remove();
  }
  mapa = null;
  marcadores = new Map();
}
