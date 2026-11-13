import { api } from "../api.js";
import { acciones } from "../estado.js";
import { esc, hace } from "../util.js";

let pestana = "sistema";
let filtroLinea = "";

export function montar(destino) {
  destino.classList.remove("sin-margen");
  destino.innerHTML = `
    <div class="barra">
      <h2>Alertas</h2>
      <div class="pestanas" id="al-pestanas"><button data-pestana="sistema">Detectadas por TrenOps</button><button data-pestana="renfe">Avisos oficiales de Renfe</button></div>
      <input type="search" id="al-linea" placeholder="Filtrar por línea (C1, R2...)" value="${esc(filtroLinea)}" style="width:200px">
      <span class="separador"></span><span id="al-resumen" class="tenue"></span>
    </div>
    <div id="al-lista"></div>`;
  destino.querySelector("#al-pestanas").addEventListener("click", (e) => {
    if (e.target.dataset.pestana) { pestana = e.target.dataset.pestana; actualizar(); }
  });
  destino.querySelector("#al-linea").addEventListener("input", (e) => { filtroLinea = e.target.value.trim(); actualizar(); });
  destino.querySelector("#al-lista").addEventListener("click", (e) => {
    const tren = e.target.closest("[data-tren]");
    if (tren) acciones.abrirDetalle(tren.dataset.tren);
  });
}

export async function actualizar() {
  const lista = document.getElementById("al-lista");
  if (!lista) return;
  document.querySelectorAll("#al-pestanas button").forEach((b) => b.classList.toggle("activo", b.dataset.pestana === pestana));
  document.getElementById("al-linea").hidden = pestana !== "renfe";
  try {
    if (pestana === "sistema") {
      const alertas = await api("/alertas/alertas?limite=200");
      document.getElementById("al-resumen").textContent = `${alertas.length} alertas`;
      lista.innerHTML = alertas.map((a) => `<div class="alerta ${esc(a.nivel)} ${a.leida ? "leida" : ""}" ${a.tren_id ? `data-tren="${esc(a.tren_id)}" style="cursor:pointer"` : ""}>
        <b>${esc(a.titulo)}</b>${esc(a.mensaje)}<small>${hace(a.fecha)} · ${esc(a.nivel)} · ${esc(a.tipo)}${a.tren_id ? " · pulsa para ver el tren" : ""}</small></div>`).join("")
        || '<p class="suave">Sin alertas por ahora.</p>';
    } else {
      const avisos = await api(`/alertas/avisos-renfe${filtroLinea ? `?linea=${encodeURIComponent(filtroLinea.toUpperCase())}` : ""}`);
      document.getElementById("al-resumen").textContent = `${avisos.length} avisos vigentes`;
      lista.innerHTML = avisos.map((a) => `<div class="alerta aviso"><b>${esc((a.lineas || []).join(" · ") || "Aviso general")}</b>${esc(a.mensaje)}
        <small>${a.inicio ? `desde ${new Date(a.inicio).toLocaleString("es-ES")}` : ""}${a.fin ? ` hasta ${new Date(a.fin).toLocaleString("es-ES")}` : ""} · ${esc(a.id_renfe)}</small></div>`).join("")
        || '<p class="suave">No hay avisos de Renfe con ese filtro.</p>';
    }
  } catch (error) {
    lista.innerHTML = `<p class="error">${esc(error.message)}</p>`;
  }
}
