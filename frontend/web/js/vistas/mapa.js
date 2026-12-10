/* Vista del mapa: capas, filtros, buscador, trenes animados, incidencias y recorrido del tren elegido. */

import { api } from "../api.js";
import { acciones, estado, pasaFiltros, trenPorId } from "../estado.js";
import { CapaEstaciones, CapaVias, FONDOS, Fondo, RedLineas, crearPanes, geometriaForma } from "../mapa/fondos.js";
import { CapaTrenes } from "../mapa/trenes.js";
import { CATEGORIAS, COLORES, ESTADOS, avisar, chipCategoria, chipEstado, chipLinea, colorTren, esc, guardarPreferencia, hace, hora, icono, textoRetraso, velocidadTexto } from "../util.js";

const ESPANA = [[35.9, -9.4], [43.9, 4.4]];
const MARGEN_ESPANA = { paddingTopLeft: [320, 30], paddingBottomRight: [70, 30] };
const ZOOM_SEGUIR = 12;
const TREN_SVG = "M0,-7 Q2.6,-7 2.6,-3.2 L2.6,6 Q2.6,7 1.6,7 L-1.6,7 Q-2.6,7 -2.6,6 L-2.6,-3.2 Q-2.6,-7 0,-7 Z";
const SIMBOLOS = {
  en_marcha: `<svg viewBox="-10 -10 20 20"><defs><linearGradient id="estela-ley" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="currentColor" stop-opacity="0"/><stop offset="1" stop-color="currentColor" stop-opacity=".7"/></linearGradient></defs><g transform="rotate(45)"><rect x="-1.6" y="4" width="3.2" height="8" fill="url(#estela-ley)"/><path d="${TREN_SVG}" fill="currentColor"/></g></svg>`,
  parado_estacion: `<svg viewBox="-10 -10 20 20"><g transform="rotate(45)"><path d="${TREN_SVG}" fill="currentColor"/></g></svg>`,
  parado_via: `<svg viewBox="-10 -10 20 20"><circle r="8.6" fill="none" stroke="#ff5a4f" stroke-width="1.8"/><g transform="rotate(45) scale(.8)"><path d="${TREN_SVG}" fill="currentColor"/></g></svg>`,
  sin_senal: `<svg viewBox="-10 -10 20 20"><g transform="rotate(45)"><path d="${TREN_SVG}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2 1.5"/></g></svg>`,
};

let mapa = null;
let fondo = null;
let red = null;
let vias = null;
let estaciones = null;
let ultimasEstaciones = [];
let capaTrenes = null;
let capaRecorrido = null;
let capaIncidencias = null;
let firmaIncidencias = "";
let vistaGuardada = null;
let volando = false;
let reloj = null;
let esperaBusqueda = null;

const $ = (id) => document.getElementById(id);

/** Guarda las capas elegidas en el navegador. */
function guardarCapas() {
  guardarPreferencia("capas", estado.capas);
}

/** Botones para filtrar por categoría. */
function chipsCategoria() {
  return Object.entries(CATEGORIAS).map(([clave, texto]) => `
    <button type="button" class="chip-filtro ${estado.filtros.categorias.has(clave) ? "activo" : ""}" data-categoria="${clave}" style="--c:${COLORES[clave]}">
      <i class="muestra"></i><span>${texto}</span><b data-cuenta-categoria="${clave}">0</b></button>`).join("");
}

/** Botones para filtrar por estado. */
function chipsEstado() {
  return Object.entries(ESTADOS).map(([clave, texto]) => `
    <button type="button" class="chip-filtro ${estado.filtros.estados.has(clave) ? "activo" : ""}" data-estado="${clave}">
      <i class="simbolo">${SIMBOLOS[clave]}</i><span>${texto}</span><b data-cuenta-estado="${clave}">0</b></button>`).join("");
}

