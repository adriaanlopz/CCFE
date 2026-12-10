/* Vista de tabla de trenes: filtros, orden por columnas, teclado y exportación a CSV. */

import { acciones, estado, pasaFiltros } from "../estado.js";
import { CATEGORIAS, ESTADOS, chipCategoria, chipEstado, chipLinea, esc, hace, icono, textoRetraso } from "../util.js";

const COLUMNAS = [
  ["numero", "Tren"], ["categoria", "Tipo"], ["recorrido", "Recorrido"], ["siguiente", "Siguiente parada"],
  ["estado", "Estado"], ["velocidad", "Velocidad"], ["retraso", "Retraso"], ["material", "Material"], ["posicion", "Posición"],
];
const ORDEN_ESTADO = { parado_via: 0, sin_senal: 1, parado_estacion: 2, en_marcha: 3 };

let orden = { campo: "retraso", sentido: -1 };
let anteriores = new Map();
let marcada = null;

/** Valor de un tren en la columna por la que se ordena. */
function valor(t, campo) {
  switch (campo) {
    case "numero": return t.numero;
    case "categoria": return t.producto || t.categoria;
    case "recorrido": return `${t.origen || ""} ${t.destino || ""}`;
    case "siguiente": return t.estacion_siguiente || "";
    case "estado": return ORDEN_ESTADO[t.estado] ?? 9;
    case "velocidad": return t.estado === "en_marcha" ? t.velocidad_kmh || 0 : -1;
    case "retraso": return t.retraso_min ?? -999;
    case "material": return (t.material || []).join(" ");
    case "posicion": return t.actualizado ? -Date.parse(t.actualizado) : 0;
    default: return "";
  }
}

/** Compara dos trenes según la columna y el sentido elegidos. */
function comparar(a, b) {
  const va = valor(a, orden.campo), vb = valor(b, orden.campo);
  const resultado = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "es", { numeric: true });
  return resultado * orden.sentido || a.numero.localeCompare(b.numero);
}

/** Trenes filtrados y ordenados. */
function lista() {
  return estado.trenes.filter(pasaFiltros).sort(comparar);
}

/** Barra proporcional al retraso. */
function barraRetraso(minutos) {
  if (minutos === null || minutos === undefined || minutos <= 0) return "";
  return `<span class="barra-retraso ${minutos >= 30 ? "grave" : ""}"><i style="width:${Math.min(100, (minutos / 60) * 100)}%"></i></span>`;
}

/** HTML de la cabecera de la tabla con el orden marcado. */
function cabecera() {
  return COLUMNAS.map(([campo, texto]) => `<th data-orden="${campo}" class="${orden.campo === campo ? (orden.sentido > 0 ? "asc" : "desc") : ""}">${texto}<i></i></th>`).join("");
}

/** Crea la vista de tabla y conecta filtros y orden. */
export function montar(destino) {
  destino.classList.remove("sin-margen");
  const f = estado.filtros;
  destino.innerHTML = `
    <div class="barra">
      <div><h2>Trenes en circulación</h2><p class="subtitulo">Pulsa una columna para ordenar · ↑ ↓ para moverte · Intro para abrir la ficha</p></div>
      <span class="separador"></span>
      <div class="buscador compacto">${icono("buscar")}<input type="search" id="tr-buscar" placeholder="Número, línea o estación" value="${esc(f.texto)}"></div>
      <select id="tr-categoria"><option value="">Todos los tipos</option>${Object.entries(CATEGORIAS).map(([c, t]) => `<option value="${c}">${t}</option>`).join("")}</select>
      <select id="tr-estado"><option value="">Todos los estados</option>${Object.entries(ESTADOS).map(([c, t]) => `<option value="${c}">${t}</option>`).join("")}</select>
      <button class="boton" id="tr-exportar" title="Descargar la lista filtrada en CSV">${icono("ficha")}Exportar</button>
    </div>
    <div class="resumen-tabla" id="tr-resumen"></div>
    <div class="tarjeta tabla-contenedor">
      <table class="tabla tabla-trenes"><thead><tr id="tr-cabecera">${cabecera()}</tr></thead><tbody id="tr-cuerpo"></tbody></table>
    </div>`;
  const filtrarUno = (id, campo) => destino.querySelector(id).addEventListener("change", (e) => {
    const elegido = e.target.value;
    estado.filtros[campo] = new Set(elegido ? [elegido] : Object.keys(campo === "categorias" ? CATEGORIAS : ESTADOS));
    actualizar();
  });
  filtrarUno("#tr-categoria", "categorias");
  filtrarUno("#tr-estado", "estados");
  destino.querySelector("#tr-buscar").addEventListener("input", (e) => { estado.filtros.texto = e.target.value.trim(); actualizar(); });
  destino.querySelector("#tr-cabecera").addEventListener("click", (e) => {
    const campo = e.target.closest("[data-orden]")?.dataset.orden;
    if (!campo) return;
    orden = { campo, sentido: orden.campo === campo ? -orden.sentido : campo === "retraso" || campo === "velocidad" ? -1 : 1 };
    destino.querySelector("#tr-cabecera").innerHTML = cabecera();
    actualizar();
  });
  destino.querySelector("#tr-cuerpo").addEventListener("click", (e) => {
    const fila = e.target.closest("tr[data-id]");
    if (!fila) return;
    marcada = fila.dataset.id;
    acciones.abrirDetalle(marcada);
    actualizar();
  });
  destino.querySelector("#tr-exportar").onclick = exportar;
  document.removeEventListener("keydown", teclado);
  document.addEventListener("keydown", teclado);
}

