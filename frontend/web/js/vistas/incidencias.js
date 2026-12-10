/* Vista de incidencias y alertas: listas, filtros y formulario para registrar o editar incidencias. */

import { api } from "../api.js";
import { acciones, estado, esSupervisor, puede } from "../estado.js";
import { avisar, esc, hace, icono } from "../util.js";

const NIVELES = { critica: "Críticas", aviso: "Avisos", info: "Información" };
const TIPOS_ALERTA = { retraso: "Retraso", parado_via: "Parado en vía", fuente: "Fuente de datos", sistema: "Sistema", incidencia: "Incidencia" };
const TIPOS = { averia: "Avería", obras: "Obras", via_unica: "Circulación por vía única", meteorologia: "Meteorología adversa", otra: "Otra incidencia" };
const GRAVEDADES = { leve: "Leve", moderada: "Moderada", grave: "Grave" };
const ESTADOS = { abierta: "Abierta", en_curso: "En curso", resuelta: "Resuelta" };
const $ = (id) => document.getElementById(id);

let pestana = "incidencias";
let nivel = "";
let vista = "activas";
let filtroLinea = "";
let editando = null;
let desplegada = null;

/** Formatea una fecha ISO como hora con segundos. */
function horaCompleta(iso) {
  return iso ? new Date(iso).toLocaleTimeString("es-ES") : "";
}

/** Crea la vista de incidencias y alertas. */
export function montar(destino) {
  destino.classList.remove("sin-margen");
  destino.innerHTML = `
    <div class="barra">
      <div><h2>Incidencias</h2><p class="subtitulo">Registra averías, obras o vías únicas: CCFE calcula los trenes afectados, su retraso previsto y avisa</p></div>
      <span class="separador"></span>
      <div class="pestanas" id="in-pestanas"><button data-pestana="incidencias">Incidencias</button><button data-pestana="sistema">Alertas</button><button data-pestana="renfe">Avisos de Renfe</button></div>
      ${puede("incidencias_crear") ? `<button class="boton primario" id="in-nueva">${icono("mas")}Nueva incidencia</button>` : ""}
    </div>
    <div class="resumen-tabla" id="in-filtros"></div>
    <div id="in-lista" class="lista-trabajo"></div>`;
  $("in-pestanas").addEventListener("click", (e) => {
    if (e.target.dataset.pestana) { pestana = e.target.dataset.pestana; $("in-filtros").innerHTML = ""; actualizar(); }
  });
  if ($("in-nueva")) $("in-nueva").onclick = () => abrirFormulario(null);
  $("in-filtros").addEventListener("click", async (e) => {
    const boton = e.target.closest("[data-nivel], [data-vista]");
    if (boton?.dataset.nivel !== undefined) nivel = boton.dataset.nivel;
    if (boton?.dataset.vista) vista = boton.dataset.vista;
    if (boton) actualizar();
    if (e.target.closest("#in-leer-todas")) {
      try { await api("/alertas/alertas/leidas", { method: "PATCH" }); } catch (error) { avisar(error.message, "error"); }
      acciones.refrescar();
      actualizar();
    }
  });
  $("in-filtros").addEventListener("input", (e) => {
    if (e.target.id === "in-linea") { filtroLinea = e.target.value.trim(); actualizar(); }
  });
  $("in-lista").addEventListener("click", accion);
}