/** HTML del panel de capas con sus interruptores. */
function panelCapas() {
  const c = estado.capas;
  const interruptor = (clave, texto, ayuda) => `
    <label class="interruptor"><input type="checkbox" data-capa="${clave}" ${c[clave] ? "checked" : ""}><span class="pista"></span>
      <span class="texto">${texto}<small>${ayuda}</small></span></label>`;
  return `
    <h4>Tipo de mapa</h4>
    <div class="fondos">${Object.entries(FONDOS).filter(([, f]) => !f.oculto).map(([clave, f]) => `
      <button type="button" class="fondo ${c.base === clave ? "activo" : ""}" data-fondo="${clave}">
        <span class="miniatura" style="background-image:url('${f.miniatura}')"></span>${f.nombre}</button>`).join("")}</div>
    <h4>Capas</h4>
    ${interruptor("red", "Red ferroviaria", "Líneas por servicio, como un plano de metro")}
    ${interruptor("vias", "Vías reales", "Trazado detallado de OpenRailwayMap")}
    ${interruptor("estaciones", "Estaciones", "Pulsa una para ver qué trenes van a pasar")}
    ${interruptor("nombres", "Nombres de los trenes", "Al acercarte al mapa")}
    ${interruptor("atenuar", "Resaltar el tren elegido", "Atenúa el resto al seleccionar uno")}`;
}

/** Crea el mapa con sus capas y controles. */
export function montar(destino) {
  destino.classList.add("sin-margen");
  destino.innerHTML = `
    <div class="mapa-contenedor" id="mapa-contenedor">
      <div id="mapa"></div>
      <section class="panel-mapa" id="panel-mapa">
        <header>
          <div><b>Trenes en el mapa</b><small id="mapa-recuento">-</small></div>
          <button type="button" class="boton-icono" id="mapa-plegar" title="Plegar el panel">${icono("plegar")}</button>
        </header>
        <div class="cuerpo-panel">
          <div class="buscador">${icono("buscar")}<input type="search" id="mapa-buscar" placeholder="Buscar tren, línea o estación" autocomplete="off" value="${esc(estado.filtros.texto)}">
            <div class="sugerencias" id="mapa-sugerencias" hidden></div></div>
          <h4>Tipo de tren</h4><div class="chips" id="mapa-categorias">${chipsCategoria()}</div>
          <h4>Estado</h4><div class="chips" id="mapa-estados">${chipsEstado()}</div>
          <label class="interruptor compacto"><input type="checkbox" id="mapa-retraso" ${estado.filtros.soloRetraso ? "checked" : ""}><span class="pista"></span><span class="texto">Solo con 15 min o más de retraso</span></label>
        </div>
      </section>
      <div class="herramientas-mapa">
        <button type="button" class="herramienta" id="mapa-boton-capas" title="Capas y tipo de mapa">${icono("capas")}</button>
        <div class="grupo-herramientas">
          <button type="button" class="herramienta" id="mapa-mas" title="Acercar">${icono("mas")}</button>
          <button type="button" class="herramienta" id="mapa-menos" title="Alejar">${icono("menos")}</button>
        </div>
        <button type="button" class="herramienta" id="mapa-espana" title="Ver toda España">${icono("ajustar")}</button>
      </div>
      <section class="panel-capas" id="panel-capas" hidden>${panelCapas()}</section>
      <div class="tarjeta-flotante" id="mapa-tarjeta" hidden></div>
      <div class="barra-seguir" id="barra-seguir" hidden></div>
      <div class="pie-mapa" id="mapa-estado"></div>
    </div>`;
  if (mapa) mapa.remove();
  mapa = L.map("mapa", { zoomControl: false, attributionControl: true, minZoom: 4, maxZoom: 18, zoomSnap: 0.5, wheelPxPerZoomLevel: 90 });
  mapa.attributionControl.setPrefix(false).addAttribution('Datos: <a href="https://data.renfe.com" target="_blank" rel="noopener">Renfe</a> (CC BY 4.0)');
  crearPanes(mapa);
  if (vistaGuardada) mapa.setView(vistaGuardada.centro, vistaGuardada.zoom);
  else mapa.fitBounds(ESPANA, MARGEN_ESPANA);
  fondo = new Fondo(mapa, (clave) => {
    avisar(`El mapa ${FONDOS[clave].nombre.toLowerCase()} no responde: cambio a OpenStreetMap`, "aviso");
    fondo.poner("osm");
    aplicarCapas();
  });
  red = new RedLineas(mapa);
  vias = new CapaVias(mapa);
  estaciones = new CapaEstaciones(mapa, (e) => fichaEstacion(e));
  capaRecorrido = L.layerGroup().addTo(mapa);
  capaIncidencias = L.layerGroup().addTo(mapa);
  firmaIncidencias = "";
  capaTrenes = new CapaTrenes(mapa, $("mapa-contenedor"), {
    alPulsar: (id) => acciones.abrirDetalle(id),
    alPasar: mostrarTarjeta,
    tono: () => fondo.tono,
    atenuar: () => estado.capas.atenuar,
    nombres: () => estado.capas.nombres,
    indice: () => red?.indice || null,
  });
  capaTrenes.alFotograma = seguirFotograma;
  fondo.poner(estado.capas.base);
  aplicarCapas();
  conectarControles(destino);
  mapa.on("moveend", () => { vistaGuardada = { centro: mapa.getCenter(), zoom: mapa.getZoom() }; });
  mapa.on("dragstart", () => {
    if (estado.seguir) {
      estado.seguir = false;
      pintarBarraSeguir();
      acciones.seguirCambiado?.();
    }
  });
  clearInterval(reloj);
  reloj = setInterval(() => { pintarBarraSeguir(); pintarPie(); }, 1000);
  setTimeout(() => mapa && mapa.invalidateSize(), 60);
}

