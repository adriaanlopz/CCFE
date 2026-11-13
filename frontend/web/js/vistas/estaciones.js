import { api } from "../api.js";
import { acciones, estado } from "../estado.js";
import { chipCategoria, chipEstado, esc, textoRetraso } from "../util.js";

let resultados = [];

export function montar(destino) {
  destino.classList.remove("sin-margen");
  destino.innerHTML = `
    <div class="barra"><h2>Estaciones</h2><span class="tenue">Próximos trenes de Alta Velocidad, Larga y Media Distancia que pasan por cada estación, con su retraso actual</span></div>
    <div class="dos-columnas">
      <div class="tarjeta">
        <input type="search" id="est-buscar" placeholder="Buscar estación (Madrid, Sants, Zaragoza...)" style="width:100%">
        <div id="est-resultados" class="resultados"></div>
      </div>
      <div class="tarjeta" id="est-paso"><p class="tenue">Elige una estación.</p></div>
    </div>`;
  let espera;
  destino.querySelector("#est-buscar").addEventListener("input", (e) => {
    clearTimeout(espera);
    const texto = e.target.value.trim();
    espera = setTimeout(() => buscar(texto), 250);
  });
  destino.querySelector("#est-resultados").addEventListener("click", (e) => {
    const fila = e.target.closest("[data-codigo]");
    if (fila) seleccionar(resultados.find((r) => r.codigo === fila.dataset.codigo));
  });
  destino.querySelector("#est-paso").addEventListener("click", (e) => {
    const fila = e.target.closest("tr[data-id]");
    if (fila) acciones.abrirDetalle(fila.dataset.id);
  });
  if (estado.estacionSeleccionada) {
    resultados = [estado.estacionSeleccionada];
    pintarResultados();
    seleccionar(estado.estacionSeleccionada);
  }
}

async function buscar(texto) {
  if (texto.length < 2) {
    resultados = [];
    pintarResultados();
    return;
  }
  try {
    resultados = await api(`/red/estaciones/buscar?q=${encodeURIComponent(texto)}`);
  } catch (error) {
    resultados = [];
  }
  pintarResultados();
}

function pintarResultados() {
  const caja = document.getElementById("est-resultados");
  if (!caja) return;
  caja.innerHTML = resultados.map((r) => `<div class="resultado ${estado.estacionSeleccionada?.codigo === r.codigo ? "activo" : ""}" data-codigo="${esc(r.codigo)}">
    <span>${esc(r.nombre)}</span><span class="tenue">${esc((r.servicios || []).map((s) => s === "ld" ? "AV/LD/MD" : "Cercanías").join(" · "))}</span></div>`).join("")
    || '<p class="tenue">Escribe al menos dos letras.</p>';
}

async function seleccionar(estacion) {
  if (!estacion) return;
  estado.estacionSeleccionada = estacion;
  pintarResultados();
  await actualizar();
}

export async function actualizar() {
  const caja = document.getElementById("est-paso");
  const estacion = estado.estacionSeleccionada;
  if (!caja || !estacion) return;
  let paso = [];
  try {
    paso = await api(`/trenes/estaciones/${encodeURIComponent(estacion.codigo)}/paso`);
  } catch (error) {
    caja.innerHTML = `<p class="error">${esc(error.message)}</p>`;
    return;
  }
  caja.innerHTML = `<h3>${esc(estacion.nombre)} <span class="tenue">· código ${esc(estacion.codigo)}</span></h3>
    <table class="tabla"><thead><tr><th>Programada</th><th>Estimada</th><th>Tren</th><th>Recorrido</th><th>Estado</th><th>Retraso</th></tr></thead><tbody>
    ${paso.map((p) => `<tr data-id="${esc(p.tren.id)}">
      <td class="num">${esc(p.programada || "")}</td><td class="num">${esc(p.estimada || "")}</td>
      <td>${chipCategoria(p.tren)} <b class="num">${esc(p.tren.numero)}</b></td>
      <td>${esc(p.tren.origen || "")} → ${esc(p.tren.destino || "")}</td>
      <td>${chipEstado(p.tren.estado)}</td><td>${textoRetraso(p.tren.retraso_min)}</td></tr>`).join("")
    || '<tr><td colspan="6" class="suave" style="padding:16px">Ningún tren en circulación va a pasar ahora por esta estación (los de Cercanías no publican su recorrido)</td></tr>'}
    </tbody></table>`;
}