/** Atiende los botones de cada fila: editar, cambiar estado, borrar, leer o ver en el mapa. */
async function accion(e) {
  const boton = e.target.closest("[data-accion]");
  if (!boton) return;
  const id = boton.dataset.id;
  try {
    switch (boton.dataset.accion) {
      case "ver-tren":
        acciones.abrirDetalle(id);
        if (location.hash !== "#mapa") location.hash = "#mapa";
        break;
      case "ver-incidencia":
        estado.incidenciaFoco = id;
        if (location.hash !== "#mapa") location.hash = "#mapa";
        else acciones.enfocarIncidencia?.(id);
        break;
      case "leer":
        await api(`/alertas/alertas/${encodeURIComponent(id)}/leida`, { method: "PATCH" });
        break;
      case "estado":
        await api(`/incidencias/incidencias/${encodeURIComponent(id)}/estado`, { method: "PATCH", body: { estado: boton.dataset.estado } });
        avisar(boton.dataset.estado === "resuelta" ? "Incidencia resuelta" : "Incidencia en curso", "info");
        break;
      case "editar":
        abrirFormulario(estado.incidencias.find((i) => i.id === id) || (await api(`/incidencias/incidencias/${encodeURIComponent(id)}`)));
        return;
      case "eliminar":
        if (!confirm("¿Eliminar la incidencia? No se puede deshacer.")) return;
        await api(`/incidencias/incidencias/${encodeURIComponent(id)}`, { method: "DELETE" });
        avisar("Incidencia eliminada", "info");
        break;
      case "afectados":
        desplegada = desplegada === id ? null : id;
        break;
      default:
        return;
    }
  } catch (error) {
    avisar(error.message, "error");
  }
  await acciones.refrescar();
  actualizar();
}

/** Trenes marcados como afectados por una incidencia. */
function afectadosDe(id) {
  return estado.trenes.filter((t) => (t.incidencias || []).some((i) => i.id === id));
}

/** HTML de una incidencia con sus botones según el perfil. */
function filaIncidencia(i) {
  const afectados = afectadosDe(i.id);
  return `<article class="fila-trabajo incidencia g-${esc(i.gravedad)} ${i.activa ? "" : "leida"}">
    <span class="nivel-marca"></span>
    <div class="fila-hora"><b>${horaCompleta(i.creada_en)}</b><small>${hace(i.creada_en)}</small></div>
    <div class="fila-texto">
      <b>${esc(i.titulo)}</b>
      <p>${esc(i.tipo_texto)} · ${esc(i.tramo)}${i.descripcion ? ` · ${esc(i.descripcion)}` : ""}</p>
      ${i.aviso_viajeros ? `<p class="aviso-viajeros">${icono("aviso")}Aviso a viajeros: ${esc(i.aviso_viajeros)}</p>` : ""}
      <small>${GRAVEDADES[i.gravedad]} · ${ESTADOS[i.estado]} · retraso estimado +${i.retraso_estimado} min${i.corta_la_via ? " · corta la vía" : ""} · creada por ${esc(i.creada_por)}</small>
      ${i.activa ? `<button class="enlace-afectados" data-accion="afectados" data-id="${esc(i.id)}">${afectados.length} ${afectados.length === 1 ? "tren afectado" : "trenes afectados"} ${desplegada === i.id ? "▲" : "▼"}</button>` : ""}
      ${desplegada === i.id ? `<div class="afectados">${afectados.map((t) => `<button class="chip-tren" data-accion="ver-tren" data-id="${esc(t.id)}"><b>${esc(t.titulo)}</b><span>${esc((t.incidencias.find((x) => x.id === i.id) || {}).motivo || "")}</span></button>`).join("") || '<span class="tenue">Ningún tren en circulación pasa ahora por aquí.</span>'}</div>` : ""}
    </div>
    <div class="fila-acciones">
      ${i.activa ? `<button class="boton mini" data-accion="ver-incidencia" data-id="${esc(i.id)}">${icono("pin")}Ver en el mapa</button>` : ""}
      ${puede("incidencias_resolver") && i.estado === "abierta" ? `<button class="boton mini fantasma" data-accion="estado" data-estado="en_curso" data-id="${esc(i.id)}">En curso</button>` : ""}
      ${puede("incidencias_resolver") && i.activa ? `<button class="boton mini fantasma" data-accion="estado" data-estado="resuelta" data-id="${esc(i.id)}">Resolver</button><button class="boton mini fantasma" data-accion="editar" data-id="${esc(i.id)}">Editar</button>` : ""}
      ${esSupervisor() ? `<button class="boton mini fantasma peligro" data-accion="eliminar" data-id="${esc(i.id)}">Eliminar</button>` : ""}
    </div>
  </article>`;
}