/** Muestra u oculta cada capa según lo elegido. */
function aplicarCapas() {
  const c = estado.capas;
  const tono = fondo.tono;
  red.mostrar(c.red, tono);
  vias.mostrar(c.vias);
  estaciones.mostrar(c.estaciones, tono);
}

/** Conecta los filtros, el buscador y los interruptores del mapa. */
function conectarControles(destino) {
  const panel = $("panel-mapa");
  L.DomEvent.disableClickPropagation(panel);
  L.DomEvent.disableScrollPropagation(panel);
  [$("panel-capas"), destino.querySelector(".herramientas-mapa"), $("barra-seguir")].forEach((n) => {
    L.DomEvent.disableClickPropagation(n);
    L.DomEvent.disableScrollPropagation(n);
  });
  $("mapa-plegar").onclick = () => panel.classList.toggle("plegado");
  $("mapa-categorias").onclick = (e) => alternar(e, "categoria", estado.filtros.categorias);
  $("mapa-estados").onclick = (e) => alternar(e, "estado", estado.filtros.estados);
  $("mapa-retraso").onchange = (e) => { estado.filtros.soloRetraso = e.target.checked; actualizar(); };
  const buscar = $("mapa-buscar");
  buscar.addEventListener("input", () => {
    estado.filtros.texto = buscar.value.trim();
    actualizar();
    clearTimeout(esperaBusqueda);
    esperaBusqueda = setTimeout(() => sugerir(buscar.value.trim()), 200);
  });
  buscar.addEventListener("focus", () => sugerir(buscar.value.trim()));
  buscar.addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("mapa-sugerencias").querySelector("[data-tren], [data-estacion]")?.click();
    if (e.key === "Escape") $("mapa-sugerencias").hidden = true;
  });
  document.addEventListener("click", cerrarSugerencias);
  $("mapa-sugerencias").onclick = (e) => {
    const tren = e.target.closest("[data-tren]");
    const est = e.target.closest("[data-estacion]");
    $("mapa-sugerencias").hidden = true;
    if (tren) {
      buscar.value = "";
      estado.filtros.texto = "";
      actualizar();
      acciones.abrirDetalle(tren.dataset.tren);
      const p = capaTrenes.posicion(tren.dataset.tren);
      if (p) mapa.flyTo(p, Math.max(mapa.getZoom(), 10), { duration: 1 });
    }
    if (est) {
      const estacion = ultimasEstaciones[Number(est.dataset.estacion)];
      if (!estacion) return;
      if (!estado.capas.estaciones) { estado.capas.estaciones = true; guardarCapas(); aplicarCapas(); $("panel-capas").innerHTML = panelCapas(); }
      mapa.once("moveend", () => fichaEstacion(estacion));
      mapa.flyTo([estacion.lat, estacion.lon], 13, { duration: 1 });
    }
  };
  $("mapa-boton-capas").onclick = () => {
    $("panel-capas").hidden = !$("panel-capas").hidden;
    $("mapa-boton-capas").classList.toggle("activo", !$("panel-capas").hidden);
  };
  $("panel-capas").onclick = (e) => {
    const boton = e.target.closest("[data-fondo]");
    if (!boton) return;
    estado.capas.base = boton.dataset.fondo;
    guardarCapas();
    fondo.poner(estado.capas.base);
    aplicarCapas();
    $("panel-capas").querySelectorAll("[data-fondo]").forEach((b) => b.classList.toggle("activo", b === boton));
  };
  $("panel-capas").onchange = (e) => {
    const clave = e.target.dataset.capa;
    if (!clave) return;
    estado.capas[clave] = e.target.checked;
    guardarCapas();
    aplicarCapas();
  };
  $("mapa-mas").onclick = () => mapa.zoomIn();
  $("mapa-menos").onclick = () => mapa.zoomOut();
  $("mapa-espana").onclick = () => { estado.seguir = false; pintarBarraSeguir(); mapa.flyToBounds(ESPANA, { ...MARGEN_ESPANA, duration: 1 }); };
  $("barra-seguir").onclick = (e) => {
    const accion = e.target.closest("[data-accion]")?.dataset.accion;
    if (accion === "parar") seguir(false);
    if (accion === "seguir") seguir(true);
    if (accion === "ficha") acciones.abrirDetalle(estado.detalleId);
  };
}

