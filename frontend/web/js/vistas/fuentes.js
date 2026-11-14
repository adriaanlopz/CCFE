import { api } from "../api.js";
import { acciones, esSupervisor } from "../estado.js";
import { avisar, esc, hace, icono } from "../util.js";

const FUENTES = {
  flota: {
    titulo: "Trenes de AV, LD y MD", unidad: "trenes",
    que: "La lista de todos los trenes de Alta Velocidad, Larga y Media Distancia que están circulando, con su posición GPS, su retraso y su próxima estación. Es el mismo fichero que usa el mapa de la web de Renfe.",
    uso: "Pintar cada tren en el mapa, saber si va en marcha o parado y cuánto retraso lleva.",
  },
  recorridos: {
    titulo: "Recorridos de AV, LD y MD", unidad: "recorridos",
    que: "Para cada uno de esos trenes, sus paradas con la hora prevista y el dibujo completo de su trayecto.",
    uso: "La ficha del tren: paradas, horas estimadas y trazado sobre el mapa.",
  },
  posiciones: {
    titulo: "Posición de los Cercanías", unidad: "trenes",
    que: "La posición GPS de cada tren de Cercanías, si está detenido en un andén y en qué vía.",
    uso: "Pintar los Cercanías, saber su línea (C1, C4, R2...) y la vía en la que está.",
  },
  retrasos: {
    titulo: "Retrasos de los Cercanías", unidad: "viajes",
    que: "El retraso, en segundos, de cada viaje de Cercanías en sus próximas paradas.",
    uso: "El retraso que se ve en el mapa, en la tabla de trenes y en las alertas.",
  },
  avisos: {
    titulo: "Avisos oficiales de Cercanías", unidad: "avisos",
    que: "Las incidencias que publica Renfe: obras, cortes de vía, cambios de servicio o de andén.",
    uso: "La pestaña «Avisos oficiales de Renfe» de la pantalla de Alertas.",
  },
};
const GRUPOS = [
  ["Alta Velocidad, Larga y Media Distancia", "Visor público de Renfe: dos ficheros JSON que se actualizan cada pocos segundos", ["flota", "recorridos"]],
  ["Cercanías", "GTFS-RT: el formato estándar de transporte público en tiempo real", ["posiciones", "retrasos", "avisos"]],
];
const SERVICIOS = {
  usuarios: "Entrada al panel y permisos de operador y supervisor",
  red: "Horarios de Renfe: estaciones, líneas y la red del mapa",
  trenes: "Lee Renfe cada 15 s y calcula el estado de cada tren",
  alertas: "Guarda las alertas detectadas y los avisos de Renfe",
};
const GLOSARIO = [
  ["GTFS", "Formato estándar con los horarios fijos del transporte público (paradas, líneas, viajes). Renfe lo publica en abierto."],
  ["GTFS-RT", "La versión en tiempo real de GTFS: dónde está cada vehículo ahora y cuánto retraso lleva."],
  ["Visor de Larga Distancia", "Ficheros que alimentan el mapa de trenes de la web de Renfe. No es una API oficial, pero es pública."],
  ["Tiempo de respuesta", "Lo que tarda Renfe en contestar a cada lectura. Normalmente, menos de medio segundo."],
  ["Modo grabado", "TrenOps lee una copia guardada de datos reales en lugar de Renfe; sirve para enseñarlo sin internet o de madrugada."],
  ["CC BY 4.0", "Licencia de los datos de Renfe: se pueden usar libremente citando a Renfe como fuente."],
];

