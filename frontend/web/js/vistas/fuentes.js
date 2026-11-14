import { api } from "../api.js";
import { acciones, esSupervisor } from "../estado.js";
import { avisar, esc, hace, icono } from "../util.js";

const FUENTES = {
  flota: ["Visor de Larga Distancia", "Posición, retraso y próxima estación de AV, LD y MD"],
  recorridos: ["Recorridos de Larga Distancia", "Paradas, horarios y trazado de cada tren"],
  posiciones: ["Cercanías · posiciones", "Posición, estado y vía de cada tren (GTFS-RT)"],
  retrasos: ["Cercanías · retrasos", "Retraso por viaje y parada (GTFS-RT)"],
  avisos: ["Cercanías · avisos", "Avisos oficiales de Renfe (GTFS-RT)"],
};
const SERVICIOS = ["usuarios", "red", "trenes", "alertas"];

export function montar(destino) {
  destino.classList.remove("sin-margen");
  destino.innerHTML = `
    <div class="barra"><div><h2>Fuentes de datos</h2><p class="subtitulo">De dónde salen los datos, si están llegando y cuánto tardan</p></div><span class="separador"></span>
      ${esSupervisor() ? `<button class="boton" id="fu-actualizar">${icono("actualizar")}Leer ahora</button><button class="boton" id="fu-recargar">${icono("datos")}Recargar horarios</button>` : ""}</div>
    <div id="fu-resumen" class="resumen-fuentes"></div>
    <div id="fu-tarjetas" class="rejilla-fuentes"></div>
    <div class="rejilla tres">
      <div class="tarjeta"><h3>${icono("servidor")}Servicios</h3><div id="fu-servicios"></div></div>
      <div class="tarjeta"><h3>${icono("estacion")}Horarios GTFS</h3><div id="fu-red"></div></div>
      <div class="tarjeta"><h3>${icono("escudo")}Licencias</h3>
        <ul class="licencias">
          <li><b>Renfe</b> · GTFS, GTFS-RT y visor de Larga Distancia · <a href="https://data.renfe.com" target="_blank" rel="noopener">CC BY 4.0</a></li>
          <li><b>Esri</b> · mapas oscuro, claro y satélite</li>
          <li><b>Instituto Geográfico Nacional</b> · mapa base · CC BY 4.0</li>
          <li><b>OpenRailwayMap</b> · vías reales · CC BY-SA</li>
          <li><b>OpenStreetMap</b> · mapa de reserva · ODbL</li>
        </ul>
        <p class="tenue">Proyecto educativo sin ánimo de lucro.</p></div>
    </div>`;
  const leer = destino.querySelector("#fu-actualizar");
  if (leer) leer.onclick = async () => {
    leer.disabled = true;
    try { await api("/trenes/actualizar", { method: "POST" }); avisar("Datos de Renfe leídos ahora mismo", "info"); } catch (error) { avisar(error.message, "error"); }
    leer.disabled = false;
    acciones.refrescar();
  };
  const recargar = destino.querySelector("#fu-recargar");
  if (recargar) recargar.onclick = async () => {
    try { await api("/red/recargar", { method: "POST" }); avisar("Recargando los horarios de Renfe", "info"); } catch (error) { avisar(error.message, "error"); }
  };
}

function historial(lista) {
  if (!lista.length) return '<div class="historial vacio-historial">Sin lecturas todavía</div>';
  const maximo = Math.max(...lista.map((h) => h.ms || 0), 1);
  return `<div class="historial">${lista.map((h) => `<i class="${h.ok ? "" : "fallo"}" style="height:${h.ok ? Math.max(12, Math.round((h.ms / maximo) * 100)) : 100}%" title="${esc(new Date(h.momento).toLocaleTimeString("es-ES"))} · ${h.ok ? `${h.ms} ms · ${h.elementos} elementos` : "sin respuesta"}"></i>`).join("")}</div>`;
}