/** Cierra las sugerencias al pulsar fuera del buscador. */
function cerrarSugerencias(e) {
  const caja = $("mapa-sugerencias");
  if (caja && !e.target.closest(".buscador")) caja.hidden = true;
}

/** Activa o desactiva un filtro de categoría o de estado. */
function alternar(evento, tipo, conjunto) {
  const boton = evento.target.closest(`[data-${tipo}]`);
  if (!boton) return;
  const clave = boton.dataset[tipo];
  const todos = tipo === "categoria" ? Object.keys(CATEGORIAS) : Object.keys(ESTADOS);
  if (evento.altKey || evento.detail === 2) {
    conjunto.clear();
    conjunto.add(clave);
  } else if (conjunto.has(clave)) {
    conjunto.delete(clave);
    if (!conjunto.size) todos.forEach((t) => conjunto.add(t));
  } else {
    conjunto.add(clave);
  }
  boton.parentElement.querySelectorAll(`[data-${tipo}]`).forEach((b) => b.classList.toggle("activo", conjunto.has(b.dataset[tipo])));
  actualizar();
}

/** Busca trenes y estaciones mientras se escribe. */
async function sugerir(texto) {
  const caja = $("mapa-sugerencias");
  if (!caja) return;
  if (texto.length < 2) { caja.hidden = true; return; }
  const buscado = texto.toLowerCase();
  const trenes = estado.trenes.filter((t) => t.lat !== null && [t.numero, t.titulo, t.linea, t.destino, t.origen].some((v) => String(v || "").toLowerCase().includes(buscado))).slice(0, 6);
  let lista = [];
  try { lista = (await api(`/red/estaciones/buscar?q=${encodeURIComponent(texto)}`)).slice(0, 5); } catch (error) { lista = []; }
  ultimasEstaciones = lista;
  if ($("mapa-buscar")?.value.trim() !== texto) return;
  caja.innerHTML = (trenes.length ? `<h5>Trenes</h5>${trenes.map((t) => `
      <button type="button" data-tren="${esc(t.id)}"><i class="punto-color" style="background:${colorTren(t)}"></i>
        <span><b>${esc(t.titulo)}</b><small>${esc(t.origen ? `${t.origen} → ${t.destino}` : t.destino || "")}</small></span>${textoRetraso(t.retraso_min)}</button>`).join("")}` : "")
    + (lista.length ? `<h5>Estaciones</h5>${lista.map((e, i) => `
      <button type="button" data-estacion="${i}">${icono("estacion")}<span><b>${esc(e.nombre)}</b><small>${e.servicios.map((s) => (s === "ld" ? "AV/LD/MD" : "Cercanías")).join(" · ")}</small></span></button>`).join("")}` : "")
    || '<p class="tenue">Sin resultados</p>';
  caja.hidden = false;
}

