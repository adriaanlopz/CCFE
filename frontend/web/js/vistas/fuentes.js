import { api } from "../api.js";
import { acciones, esSupervisor } from "../estado.js";
import { avisar, esc, hace } from "../util.js";

const DESCRIPCION = {
  flota: "Posición, retraso y próxima estación de AV, LD y MD (visor de Renfe)",
  recorridos: "Paradas y trazado de cada tren de AV, LD y MD",
  posiciones: "Posición y estado de los trenes de Cercanías (GTFS-RT)",
  retrasos: "Retrasos de Cercanías (GTFS-RT)",
  avisos: "Avisos oficiales de Cercanías (GTFS-RT)",
};

export function montar(destino) {
  destino.classList.remove("sin-margen");
  destino.innerHTML = `
    <div class="barra"><h2>Fuentes de datos</h2><span class="tenue">De dónde salen los datos y si están llegando bien</span><span class="separador"></span>
      ${esSupervisor() ? '<button class="boton" id="fu-actualizar">Actualizar ahora</button><button class="boton" id="fu-recargar">Recargar horarios GTFS</button>' : ""}</div>
    <div class="rejilla">
      <div class="tarjeta" style="grid-column:1/-1"><h3>Tiempo real</h3><div id="fu-tiempo-real"></div></div>
      <div class="tarjeta"><h3>Red (horarios GTFS)</h3><div id="fu-red"></div></div>
      <div class="tarjeta"><h3>Licencia</h3><p class="suave" style="margin:0">Datos de Renfe con licencia CC BY 4.0 (<a href="https://data.renfe.com" target="_blank" rel="noopener" style="color:var(--acento)">data.renfe.com</a>). Los ficheros del visor de Larga Distancia son los de la web pública de Renfe. Mapa base: OpenStreetMap (ODbL) y vías de OpenRailwayMap (CC BY-SA). Proyecto educativo.</p></div>
    </div>`;
  const actualizarAhora = destino.querySelector("#fu-actualizar");
  if (actualizarAhora) actualizarAhora.onclick = async () => {
    try { await api("/trenes/actualizar", { method: "POST" }); avisar("Datos actualizados", "info"); } catch (error) { avisar(error.message, "error"); }
    acciones.refrescar();
  };
  const recargar = destino.querySelector("#fu-recargar");
  if (recargar) recargar.onclick = async () => {
    try { await api("/red/recargar", { method: "POST" }); avisar("Recargando los horarios de Renfe", "info"); } catch (error) { avisar(error.message, "error"); }
  };
}

export async function actualizar() {
  const caja = document.getElementById("fu-tiempo-real");
  if (!caja) return;
  try {
    const [fuentes, red] = await Promise.all([api("/trenes/fuentes"), api("/red/estado")]);
    caja.innerHTML = `<p class="tenue" style="margin-top:0">Modo <b>${esc(fuentes.modo)}</b> · se consulta cada ${fuentes.intervalo_s} s · ${fuentes.ciclos} lecturas · última ${hace(fuentes.actualizado)}</p>
      <table class="tabla"><thead><tr><th>Fuente</th><th>Qué aporta</th><th>Estado</th><th>Elementos</th><th>Último dato</th><th>Origen</th></tr></thead><tbody>
      ${fuentes.fuentes.map((f) => `<tr style="cursor:default"><td><b>${esc(f.nombre)}</b></td><td>${esc(DESCRIPCION[f.nombre] || "")}</td>
        <td class="${f.disponible ? "fuente-ok" : "fuente-mal"}">${f.disponible ? "Funcionando" : "Sin datos"}${f.ultimo_error && !f.disponible ? `<br><small class="tenue">${esc(f.ultimo_error)}</small>` : ""}</td>
        <td class="num">${f.elementos}</td><td class="tenue">${hace(f.ultimo_ok)}</td><td class="tenue" style="word-break:break-all">${esc(f.origen)}</td></tr>`).join("")}
      </tbody></table>`;
    document.getElementById("fu-red").innerHTML = red.cargada
      ? `<p class="fuente-ok" style="margin:0">Cargada ${hace(red.cargada_en)}</p><p class="suave">${red.estaciones} estaciones · ${red.lineas_cercanias} líneas de Cercanías · ${red.viajes_cercanias.toLocaleString("es-ES")} viajes</p>`
      : `<p class="fuente-mal" style="margin:0">Cargando los horarios de Renfe...</p>${red.errores.map((e) => `<p class="tenue">${esc(e)}</p>`).join("")}`;
  } catch (error) {
    caja.innerHTML = `<p class="error">${esc(error.message)}</p>`;
  }
}
