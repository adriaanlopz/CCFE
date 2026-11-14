import { api } from "../api.js";
import { acciones } from "../estado.js";
import { avisar, esc, hace, icono } from "../util.js";

const NIVELES = { critica: "Críticas", aviso: "Avisos", info: "Información" };
const TIPOS = { retraso: "Retraso", parado_via: "Parado en vía", fuente: "Fuente de datos", sistema: "Sistema" };

let pestana = "sistema";
let nivel = "";
let filtroLinea = "";

function horaCompleta(iso) {
  return iso ? new Date(iso).toLocaleTimeString("es-ES") : "";
}

export function montar(destino) {
  destino.classList.remove("sin-margen");
  destino.innerHTML = `
    <div class="barra">
      <div><h2>Alertas</h2><p class="subtitulo">Lo que CCFE detecta solo y los avisos oficiales que publica Renfe</p></div>
      <span class="separador"></span>
      <div class="pestanas" id="al-pestanas"><button data-pestana="sistema">Detectadas por CCFE</button><button data-pestana="renfe">Avisos oficiales de Renfe</button></div>
    </div>
    <div class="resumen-tabla" id="al-filtros"></div>
    <div id="al-lista" class="lista-trabajo"></div>`;
  destino.querySelector("#al-pestanas").addEventListener("click", (e) => {
    if (e.target.dataset.pestana) { pestana = e.target.dataset.pestana; actualizar(); }
  });
  destino.querySelector("#al-filtros").addEventListener("click", async (e) => {
    const boton = e.target.closest("[data-nivel]");
    if (boton) { nivel = boton.dataset.nivel; actualizar(); }
    if (e.target.closest("#al-leer-todas")) {
      try { await api("/alertas/alertas/leidas", { method: "PATCH" }); } catch (error) { avisar(error.message, "error"); }
      acciones.refrescar();
      actualizar();
    }
  });
  destino.querySelector("#al-filtros").addEventListener("input", (e) => {
    if (e.target.id === "al-linea") { filtroLinea = e.target.value.trim(); actualizar(); }
  });
  destino.querySelector("#al-lista").addEventListener("click", async (e) => {
    const ver = e.target.closest("[data-ver]");
    const leer = e.target.closest("[data-leer]");
    if (ver) {
      acciones.abrirDetalle(ver.dataset.ver);
      if (location.hash !== "#mapa") location.hash = "#mapa";
    }
    if (leer) {
      try { await api(`/alertas/alertas/${encodeURIComponent(leer.dataset.leer)}/leida`, { method: "PATCH" }); } catch (error) { avisar(error.message, "error"); }
      acciones.refrescar();
      actualizar();
    }
  });
}

function filtrosSistema(alertas) {
  const cuenta = (clave) => alertas.filter((a) => a.nivel === clave).length;
  const sinLeer = alertas.filter((a) => !a.leida).length;
  return `
    <button class="filtro-nivel ${nivel === "" ? "activo" : ""}" data-nivel="">Todas <b>${alertas.length}</b></button>
    ${Object.entries(NIVELES).map(([clave, texto]) => `<button class="filtro-nivel n-${clave} ${nivel === clave ? "activo" : ""}" data-nivel="${clave}"><i></i>${texto} <b>${cuenta(clave)}</b></button>`).join("")}
    <span class="separador"></span>
    <span>${sinLeer} sin leer</span>
    <button class="boton mini" id="al-leer-todas" ${sinLeer ? "" : "disabled"}>Marcar todas como leídas</button>`;
}

function filaAlerta(a) {
  return `<article class="fila-trabajo ${esc(a.nivel)} ${a.leida ? "leida" : ""}">
    <span class="nivel-marca"></span>
    <div class="fila-hora"><b>${horaCompleta(a.fecha)}</b><small>${hace(a.fecha)}</small></div>
    <div class="fila-texto"><b>${esc(a.titulo)}</b><p>${esc(a.mensaje)}</p>
      <small>${esc(NIVELES[a.nivel] ? NIVELES[a.nivel].replace(/s$/, "") : a.nivel)} · ${esc(TIPOS[a.tipo] || a.tipo)}</small></div>
    <div class="fila-acciones">
      ${a.tren_id ? `<button class="boton mini" data-ver="${esc(a.tren_id)}">${icono("seguir")}Ver en el mapa</button>` : ""}
      ${a.leida ? '<span class="tenue">Leída</span>' : `<button class="boton mini fantasma" data-leer="${esc(a.id)}">Marcar leída</button>`}
    </div>
  </article>`;
}

function filaAviso(a) {
  return `<article class="fila-trabajo aviso">
    <span class="nivel-marca"></span>
    <div class="fila-hora"><b>${a.inicio ? new Date(a.inicio).toLocaleDateString("es-ES", { day: "numeric", month: "short" }) : "-"}</b><small>${a.fin ? `hasta ${new Date(a.fin).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}` : "sin fin"}</small></div>
    <div class="fila-texto"><b>${esc((a.lineas || []).join(" · ") || "Aviso general")}</b><p>${esc(a.mensaje)}</p><small>Renfe · ${esc(a.id_renfe)}</small></div>
    <div class="fila-acciones"></div>
  </article>`;
}

export async function actualizar() {
  const lista = document.getElementById("al-lista");
  if (!lista) return;
  document.querySelectorAll("#al-pestanas button").forEach((b) => b.classList.toggle("activo", b.dataset.pestana === pestana));
  const filtros = document.getElementById("al-filtros");
  try {
    if (pestana === "sistema") {
      const alertas = await api("/alertas/alertas?limite=200");
      if (!document.getElementById("al-lista")) return;
      filtros.innerHTML = filtrosSistema(alertas);
      const visibles = alertas.filter((a) => !nivel || a.nivel === nivel);
      lista.innerHTML = visibles.map(filaAlerta).join("") || '<p class="vacio">Sin alertas con este filtro.</p>';
    } else {
      const avisos = await api(`/alertas/avisos-renfe${filtroLinea ? `?linea=${encodeURIComponent(filtroLinea.toUpperCase())}` : ""}`);
      if (!document.getElementById("al-lista")) return;
      if (!document.getElementById("al-linea")) {
        filtros.innerHTML = `<div class="buscador compacto">${icono("buscar")}<input type="search" id="al-linea" placeholder="Filtrar por línea (C1, R2...)" value="${esc(filtroLinea)}"></div><span class="separador"></span><span id="al-cuenta"></span>`;
      }
      document.getElementById("al-cuenta").textContent = `${avisos.length} avisos vigentes`;
      lista.innerHTML = avisos.map(filaAviso).join("") || '<p class="vacio">No hay avisos de Renfe con ese filtro.</p>';
    }
  } catch (error) {
    lista.innerHTML = `<p class="error">${esc(error.message)}</p>`;
  }
}