/** Abre la ventana de una estación con los trenes que van a pasar. */
async function fichaEstacion(estacion) {
  if (!mapa) return;
  const ventana = L.popup({ className: "popup-estacion", maxWidth: 360, minWidth: 300, offset: [0, -4], autoPanPaddingTopLeft: [330, 20] })
    .setLatLng([estacion.lat, estacion.lon])
    .setContent(`<div class="ficha-estacion"><b>${esc(estacion.nombre)}</b><small>${(estacion.servicios || []).map((s) => (s === "ld" ? "AV · LD · MD" : "Cercanías")).join(" · ")}</small><div class="cargando pequeno"></div></div>`)
    .openOn(mapa);
  let paso = [];
  try { paso = await api(`/trenes/estaciones/${encodeURIComponent(estacion.codigo)}/paso`); } catch (error) { paso = null; }
  if (!mapa || !mapa.hasLayer(ventana)) return;
  const filas = (paso || []).slice(0, 6).map((p) => `
    <button type="button" class="fila-paso" data-tren="${esc(p.tren.id)}">
      <span class="horas"><span class="programada ${p.estimada && p.estimada !== p.programada ? "tachada" : ""}">${esc(p.programada || "")}</span>${p.estimada && p.estimada !== p.programada ? `<span class="estimada">${esc(p.estimada)}</span>` : ""}</span>
      <span class="paso-tren"><i class="punto-color" style="background:${colorTren(p.tren)}"></i><b>${esc(p.tren.titulo)}</b><small>${esc(p.tren.destino ? `hacia ${p.tren.destino}` : "")}</small></span>
      ${textoRetraso(p.tren.retraso_min)}</button>`).join("");
  ventana.setContent(`<div class="ficha-estacion"><b>${esc(estacion.nombre)}</b><small>Próximos trenes de AV, LD y MD</small>
    ${paso === null ? '<p class="error">No se pudo consultar</p>' : filas || '<p class="tenue">Ningún tren en circulación pasará ahora por aquí. Los Cercanías no publican sus paradas.</p>'}</div>`);
  ventana.getElement()?.querySelectorAll("[data-tren]").forEach((b) => { b.onclick = () => { mapa.closePopup(); acciones.abrirDetalle(b.dataset.tren); }; });
}