function tarjeta(f) {
  const [titulo, descripcion] = FUENTES[f.nombre] || [f.nombre, ""];
  const correctas = f.historial.filter((h) => h.ok).length;
  return `<div class="tarjeta fuente ${f.disponible ? "" : "caida"}">
    <div class="fuente-cabecera"><div><b>${esc(titulo)}</b><small>${esc(descripcion)}</small></div>
      <span class="pildora ${f.disponible ? "ok" : "mal"}">${f.disponible ? "Funcionando" : "Sin datos"}</span></div>
    <div class="metricas">
      <div><small>Latencia</small><b>${f.ultimo_ms ?? "-"}<em> ms</em></b></div>
      <div><small>Elementos</small><b>${f.elementos}</b></div>
      <div><small>Éxito</small><b>${f.historial.length ? Math.round((correctas / f.historial.length) * 100) : "-"}<em>%</em></b></div>
      <div><small>Último dato</small><b class="pequeno">${hace(f.ultimo_ok)}</b></div>
    </div>
    ${historial(f.historial)}
    <div class="fuente-pie"><small class="tenue">Últimas ${f.historial.length} lecturas · altura = tiempo de respuesta</small></div>
    ${f.ultimo_error && !f.disponible ? `<p class="error">${esc(f.ultimo_error)}</p>` : ""}
    <code class="origen" title="${esc(f.origen)}">${esc(f.origen)}</code>
  </div>`;
}

async function medir(servicio) {
  const inicio = performance.now();
  try {
    const respuesta = await fetch(`/api/${servicio}/health`, { cache: "no-store" });
    return { servicio, ok: respuesta.ok, ms: Math.round(performance.now() - inicio) };
  } catch (error) {
    return { servicio, ok: false, ms: null };
  }
}

export async function actualizar() {
  const resumen = document.getElementById("fu-resumen");
  if (!resumen) return;
  try {
    const [fuentes, red, salud] = await Promise.all([api("/trenes/fuentes"), api("/red/estado"), Promise.all(SERVICIOS.map(medir))]);
    if (!document.getElementById("fu-resumen")) return;
    const caidas = fuentes.fuentes.filter((f) => !f.disponible);
    resumen.className = `resumen-fuentes ${caidas.length ? "mal" : "bien"}`;
    resumen.innerHTML = `
      <span class="resumen-icono">${icono(caidas.length ? "aviso" : "pulso")}</span>
      <div><b>${caidas.length ? `${caidas.length} ${caidas.length === 1 ? "fuente sin datos" : "fuentes sin datos"}: ${esc(caidas.map((f) => (FUENTES[f.nombre] || [f.nombre])[0]).join(", "))}` : "Todas las fuentes de Renfe responden"}</b>
        <small>Modo ${esc(fuentes.modo)} · lectura cada ${fuentes.intervalo_s} s · ${fuentes.ciclos.toLocaleString("es-ES")} lecturas desde el arranque · última ${hace(fuentes.actualizado)}</small></div>`;
    document.getElementById("fu-tarjetas").innerHTML = fuentes.fuentes.map(tarjeta).join("");
    document.getElementById("fu-servicios").innerHTML = `<ul class="servicios">${salud.map((s) => `
      <li><span class="punto-estado ${s.ok ? "ok" : "mal"}"></span><b>${s.servicio}</b><span class="tenue">${s.ok ? `${s.ms} ms` : "sin respuesta"}</span></li>`).join("")}
      <li><span class="punto-estado ok"></span><b>panel</b><span class="tenue">nginx</span></li></ul>`;
    document.getElementById("fu-red").innerHTML = red.cargada
      ? `<div class="metricas dos"><div><small>Estaciones</small><b>${red.estaciones.toLocaleString("es-ES")}</b></div><div><small>Líneas en el mapa</small><b>${red.lineas_mapa ?? "-"}</b></div>
          <div><small>Líneas de Cercanías</small><b>${red.lineas_cercanias}</b></div><div><small>Viajes de Cercanías</small><b>${red.viajes_cercanias.toLocaleString("es-ES")}</b></div></div>
          <p class="tenue">Cargados ${hace(red.cargada_en)} · se descargan de nuevo si tienen más de 24 h</p>`
      : `<p class="error">Cargando los horarios de Renfe...</p>${red.errores.map((e) => `<p class="tenue">${esc(e)}</p>`).join("")}`;
  } catch (error) {
    resumen.innerHTML = `<p class="error">${esc(error.message)}</p>`;
  }
}
