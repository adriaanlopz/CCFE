import { acciones, estado, pasaFiltros } from "../estado.js";
import { CATEGORIAS, ESTADOS, chipCategoria, chipEstado, chipLinea, esc, hace, textoRetraso } from "../util.js";

let orden = "retraso";

export function montar(destino) {
  destino.classList.remove("sin-margen");
  const f = estado.filtros;
  destino.innerHTML = `
    <div class="barra">
      <h2>Trenes en circulación</h2>
      <input type="search" id="tr-buscar" placeholder="Número, línea o estación" value="${esc(f.texto)}" style="width:220px">
      <select id="tr-categoria"><option value="">Todos los tipos</option>${Object.entries(CATEGORIAS).map(([c, t]) => `<option value="${c}">${t}</option>`).join("")}</select>
      <select id="tr-estado"><option value="">Todos los estados</option>${Object.entries(ESTADOS).map(([c, t]) => `<option value="${c}">${t}</option>`).join("")}</select>
      <select id="tr-orden"><option value="retraso">Ordenar por retraso</option><option value="numero">Ordenar por número</option><option value="parado">Ordenar por tiempo parado</option></select>
      <span class="separador"></span><span id="tr-resumen" class="tenue"></span>
    </div>
    <div class="tarjeta" style="padding:0;overflow:auto;max-height:calc(100vh - 170px)">
      <table class="tabla"><thead><tr><th>Tren</th><th>Tipo</th><th>Recorrido</th><th>Siguiente parada</th><th>Estado</th><th>Velocidad</th><th>Retraso</th><th>Posición</th></tr></thead><tbody id="tr-cuerpo"></tbody></table>
    </div>`;
  const filtrarUno = (id, campo) => destino.querySelector(id).addEventListener("change", (e) => {
    const valor = e.target.value;
    estado.filtros[campo] = new Set(valor ? [valor] : Object.keys(campo === "categorias" ? CATEGORIAS : ESTADOS));
    actualizar();
  });
  filtrarUno("#tr-categoria", "categorias");
  filtrarUno("#tr-estado", "estados");
  destino.querySelector("#tr-buscar").addEventListener("input", (e) => { estado.filtros.texto = e.target.value.trim(); actualizar(); });
  destino.querySelector("#tr-orden").addEventListener("change", (e) => { orden = e.target.value; actualizar(); });
  destino.querySelector("#tr-cuerpo").addEventListener("click", (e) => {
    const fila = e.target.closest("tr[data-id]");
    if (fila) acciones.abrirDetalle(fila.dataset.id);
  });
}

export function actualizar() {
  const cuerpo = document.getElementById("tr-cuerpo");
  if (!cuerpo) return;
  const lista = estado.trenes.filter(pasaFiltros);
  if (orden === "numero") lista.sort((a, b) => a.numero.localeCompare(b.numero));
  else if (orden === "parado") lista.sort((a, b) => (b.estado !== "en_marcha") - (a.estado !== "en_marcha") || b.segundos_parado - a.segundos_parado);
  else lista.sort((a, b) => (b.retraso_min || 0) - (a.retraso_min || 0));
  document.getElementById("tr-resumen").textContent = `${lista.length} de ${estado.trenes.length} trenes`;
  cuerpo.innerHTML = lista.map((t) => {
    const clase = t.estado === "parado_via" ? "fila-alerta" : (t.retraso_min || 0) >= 15 ? "fila-retraso" : "";
    const recorrido = t.origen && t.destino ? `${esc(t.origen)} → ${esc(t.destino)}` : esc(t.destino || "");
    return `<tr data-id="${esc(t.id)}" class="${clase}">
      <td class="sin-salto"><b class="num">${esc(t.numero)}</b> ${chipLinea(t)}</td>
      <td>${chipCategoria(t)}</td>
      <td>${recorrido}</td>
      <td>${esc(t.estacion_siguiente || "-")}${t.via ? ` <span class="tenue">vía ${esc(t.via)}</span>` : ""}</td>
      <td>${chipEstado(t.estado)}${t.estado !== "en_marcha" && t.segundos_parado >= 60 ? ` <span class="tenue">${Math.round(t.segundos_parado / 60)} min</span>` : ""}</td>
      <td class="num">${t.estado === "en_marcha" && t.velocidad_kmh >= 1 ? Math.round(t.velocidad_kmh) + " km/h" : "-"}</td>
      <td>${textoRetraso(t.retraso_min)}</td>
      <td class="tenue">${hace(t.actualizado)}</td>
    </tr>`;
  }).join("") || '<tr><td colspan="8" class="suave" style="padding:20px">No hay trenes con estos filtros</td></tr>';
}