/** Permite moverse por la tabla con las flechas y abrir la ficha con Intro. */
function teclado(e) {
  if (!document.getElementById("tr-cuerpo") || ["INPUT", "SELECT"].includes(document.activeElement?.tagName)) {
    if (!document.getElementById("tr-cuerpo")) document.removeEventListener("keydown", teclado);
    return;
  }
  if (!["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) return;
  const ids = lista().map((t) => t.id);
  if (!ids.length) return;
  e.preventDefault();
  if (e.key === "Enter" && marcada) { acciones.abrirDetalle(marcada); return; }
  const posicion = ids.indexOf(marcada);
  marcada = ids[Math.max(0, Math.min(ids.length - 1, posicion + (e.key === "ArrowDown" ? 1 : -1)))] || ids[0];
  actualizar();
  document.querySelector(`#tr-cuerpo tr[data-id="${CSS.escape(marcada)}"]`)?.scrollIntoView({ block: "nearest" });
}

/** Descarga los trenes filtrados en CSV. */
function exportar() {
  const filas = lista().map((t) => [
    t.numero, t.producto, t.linea || "", t.origen || "", t.destino || "", t.estacion_siguiente || "",
    ESTADOS[t.estado] || t.estado, t.estado === "en_marcha" && t.velocidad_kmh ? Math.round(t.velocidad_kmh) : "",
    t.retraso_min ?? "", (t.material || []).join(" + "), t.lat ?? "", t.lon ?? "", t.actualizado || "",
  ]);
  const cabeceras = ["Tren", "Producto", "Línea", "Origen", "Destino", "Siguiente parada", "Estado", "Velocidad (km/h)", "Retraso (min)", "Material", "Latitud", "Longitud", "Posición"];
  const csv = [cabeceras, ...filas].map((f) => f.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const ahora = new Date();
  enlace.download = `trenes-${ahora.toISOString().slice(0, 10)}-${String(ahora.getHours()).padStart(2, "0")}${String(ahora.getMinutes()).padStart(2, "0")}.csv`;
  enlace.click();
  URL.revokeObjectURL(enlace.href);
}

/** Resumen de los trenes filtrados por estado y retraso. */
function resumen(filtrados) {
  const cuenta = (campo, clave) => filtrados.filter((t) => t[campo] === clave).length;
  const conRetraso = filtrados.filter((t) => (t.retraso_min || 0) >= 15).length;
  return `
    <span><b>${filtrados.length}</b> de ${estado.trenes.length} trenes</span>
    ${Object.entries(ESTADOS).map(([clave, texto]) => `<span class="estado e-${clave}">${texto} <b>${cuenta("estado", clave)}</b></span>`).join("")}
    <span class="separador"></span>
    <span>Con 15 min o más de retraso <b>${conRetraso}</b></span>`;
}

/** Repinta las filas de la tabla. */
export function actualizar() {
  const cuerpo = document.getElementById("tr-cuerpo");
  if (!cuerpo) return;
  const filtrados = lista();
  document.getElementById("tr-resumen").innerHTML = resumen(filtrados);
  const ahora = Date.now();
  const nuevos = new Map();
  cuerpo.innerHTML = filtrados.map((t) => {
    const firma = `${t.estado}|${t.retraso_min}|${t.estacion_siguiente}`;
    nuevos.set(t.id, firma);
    const cambio = anteriores.has(t.id) && anteriores.get(t.id) !== firma;
    const clase = [t.estado === "parado_via" ? "fila-alerta" : (t.retraso_min || 0) >= 15 ? "fila-retraso" : "", cambio ? "cambio" : "", t.id === marcada || t.id === estado.detalleId ? "marcada" : ""].join(" ");
    const recorrido = t.origen && t.destino ? `${esc(t.origen)} → ${esc(t.destino)}` : esc(t.destino || "");
    const antiguedad = t.actualizado ? (ahora - Date.parse(t.actualizado)) / 1000 : Infinity;
    return `<tr data-id="${esc(t.id)}" class="${clase}">
      <td class="sin-salto"><b class="num">${esc(t.numero)}</b> ${chipLinea(t)}</td>
      <td>${chipCategoria(t)}</td>
      <td class="recorrido">${recorrido}</td>
      <td>${esc(t.estacion_siguiente || "-")}${t.via ? ` <span class="tenue">vía ${esc(t.via)}</span>` : ""}</td>
      <td>${chipEstado(t.estado)}${t.estado !== "en_marcha" && t.segundos_parado >= 60 ? ` <span class="tenue">${Math.round(t.segundos_parado / 60)} min</span>` : ""}</td>
      <td class="num">${t.estado === "en_marcha" && t.velocidad_kmh >= 1 ? Math.round(t.velocidad_kmh) + " km/h" : "-"}</td>
      <td class="celda-retraso">${textoRetraso(t.retraso_min)}${barraRetraso(t.retraso_min)}</td>
      <td class="tenue num">${esc((t.material || []).join(" + ") || "-")}</td>
      <td class="${antiguedad > 120 ? "posicion-antigua" : "tenue"}">${hace(t.actualizado)}</td>
    </tr>`;
  }).join("") || '<tr><td colspan="9" class="vacio">No hay trenes con estos filtros</td></tr>';
  anteriores = nuevos;
}