/** HTML de una alerta. */
function filaAlerta(a) {
  return `<article class="fila-trabajo ${esc(a.nivel)} ${a.leida ? "leida" : ""}">
    <span class="nivel-marca"></span>
    <div class="fila-hora"><b>${horaCompleta(a.fecha)}</b><small>${hace(a.fecha)}</small></div>
    <div class="fila-texto"><b>${esc(a.titulo)}</b><p>${esc(a.mensaje)}</p>
      <small>${esc(NIVELES[a.nivel] ? NIVELES[a.nivel].replace(/s$/, "") : a.nivel)} · ${esc(TIPOS_ALERTA[a.tipo] || a.tipo)}</small></div>
    <div class="fila-acciones">
      ${a.tren_id ? `<button class="boton mini" data-accion="ver-tren" data-id="${esc(a.tren_id)}">${icono("seguir")}Ver en el mapa</button>` : ""}
      ${a.leida ? '<span class="tenue">Leída</span>' : `<button class="boton mini fantasma" data-accion="leer" data-id="${esc(a.id)}">Marcar leída</button>`}
    </div>
  </article>`;
}

/** HTML de un aviso oficial de Renfe. */
function filaAviso(a) {
  return `<article class="fila-trabajo aviso">
    <span class="nivel-marca"></span>
    <div class="fila-hora"><b>${a.inicio ? new Date(a.inicio).toLocaleDateString("es-ES", { day: "numeric", month: "short" }) : "-"}</b><small>${a.fin ? `hasta ${new Date(a.fin).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}` : "sin fin"}</small></div>
    <div class="fila-texto"><b>${esc((a.lineas || []).join(" · ") || "Aviso general")}</b><p>${esc(a.mensaje)}</p><small>Renfe · ${esc(a.id_renfe)}</small></div>
    <div class="fila-acciones"></div>
  </article>`;
}

/** Pinta las listas con los filtros elegidos. */
export async function actualizar() {
  const lista = $("in-lista");
  if (!lista) return;
  document.querySelectorAll("#in-pestanas button").forEach((b) => b.classList.toggle("activo", b.dataset.pestana === pestana));
  const filtros = $("in-filtros");
  try {
    if (pestana === "incidencias") {
      const todas = await api("/incidencias/incidencias");
      if (!$("in-lista")) return;
      const activas = todas.filter((i) => i.activa);
      filtros.innerHTML = `
        <button class="filtro-nivel ${vista === "activas" ? "activo" : ""}" data-vista="activas">Activas <b>${activas.length}</b></button>
        <button class="filtro-nivel ${vista === "resueltas" ? "activo" : ""}" data-vista="resueltas">Resueltas <b>${todas.length - activas.length}</b></button>
        <button class="filtro-nivel ${vista === "todas" ? "activo" : ""}" data-vista="todas">Todas <b>${todas.length}</b></button>
        <span class="separador"></span>
        <span>${activas.reduce((suma, i) => suma + afectadosDe(i.id).length, 0)} trenes afectados ahora</span>`;
      const visibles = todas.filter((i) => vista === "todas" || (vista === "activas" ? i.activa : !i.activa));
      lista.innerHTML = visibles.map(filaIncidencia).join("") || `<p class="vacio">${vista === "activas" ? `No hay incidencias activas.${puede("incidencias_crear") ? " Pulsa «Nueva incidencia» para registrar una." : ""}` : "Nada por aquí."}</p>`;
    } else if (pestana === "sistema") {
      const alertas = await api("/alertas/alertas?limite=200");
      if (!$("in-lista")) return;
      const cuenta = (clave) => alertas.filter((a) => a.nivel === clave).length;
      const sinLeer = alertas.filter((a) => !a.leida).length;
      filtros.innerHTML = `
        <button class="filtro-nivel ${nivel === "" ? "activo" : ""}" data-nivel="">Todas <b>${alertas.length}</b></button>
        ${Object.entries(NIVELES).map(([clave, texto]) => `<button class="filtro-nivel n-${clave} ${nivel === clave ? "activo" : ""}" data-nivel="${clave}"><i></i>${texto} <b>${cuenta(clave)}</b></button>`).join("")}
        <span class="separador"></span><span>${sinLeer} sin leer</span>
        <button class="boton mini" id="in-leer-todas" ${sinLeer ? "" : "disabled"}>Marcar todas como leídas</button>`;
      lista.innerHTML = alertas.filter((a) => !nivel || a.nivel === nivel).map(filaAlerta).join("") || '<p class="vacio">Sin alertas con este filtro.</p>';
    } else {
      const avisos = await api(`/alertas/avisos-renfe${filtroLinea ? `?linea=${encodeURIComponent(filtroLinea.toUpperCase())}` : ""}`);
      if (!$("in-lista")) return;
      if (!$("in-linea")) {
        filtros.innerHTML = `<div class="buscador compacto">${icono("buscar")}<input type="search" id="in-linea" placeholder="Filtrar por línea (C1, R2...)" value="${esc(filtroLinea)}"></div><span class="separador"></span><span id="in-cuenta"></span>`;
      }
      $("in-cuenta").textContent = `${avisos.length} avisos vigentes`;
      lista.innerHTML = avisos.map(filaAviso).join("") || '<p class="vacio">No hay avisos de Renfe con ese filtro.</p>';
    }
  } catch (error) {
    lista.innerHTML = `<p class="error">${esc(error.message)}</p>`;
  }
}

