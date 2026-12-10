/* Ficha de un tren: datos, incidencias, recorrido, gráficas y asignación de vía. */

import { api } from "../api.js";
import { acciones, estado, puede } from "../estado.js";
import { avisar, chipCategoria, chipEstado, chipLinea, esc, graficaSerie, hace, hora, icono, textoRetraso, velocidadTexto } from "../util.js";
import * as mapa from "./mapa.js";

const $ = (id) => document.getElementById(id);

/** HTML de un dato de la ficha con su título. */
function dato(titulo, valor, extra = "") {
  return `<div class="dato"><small>${titulo}</small><b>${valor}</b>${extra ? `<em>${extra}</em>` : ""}</div>`;
}

const RUMBOS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];

/** Convierte un rumbo en grados en su punto cardinal. */
function cardinal(grados) {
  return grados === null || grados === undefined ? "-" : RUMBOS[Math.round(grados / 45) % 8];
}

/** Minutos que faltan hasta una hora HH:MM. */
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

/** Texto de cuánto falta para llegar. */
function cuentaAtras(minutos) {
  if (minutos === null) return "";
  if (minutos <= 0) return "llegando";
  if (minutos < 60) return `en ${minutos} min`;
  return `en ${Math.floor(minutos / 60)} h ${minutos % 60} min`;
}

const DURACIONES = [3, 5, 10, 15, 20, 30];

/** Hora de llegada propuesta para pedir vía. */
function horaPorDefecto(detalle) {
  const base = detalle.hora_llegada_siguiente ? new Date(detalle.hora_llegada_siguiente) : new Date(Date.now() + 5 * 60000);
  return `${String(base.getHours()).padStart(2, "0")}:${String(base.getMinutes()).padStart(2, "0")}`;
}