/** Muestra la tarjeta rápida de un tren al pasar el ratón. */
function mostrarTarjeta(tren, punto) {
  const tarjeta = $("mapa-tarjeta");
  if (!tarjeta) return;
  if (!tren || !punto) { tarjeta.hidden = true; return; }
  const recorrido = tren.origen && tren.destino ? `${esc(tren.origen)} → ${esc(tren.destino)}` : esc(tren.destino || "Recorrido sin publicar");
  tarjeta.innerHTML = `
    <div class="tarjeta-titulo">${chipLinea(tren)}<b>${esc(tren.titulo)}</b>${chipCategoria(tren)}</div>
    <div class="tarjeta-ruta">${recorrido}</div>
    <div class="tarjeta-datos">
      <span>${chipEstado(tren.estado)}</span><span>${textoRetraso(tren.retraso_min)}</span><span>${velocidadTexto(tren)}</span>
    </div>
    ${tren.estacion_siguiente ? `<div class="tarjeta-pie">Próxima: <b>${esc(tren.estacion_siguiente)}</b>${tren.hora_llegada_siguiente ? ` · ${hora(tren.hora_llegada_siguiente)}` : ""}${tren.via ? ` · vía ${esc(tren.via)}` : ""}</div>` : ""}
    <div class="tarjeta-meta">${tren.material?.length ? `<span>Material <b>${esc(tren.material.join(" + "))}</b></span>` : ""}<span>Posición <b>${hace(tren.actualizado)}</b></span><span class="tenue">Pulsa para abrir la ficha</span></div>`;
  tarjeta.hidden = false;
  const ancho = tarjeta.offsetWidth, alto = tarjeta.offsetHeight;
  const contenedor = $("mapa-contenedor").getBoundingClientRect();
  const x = punto.x + 18 + ancho > contenedor.width ? punto.x - ancho - 18 : punto.x + 18;
  const y = Math.max(8, Math.min(contenedor.height - alto - 8, punto.y - alto / 2));
  tarjeta.style.transform = `translate(${x}px, ${y}px)`;
}

/** Corrige el centro del mapa para que no lo tape la ficha lateral. */
function desplazado(latlng, zoom) {
  const panel = document.getElementById("panel-detalle");
  const ancho = panel && !panel.hidden ? panel.offsetWidth : 0;
  if (!ancho) return latlng;
  return mapa.unproject(mapa.project(latlng, zoom).add([ancho / 2, 0]), zoom);
}

/** Mueve el mapa con el tren que se está siguiendo. */
function seguirFotograma() {
  if (!estado.seguir || !estado.detalleId || volando || !mapa) return;
  const p = capaTrenes.posicion(estado.detalleId);
  if (!p) return;
  const centro = desplazado(p, mapa.getZoom());
  const actual = mapa.latLngToContainerPoint(mapa.getCenter());
  const deseado = mapa.latLngToContainerPoint(centro);
  if (Math.hypot(actual.x - deseado.x, actual.y - deseado.y) > 0.6) mapa.setView(centro, mapa.getZoom(), { animate: false });
}

/** Activa o desactiva el seguimiento del tren abierto. */
export function seguir(activar) {
  if (!mapa || !estado.detalleId) return;
  estado.seguir = activar;
  pintarBarraSeguir();
  acciones.seguirCambiado?.();
  if (!activar) return;
  const p = capaTrenes.posicion(estado.detalleId);
  if (!p) return;
  const zoom = Math.max(mapa.getZoom(), ZOOM_SEGUIR);
  volando = true;
  mapa.once("moveend", () => { volando = false; });
  mapa.flyTo(desplazado(p, zoom), zoom, { duration: 1.2 });
}

/** Deja sitio en el mapa cuando la ficha está abierta. */
function ajustarLateral() {
  const contenedor = $("mapa-contenedor");
  if (!contenedor) return;
  const ancho = ["panel-detalle", "panel-alertas"].map((id) => document.getElementById(id)).filter((p) => p && !p.hidden).reduce((m, p) => Math.max(m, p.offsetWidth), 0);
  contenedor.style.setProperty("--derecha", `${ancho}px`);
}