/** HTML de un campo para buscar una estación. */
function campoEstacion(id, etiqueta, valor, opcional) {
  return `<label for="${id}">${etiqueta}${opcional ? ' <span class="tenue">(opcional)</span>' : ""}</label>
    <div class="buscador campo-estacion">${icono("estacion")}<input type="search" id="${id}" autocomplete="off" placeholder="Busca una estación" value="${esc(valor?.nombre || "")}" data-codigo="${esc(valor?.codigo || "")}">
      <div class="sugerencias" id="${id}-sugerencias" hidden></div></div>`;
}

/** Abre el formulario para registrar o editar una incidencia. */
export function abrirFormulario(incidencia) {
  editando = incidencia;
  const panel = $("panel-incidencia");
  $("panel-detalle").hidden = true;
  $("panel-alertas").hidden = true;
  panel.hidden = false;
  $("incidencia-titulo").textContent = incidencia ? "Editar incidencia" : "Nueva incidencia";
  const gravedad = incidencia?.gravedad || "moderada";
  $("incidencia-cuerpo").innerHTML = `
    <form id="form-incidencia" class="formulario">
      <label for="fi-tipo">Tipo</label>
      <select id="fi-tipo" ${incidencia ? "disabled" : ""}>${Object.entries(TIPOS).map(([c, t]) => `<option value="${c}" ${incidencia?.tipo === c ? "selected" : ""}>${t}</option>`).join("")}</select>
      <label>Gravedad</label>
      <div class="segmentos" id="fi-gravedad">${Object.entries(GRAVEDADES).map(([c, t]) => `<button type="button" data-gravedad="${c}" class="${c === gravedad ? "activo" : ""}">${t}</button>`).join("")}</div>
      <label for="fi-titulo">Título</label>
      <input id="fi-titulo" required minlength="3" maxlength="120" placeholder="Avería de catenaria" value="${esc(incidencia?.titulo || "")}">
      ${incidencia ? `<label>Tramo</label><p class="solo-lectura">${esc(incidencia.tramo)}</p>` : `${campoEstacion("fi-desde", "Desde la estación", null, false)}${campoEstacion("fi-hasta", "Hasta la estación", null, true)}`}
      <label for="fi-descripcion">Descripción</label>
      <textarea id="fi-descripcion" rows="3" maxlength="1000" placeholder="Qué ha pasado y qué se está haciendo">${esc(incidencia?.descripcion || "")}</textarea>
      <label for="fi-aviso">Aviso a viajeros <span class="tenue">(opcional)</span></label>
      <textarea id="fi-aviso" rows="2" maxlength="300" placeholder="Texto que se mostraría en las estaciones">${esc(incidencia?.aviso_viajeros || "")}</textarea>
      <div class="error" id="fi-error"></div>
      <div class="acciones-formulario"><button type="button" class="boton" id="fi-cancelar">Cancelar</button><button type="submit" class="boton primario">${incidencia ? "Guardar cambios" : "Registrar incidencia"}</button></div>
    </form>`;
  $("fi-gravedad").onclick = (e) => {
    const boton = e.target.closest("[data-gravedad]");
    if (!boton) return;
    $("fi-gravedad").querySelectorAll("button").forEach((b) => b.classList.toggle("activo", b === boton));
  };
  ["fi-desde", "fi-hasta"].forEach((id) => { if ($(id)) prepararBuscador(id); });
  $("fi-cancelar").onclick = cerrarFormulario;
  $("form-incidencia").onsubmit = guardar;
  setTimeout(() => $("fi-titulo").focus(), 50);
}