/** Convierte una hora HH:MM de hoy en fecha ISO. */
function llegadaIso(horaTexto) {
  const [h, m] = horaTexto.split(":").map(Number);
  const ahora = new Date();
  const fecha = new Date(ahora);
  fecha.setHours(h, m, 0, 0);
  if (fecha - ahora < -12 * 3600000) fecha.setDate(fecha.getDate() + 1);
  const dos = (n) => String(n).padStart(2, "0");
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}T${dos(fecha.getHours())}:${dos(fecha.getMinutes())}:00`;
}

/** Sección con las incidencias que afectan al tren. */
function seccionIncidencias(detalle) {
  if (!detalle.incidencias?.length) return "";
  return `<div class="seccion seccion-incidencias"><h4>Incidencias que le afectan</h4>
    ${detalle.incidencias.map((i) => `<div class="incidencia-tren g-${esc(i.gravedad)}"><b>${esc(i.titulo)}</b><span>${esc(i.tipo_texto || "")} · ${esc(i.tramo || "")}</span><small>${esc(i.motivo || "")} · +${i.retraso_estimado} min estimados</small></div>`).join("")}
  </div>`;
}

/** Pide la vía asignada al tren en su próxima estación. */
async function cargarVia(detalle) {
  const caja = $("det-via");
  if (!caja) return;
  if (!detalle.codigo_siguiente || !detalle.estacion_siguiente) {
    caja.innerHTML = '<h4>Vía de llegada</h4><p class="tenue">Este tren no tiene próxima estación conocida.</p>';
    return;
  }
  let asignaciones = [];
  try { asignaciones = await api(`/asignaciones/asignaciones?tren_id=${encodeURIComponent(detalle.id)}`); } catch (error) { asignaciones = []; }
  pintarVia(detalle, asignaciones.find((a) => a.estacion === detalle.codigo_siguiente) || null);
}

/** Pinta el bloque de asignación de vía con las vías libres y los conflictos. */
function pintarVia(detalle, actual, mensaje = "", conflictos = []) {
  const caja = $("det-via");
  if (!caja) return;
  if (!puede("vias")) {
    caja.innerHTML = `<h4>Vía de llegada en ${esc(detalle.estacion_siguiente)}</h4>
      ${actual ? `<div class="via-actual"><span class="via-numero">${esc(actual.via)}</span><div><b>Vía ${esc(actual.via)} asignada</b><small>${hora(actual.llegada)} a ${hora(actual.salida)} · por ${esc(actual.asignada_por)}</small></div></div>` : '<p class="tenue">Sin vía asignada todavía.</p>'}
      <p class="tenue">Tu perfil no puede asignar vías.</p>`;
    return;
  }
  const horaInicial = actual ? hora(actual.llegada) : horaPorDefecto(detalle);
  const minutos = actual?.minutos || 5;
  caja.innerHTML = `<h4>Vía de llegada en ${esc(detalle.estacion_siguiente)}</h4>
    ${actual ? `<div class="via-actual"><span class="via-numero">${esc(actual.via)}</span><div><b>Vía ${esc(actual.via)} asignada</b><small>${hora(actual.llegada)} a ${hora(actual.salida)} · por ${esc(actual.asignada_por)}</small></div></div>` : '<p class="tenue">Sin vía asignada todavía.</p>'}
    <form id="det-form-via" class="fila-via">
      <input id="det-via-num" placeholder="Vía" maxlength="10" value="${esc(actual?.via || "")}" required>
      <input id="det-via-hora" type="time" value="${horaInicial}" ${actual ? "disabled" : ""} required>
      <select id="det-via-min">${DURACIONES.map((d) => `<option value="${d}" ${d === minutos ? "selected" : ""}>${d} min</option>`).join("")}</select>
      <button class="boton primario mini" type="submit">${actual ? "Cambiar" : "Asignar"}</button>
      ${actual ? '<button type="button" class="boton mini fantasma" id="det-via-quitar">Quitar</button>' : ""}
    </form>
    <div class="vias-libres" id="det-vias-libres"></div>
    ${mensaje ? `<div class="mensaje-via ${conflictos.length ? "conflicto" : ""}">${mensaje}${conflictos.length ? `<ul>${conflictos.map((c) => `<li>Vía ${esc(c.via)} ocupada por <b>${esc(c.tren)}</b> de ${hora(c.llegada)} a ${hora(c.salida)}</li>`).join("")}</ul><button type="button" class="boton mini" id="det-via-forzar">Asignar igualmente</button>` : ""}</div>` : ""}`;
  /** Pide las vías libres para la hora de llegada elegida. */
  const libres = async () => {
    try {
      const llegada = actual ? actual.llegada : llegadaIso($("det-via-hora").value);
      const datos = await api(`/asignaciones/estaciones/${encodeURIComponent(detalle.codigo_siguiente)}/vias-libres?llegada=${encodeURIComponent(llegada)}&minutos=${$("det-via-min").value}`);
      const zona = $("det-vias-libres");
      if (zona) zona.innerHTML = datos.libres.length ? `<small>Vías libres:</small>${datos.libres.map((v) => `<button type="button" class="chip-via" data-via="${esc(v)}">${esc(v)}</button>`).join("")}` : '<small>No queda ninguna vía libre de la 1 a la 10 en ese horario.</small>';
    } catch (error) {}
  };
  libres();
  $("det-via-hora").onchange = libres;
  $("det-via-min").onchange = libres;
  $("det-vias-libres").onclick = (e) => {
    const chip = e.target.closest("[data-via]");
    if (chip) $("det-via-num").value = chip.dataset.via;
  };
  /** Asigna o cambia la vía; si hay conflicto, ofrece forzarla. */
  const enviar = async (forzar) => {
    const via = $("det-via-num").value.trim();
    const minutosElegidos = Number($("det-via-min").value);
    const horaElegida = $("det-via-hora").value;
    try {
      const resultado = actual
        ? await api(`/asignaciones/asignaciones/${encodeURIComponent(actual.id)}`, { method: "PATCH", body: { via, minutos: minutosElegidos, forzar } })
        : await api("/asignaciones/asignaciones", { method: "POST", body: { estacion: detalle.codigo_siguiente, estacion_nombre: detalle.estacion_siguiente, via, tren_id: detalle.id, tren: detalle.titulo, llegada: llegadaIso($("det-via-hora").value), minutos: minutosElegidos, forzar } });
      avisar(`${detalle.titulo}: vía ${resultado.via} en ${resultado.estacion_nombre}`, "info");
      pintarVia(detalle, resultado);
    } catch (error) {
      pintarVia(detalle, actual, esc(error.message), error.datos?.conflictos || []);
      const campo = $("det-via-num");
      if (campo) campo.value = via;
      if ($("det-via-hora") && !actual) $("det-via-hora").value = horaElegida;
      if ($("det-via-min")) $("det-via-min").value = String(minutosElegidos);
      const forzarBoton = $("det-via-forzar");
      if (forzarBoton) forzarBoton.onclick = () => { $("det-via-num").value = via; enviar(true); };
    }
  };
  $("det-form-via").onsubmit = (e) => { e.preventDefault(); enviar(false); };
  const quitar = $("det-via-quitar");
  if (quitar) quitar.onclick = async () => {
    try { await api(`/asignaciones/asignaciones/${encodeURIComponent(actual.id)}`, { method: "DELETE" }); } catch (error) { avisar(error.message, "error"); }
    pintarVia(detalle, null);
  };
}

/** Barra de progreso del tren entre su origen y su destino. */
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

/** Lista de paradas con las ya pasadas y la hora estimada de las siguientes. */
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

/** Pinta la ficha completa del tren. */
function pintar(detalle) {
  const viaPrevia = $("det-via");
  const conservarVia = viaPrevia && viaPrevia.dataset.tren === detalle.id && viaPrevia.dataset.estacion === (detalle.codigo_siguiente || "") ? viaPrevia : null;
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
        ${dato("Retraso", textoRetraso(detalle.retraso_min), detalle.incidencias?.length ? `previsto +${detalle.retraso_previsto} min` : "")}
        ${dato("Velocidad", velocidadTexto(detalle), "estimada por GPS")}
        ${dato("Parado", detalle.estado === "en_marcha" ? "-" : `${Math.round(detalle.segundos_parado / 60)} min`)}
        ${dato("Anterior", esc(detalle.estacion_anterior || "-"))}
        ${dato("Siguiente", esc(detalle.estacion_siguiente || "-"), detalle.hora_llegada_siguiente ? `${hora(detalle.hora_llegada_siguiente)} · ${cuentaAtras(minutosHasta(hora(detalle.hora_llegada_siguiente)))}` : detalle.via ? `vía ${esc(detalle.via)}` : "")}
        ${dato("Material", esc(detalle.material?.join(" + ") || "-"), detalle.material?.length > 1 ? "doble composición" : "")}
      </div>
      <p class="tenue pie-detalle">${icono("reloj")}Posición GPS ${hace(detalle.actualizado)} · ${detalle.lat?.toFixed(4)}, ${detalle.lon?.toFixed(4)} · rumbo ${cardinal(detalle.rumbo)}${detalle.via ? ` · vía ${esc(detalle.via)}` : ""}</p>
    </div>
    ${seccionIncidencias(detalle)}
    <div class="seccion" id="det-via" data-tren="${esc(detalle.id)}" data-estacion="${esc(detalle.codigo_siguiente || "")}"><h4>Vía de llegada</h4></div>
    <div class="seccion"><h4>Evolución del retraso</h4>${graficaSerie(detalle.serie_retraso, "min")}</div>
    <div class="seccion"><h4>Velocidad medida por GPS</h4>${graficaSerie(detalle.serie_velocidad, "km/h")}</div>
    <div class="seccion"><h4>Recorrido</h4>${paradas(detalle)}</div>`;
  if (conservarVia) $("det-via").replaceWith(conservarVia);
  else cargarVia(detalle);
  $("det-centrar").onclick = () => irAlMapa(() => mapa.centrarEn(detalle.lat, detalle.lon, 12));
  $("det-seguir").onclick = () => irAlMapa(() => mapa.seguir(!estado.seguir));
}

/** Cambia a la vista del mapa y hace la acción indicada. */
function irAlMapa(accion) {
  if (location.hash !== "#mapa" && location.hash !== "") {
    location.hash = "#mapa";
    setTimeout(() => { if (estado.detalle) mapa.mostrarRecorrido(estado.detalle); accion(); }, 250);
  } else {
    accion();
  }
}

/** Vuelve a pedir la ficha del tren abierto. */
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

/** Repinta la ficha con los datos ya cargados. */
export function repintar() {
  if (estado.detalle && !$("panel-detalle").hidden) pintar(estado.detalle);
}

/** Cierra la ficha y quita el recorrido del mapa. */
export function cerrar() {
  estado.detalleId = null;
  estado.detalle = null;
  estado.seguir = false;
  mapa.limpiarRecorrido();
}

acciones.seguirCambiado = repintar;