/** Muestra la barra de seguimiento del tren. */
function pintarBarraSeguir() {
  ajustarLateral();
  const barra = $("barra-seguir");
  if (!barra) return;
  const tren = estado.detalleId ? trenPorId(estado.detalleId) : null;
  if (!tren) { barra.hidden = true; return; }
  barra.hidden = false;
  barra.classList.toggle("activa", estado.seguir);
  barra.innerHTML = `
    <span class="barra-color" style="background:${colorTren(tren)}"></span>
    <div class="barra-tren"><b>${esc(tren.titulo)}</b><small>${esc(tren.origen ? `${tren.origen} → ${tren.destino}` : tren.destino || "")}</small></div>
    <div class="barra-dato"><small>Velocidad</small><b>${velocidadTexto(tren)}</b></div>
    <div class="barra-dato"><small>Próxima parada</small><b>${esc(tren.estacion_siguiente || "-")}${tren.hora_llegada_siguiente ? ` · ${hora(tren.hora_llegada_siguiente)}` : ""}</b></div>
    <div class="barra-dato"><small>Retraso</small><b>${textoRetraso(tren.retraso_min)}</b></div>
    <div class="barra-acciones">
      ${estado.seguir
        ? `<button type="button" class="boton activo" data-accion="parar">${icono("seguir")}Siguiendo</button>`
        : `<button type="button" class="boton primario" data-accion="seguir">${icono("seguir")}Seguir</button>`}
    </div>`;
}

/** Actualiza el pie del mapa con los trenes visibles y la hora de los datos. */
function pintarPie() {
  const caja = $("mapa-estado");
  if (!caja || !capaTrenes) return;
  const e = estado.estadisticas;
  caja.innerHTML = `<span class="punto-vivo ${e?.modo === "grabado" ? "" : "vivo"}"></span>${capaTrenes.visibles.size} de ${estado.trenes.length} trenes · datos de Renfe ${hace(e?.actualizado)}${e?.modo === "grabado" ? " · <b>modo grabado</b>" : ""}`;
}

/** Pasa los trenes nuevos a la capa animada y repinta incidencias y pie. */
export function actualizar() {
  if (!mapa || !capaTrenes) return;
  capaTrenes.datos(estado.trenes, pasaFiltros);
  capaTrenes.seleccionar(estado.detalleId);
  document.querySelectorAll("[data-cuenta-categoria]").forEach((n) => { n.textContent = estado.trenes.filter((t) => t.categoria === n.dataset.cuentaCategoria).length; });
  document.querySelectorAll("[data-cuenta-estado]").forEach((n) => { n.textContent = estado.trenes.filter((t) => t.estado === n.dataset.cuentaEstado).length; });
  const recuento = $("mapa-recuento");
  if (recuento) recuento.textContent = `${capaTrenes.visibles.size} de ${estado.trenes.length} visibles`;
  pintarPie();
  pintarBarraSeguir();
  pintarIncidencias();
  if (estado.incidenciaFoco) enfocarIncidencia(estado.incidenciaFoco);
}

/** Dibuja en el mapa la zona de cada incidencia activa. */
function pintarIncidencias() {
  if (!capaIncidencias) return;
  const lista = estado.incidencias || [];
  const firma = lista.map((i) => `${i.id}:${i.gravedad}:${i.estado}:${i.titulo}`).join("|");
  if (firma === firmaIncidencias) return;
  firmaIncidencias = firma;
  capaIncidencias.clearLayers();
  for (const i of lista) {
    const desde = [i.desde.lat, i.desde.lon];
    const etiqueta = `<b>${esc(i.titulo)}</b><br>${esc(i.tipo_texto)} · ${esc(i.tramo)}<br>Retraso estimado +${i.retraso_estimado} min`;
    const grosor = i.gravedad === "grave" ? 6 : i.gravedad === "moderada" ? 5 : 4;
    const forma = i.hasta
      ? L.polyline([desde, [i.hasta.lat, i.hasta.lon]], { color: "#ff5a4f", weight: grosor, opacity: 0.95, dashArray: "10 7", lineCap: "round" })
      : L.circle(desde, { radius: i.radio_m, color: "#ff5a4f", weight: 2, dashArray: "6 5", fillColor: "#ff5a4f", fillOpacity: 0.1 });
    forma.bindTooltip(etiqueta, { sticky: true, className: "tooltip-linea" }).on("click", () => { location.hash = "#incidencias"; });
    capaIncidencias.addLayer(forma);
    [desde, i.hasta ? [i.hasta.lat, i.hasta.lon] : null].filter(Boolean).forEach((punto) => {
      capaIncidencias.addLayer(L.circleMarker(punto, { radius: 5, weight: 2, color: "#ff5a4f", fillColor: "#0a0d12", fillOpacity: 1 }).bindTooltip(etiqueta, { className: "tooltip-linea" }));
    });
  }
}