/** Conecta un campo de estación con sus sugerencias. */
function prepararBuscador(id) {
  const campo = $(id);
  const caja = $(`${id}-sugerencias`);
  let espera = null;
  let resultados = [];
  campo.addEventListener("input", () => {
    campo.dataset.codigo = "";
    clearTimeout(espera);
    const texto = campo.value.trim();
    if (texto.length < 2) { caja.hidden = true; return; }
    espera = setTimeout(async () => {
      try { resultados = (await api(`/red/estaciones/buscar?q=${encodeURIComponent(texto)}`)).slice(0, 6); } catch (error) { resultados = []; }
      caja.innerHTML = resultados.map((e, i) => `<button type="button" data-indice="${i}">${icono("estacion")}<span><b>${esc(e.nombre)}</b><small>${e.servicios.map((s) => (s === "ld" ? "AV/LD/MD" : "Cercanías")).join(" · ")}</small></span></button>`).join("") || '<p class="tenue">Sin resultados</p>';
      caja.hidden = false;
    }, 200);
  });
  caja.addEventListener("click", (e) => {
    const boton = e.target.closest("[data-indice]");
    if (!boton) return;
    const estacion = resultados[Number(boton.dataset.indice)];
    campo.value = estacion.nombre;
    campo.dataset.codigo = estacion.codigo;
    caja.hidden = true;
  });
}

/** Envía la incidencia nueva o modificada y muestra los errores. */
async function guardar(e) {
  e.preventDefault();
  const error = $("fi-error");
  error.textContent = "";
  const gravedad = $("fi-gravedad").querySelector(".activo")?.dataset.gravedad || "moderada";
  const comunes = { titulo: $("fi-titulo").value.trim(), gravedad, descripcion: $("fi-descripcion").value.trim(), aviso_viajeros: $("fi-aviso").value.trim() };
  try {
    if (editando) {
      await api(`/incidencias/incidencias/${encodeURIComponent(editando.id)}`, { method: "PATCH", body: comunes });
      avisar("Incidencia actualizada", "info");
    } else {
      const desde = $("fi-desde").dataset.codigo;
      const hasta = $("fi-hasta").dataset.codigo || null;
      if (!desde) { error.textContent = "Elige la estación de inicio de la lista de sugerencias."; return; }
      if ($("fi-hasta").value.trim() && !hasta) { error.textContent = "Elige la estación final de la lista o deja el campo vacío."; return; }
      const creada = await api("/incidencias/incidencias", { method: "POST", body: { ...comunes, tipo: $("fi-tipo").value, desde, hasta } });
      avisar(`Incidencia registrada en ${creada.tramo}: +${creada.retraso_estimado} min estimados`, "aviso");
      vista = "activas";
    }
    cerrarFormulario();
    await acciones.refrescar();
    pestana = "incidencias";
    actualizar();
  } catch (fallo) {
    error.textContent = fallo.message;
  }
}

/** Cierra el formulario de incidencia. */
export function cerrarFormulario() {
  editando = null;
  const panel = $("panel-incidencia");
  if (panel) panel.hidden = true;
}