export function montar(destino) {
  destino.classList.remove("sin-margen");
  destino.innerHTML = `
    <div class="barra"><div><h2>Fuentes de datos</h2><p class="subtitulo">De dónde salen los datos del mapa, qué contiene cada fuente y si está funcionando</p></div><span class="separador"></span>
      ${esSupervisor() ? `<button class="boton" id="fu-actualizar">${icono("actualizar")}Leer ahora</button><button class="boton" id="fu-recargar">${icono("datos")}Recargar horarios</button>` : ""}</div>
    <div id="fu-resumen" class="resumen-fuentes"></div>
    <div class="flujo-datos">
      <div><span>${icono("datos")}</span><b>Renfe publica</b><small>5 ficheros públicos con la posición y el retraso de sus trenes</small></div>
      <i></i>
      <div><span>${icono("servidor")}</span><b>TrenOps los lee</b><small id="fu-flujo-intervalo">El servicio de trenes los descarga y los une</small></div>
      <i></i>
      <div><span>${icono("mapa")}</span><b>Tú los ves</b><small>El panel se actualiza cada 10 s y mueve los trenes entre lecturas</small></div>
    </div>
    <div id="fu-grupos"></div>
    <div class="rejilla tres">
      <div class="tarjeta"><h3>${icono("estacion")}Horarios y red (GTFS)</h3><p class="explica">Ficheros fijos de Renfe con las estaciones, las líneas y los viajes. Se descargan al arrancar y sirven para poner nombres y dibujar la red del mapa.</p><div id="fu-red"></div></div>
      <div class="tarjeta"><h3>${icono("servidor")}Servicios de TrenOps</h3><p class="explica">Las cuatro piezas del sistema. Si alguna no responde, parte del panel deja de funcionar.</p><div id="fu-servicios"></div></div>
      <div class="tarjeta"><h3>${icono("ficha")}Glosario</h3><dl class="glosario">${GLOSARIO.map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join("")}</dl></div>
    </div>
    <p class="tenue pie-fuentes">Datos de Renfe con licencia CC BY 4.0 (data.renfe.com). Mapas de Esri, Instituto Geográfico Nacional (CC BY 4.0), OpenStreetMap (ODbL) y OpenRailwayMap (CC BY-SA). Proyecto educativo sin ánimo de lucro.</p>`;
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

function historial(lista, intervalo) {
  if (!lista.length) return '<div class="historial vacio-historial">Sin lecturas todavía</div>';
  const maximo = Math.max(...lista.map((h) => h.ms || 0), 1);
  return `<div class="historial">${lista.map((h) => `<i class="${h.ok ? "" : "fallo"}" style="height:${h.ok ? Math.max(12, Math.round((h.ms / maximo) * 100)) : 100}%" title="${esc(new Date(h.momento).toLocaleTimeString("es-ES"))} · ${h.ok ? `${h.ms} ms · ${h.elementos} elementos` : "sin respuesta"}"></i>`).join("")}</div>
    <small class="tenue leyenda-historial">Cada barra es una lectura (una cada ${intervalo} s). Más alta = Renfe tardó más en responder. Roja = falló.</small>`;
}

function metrica(nombre, valor, ayuda) {
  return `<div><small>${nombre}</small><b>${valor}</b><em>${ayuda}</em></div>`;
}

function tarjeta(f, intervalo) {
  const info = FUENTES[f.nombre] || { titulo: f.nombre, unidad: "elementos", que: "", uso: "" };
  const correctas = f.historial.filter((h) => h.ok).length;
  return `<div class="tarjeta fuente ${f.disponible ? "" : "caida"}">
    <div class="fuente-cabecera"><b>${esc(info.titulo)}</b><span class="pildora ${f.disponible ? "ok" : "mal"}">${f.disponible ? "Funcionando" : "Sin datos"}</span></div>
    <p class="explica"><b>Qué es.</b> ${info.que}</p>
    <p class="explica"><b>Para qué lo usa TrenOps.</b> ${info.uso}</p>
    <div class="metricas">
      ${metrica("Recibido", `${f.elementos}<em> ${info.unidad}</em>`, "en la última lectura")}
      ${metrica("Respuesta", `${f.ultimo_ms ?? "-"}<em> ms</em>`, "lo que tardó Renfe")}
      ${metrica("Lecturas bien", `${f.historial.length ? Math.round((correctas / f.historial.length) * 100) : "-"}<em>%</em>`, `de las últimas ${f.historial.length}`)}
      ${metrica("Última lectura", `<span class="pequeno">${hace(f.ultimo_ok)}</span>`, "con éxito")}
    </div>
    ${historial(f.historial, intervalo)}
    ${f.ultimo_error && !f.disponible ? `<p class="error">Último error: ${esc(f.ultimo_error)}</p>` : ""}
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
    const [fuentes, red, salud] = await Promise.all([api("/trenes/fuentes"), api("/red/estado"), Promise.all(Object.keys(SERVICIOS).map(medir))]);
    if (!document.getElementById("fu-resumen")) return;
    const caidas = fuentes.fuentes.filter((f) => !f.disponible);
    const grabado = fuentes.modo === "grabado";
    resumen.className = `resumen-fuentes ${caidas.length ? "mal" : "bien"}`;
    resumen.innerHTML = `
      <span class="resumen-icono">${icono(caidas.length ? "aviso" : "pulso")}</span>
      <div><b>${caidas.length ? `${caidas.length} ${caidas.length === 1 ? "fuente sin datos" : "fuentes sin datos"}: ${esc(caidas.map((f) => (FUENTES[f.nombre] || { titulo: f.nombre }).titulo).join(", "))}` : grabado ? "Leyendo la muestra grabada: todas las fuentes responden" : "Todas las fuentes de Renfe responden"}</b>
        <small>${grabado ? "Modo grabado: se usa una copia guardada de datos reales" : "Modo directo: datos de Renfe en este momento"} · ${fuentes.ciclos.toLocaleString("es-ES")} lecturas desde que arrancó · última ${hace(fuentes.actualizado)}</small></div>`;
    document.getElementById("fu-flujo-intervalo").textContent = `El servicio de trenes los descarga cada ${fuentes.intervalo_s} s y los une`;
    const porNombre = Object.fromEntries(fuentes.fuentes.map((f) => [f.nombre, f]));
    document.getElementById("fu-grupos").innerHTML = GRUPOS.map(([titulo, subtitulo, nombres]) => `
      <section class="grupo-fuentes"><h3>${titulo}</h3><p>${subtitulo}</p>
        <div class="rejilla-fuentes">${nombres.filter((n) => porNombre[n]).map((n) => tarjeta(porNombre[n], fuentes.intervalo_s)).join("")}</div></section>`).join("");
    document.getElementById("fu-servicios").innerHTML = `<ul class="servicios">${salud.map((s) => `
      <li><span class="punto-estado ${s.ok ? "ok" : "mal"}"></span><span><b>${s.servicio}</b><small>${SERVICIOS[s.servicio]}</small></span><span class="tenue">${s.ok ? `${s.ms} ms` : "sin respuesta"}</span></li>`).join("")}</ul>`;
    document.getElementById("fu-red").innerHTML = red.cargada
      ? `<div class="metricas dos"><div><small>Estaciones</small><b>${red.estaciones.toLocaleString("es-ES")}</b></div><div><small>Líneas en el mapa</small><b>${red.lineas_mapa ?? "-"}</b></div>
          <div><small>Líneas de Cercanías</small><b>${red.lineas_cercanias}</b></div><div><small>Viajes de Cercanías</small><b>${red.viajes_cercanias.toLocaleString("es-ES")}</b></div></div>
          <p class="tenue">Cargados ${hace(red.cargada_en)} · se descargan de nuevo si tienen más de 24 h</p>`
      : `<p class="error">Cargando los horarios de Renfe...</p>${red.errores.map((e) => `<p class="tenue">${esc(e)}</p>`).join("")}`;
  } catch (error) {
    resumen.innerHTML = `<p class="error">${esc(error.message)}</p>`;
  }
}