/** Centra el mapa en una incidencia. */
export function enfocarIncidencia(id) {
  const incidencia = (estado.incidencias || []).find((i) => i.id === id);
  estado.incidenciaFoco = null;
  if (!mapa || !incidencia) return;
  const puntos = [[incidencia.desde.lat, incidencia.desde.lon]].concat(incidencia.hasta ? [[incidencia.hasta.lat, incidencia.hasta.lon]] : []);
  const limites = L.latLngBounds(puntos).pad(0.6);
  if (puntos.length === 1) mapa.flyTo(puntos[0], 12, { duration: 1 });
  else mapa.flyToBounds(limites, { ...MARGEN_ESPANA, maxZoom: 12, duration: 1 });
}

/** Dibuja el recorrido y las paradas del tren elegido. */
export function mostrarRecorrido(detalle) {
  if (!mapa || !capaTrenes) return;
  capaRecorrido.clearLayers();
  const coordenadas = detalle.trazado?.length > 1 ? detalle.trazado : geometriaForma(detalle.forma);
  const trazado = capaTrenes.ponerTrazado(detalle.id, coordenadas);
  const claro = fondo.tono === "claro";
  const color = claro ? "#141920" : "#f4f6f8";
  if (trazado) {
    const { antes, despues } = trazado.partir(detalle.lat, detalle.lon);
    L.polyline(trazado.puntos, { color: claro ? "#ffffff" : "#05070a", weight: 9, opacity: 0.85, interactive: false }).addTo(capaRecorrido);
    L.polyline(antes, { color: claro ? "#9aa5b1" : "#5d6875", weight: 4, opacity: 0.9, interactive: false, dashArray: "1 7", lineCap: "round" }).addTo(capaRecorrido);
    L.polyline(despues, { color, weight: 5, opacity: 1, interactive: false }).addTo(capaRecorrido);
  }
  (detalle.recorrido || []).filter((p) => p.lat && p.lon).forEach((p) => {
    L.circleMarker([p.lat, p.lon], { radius: 4.5, weight: 2, color: p.pasada ? "#5d6875" : color, fillColor: claro ? "#ffffff" : "#0a0d12", fillOpacity: 1 })
      .bindTooltip(`<b>${esc(p.nombre || p.codigo)}</b>${p.estimada || p.llegada ? ` · ${esc(p.estimada || p.llegada)}` : ""}`, { direction: "top", offset: [0, -5], className: "tooltip-linea" })
      .addTo(capaRecorrido);
  });
  capaTrenes.seleccionar(detalle.id);
  pintarBarraSeguir();
}

/** Quita el recorrido dibujado. */
export function limpiarRecorrido() {
  if (capaRecorrido) capaRecorrido.clearLayers();
  if (capaTrenes) capaTrenes.seleccionar(null);
  pintarBarraSeguir();
}

/** Centra el mapa en unas coordenadas. */
export function centrarEn(lat, lon, zoom = 11) {
  if (mapa) mapa.flyTo(desplazado(L.latLng(lat, lon), Math.max(mapa.getZoom(), zoom)), Math.max(mapa.getZoom(), zoom), { duration: 0.8 });
}

/** Indica si el mapa está creado. */
export function montado() {
  return Boolean(mapa);
}

/** Destruye el mapa y para sus temporizadores. */
export function desmontar() {
  clearInterval(reloj);
  document.removeEventListener("click", cerrarSugerencias);
  if (capaTrenes) capaTrenes.destruir();
  if (mapa) {
    vistaGuardada = { centro: mapa.getCenter(), zoom: mapa.getZoom() };
    mapa.remove();
  }
  mapa = null;
  capaTrenes = null;
  capaRecorrido = null;
  capaIncidencias = null;
  estado.seguir = false;
}
