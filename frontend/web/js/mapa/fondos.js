/* Capas de fondo del mapa: mapa base, red de líneas, vías de OpenRailwayMap y estaciones. */

import { api } from "../api.js";
import { CATEGORIAS, COLORES, esc } from "../util.js";
import { IndiceLineas } from "./trenes.js";

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
const ATRIBUCION_ESRI = 'Mapa &copy; <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>';
const ATRIBUCION_IGN = 'Mapa &copy; <a href="https://www.ign.es" target="_blank" rel="noopener">Instituto Geográfico Nacional</a> (CC BY 4.0)';
const ATRIBUCION_OSM = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const IGN_BASE = "https://www.ign.es/wmts/ign-base?request=GetTile&service=WMTS&VERSION=1.0.0&Layer=IGNBaseTodo&Style=default&Format=image/png&TileMatrixSet=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}";

export const FONDOS = {
  oscuro: {
    nombre: "Oscuro", tono: "oscuro", miniatura: `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/5/12/15`,
    capas: [
      [`${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 16, attribution: ATRIBUCION_ESRI }],
      [`${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 16, pane: "etiquetas" }],
    ],
  },
  claro: {
    nombre: "Claro", tono: "claro", miniatura: `${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/5/12/15`,
    capas: [
      [`${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 16, attribution: ATRIBUCION_ESRI }],
      [`${ESRI}/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 16, pane: "etiquetas" }],
    ],
  },
  mapa: {
    nombre: "Mapa", tono: "claro", miniatura: IGN_BASE.replace("{z}", 5).replace("{y}", 12).replace("{x}", 15),
    capas: [[IGN_BASE, { maxNativeZoom: 18, attribution: ATRIBUCION_IGN }]],
  },
  satelite: {
    nombre: "Satélite", tono: "satelite", miniatura: `${ESRI}/World_Imagery/MapServer/tile/5/12/15`,
    capas: [
      [`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 18, attribution: `${ATRIBUCION_ESRI}, Maxar, Earthstar Geographics` }],
      [`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 16, pane: "etiquetas" }],
    ],
  },
  osm: {
    nombre: "OpenStreetMap", tono: "oscuro", oculto: true,
    capas: [["https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxNativeZoom: 19, attribution: ATRIBUCION_OSM, className: "teselas-oscuras" }]],
  },
};

const GROSOR = { av: 3.4, ld: 2.4, md: 1.8, cercanias: 2.6 };
const ORDEN = ["md", "ld", "av", "cercanias"];
const BORDE = { oscuro: "#0a0d12", claro: "#ffffff", satelite: "rgba(0,0,0,.75)" };

/** Crea las capas del mapa en el orden de dibujo. */
export function crearPanes(mapa) {
  [["vias", 250], ["lineas", 350], ["etiquetas", 380], ["estaciones", 390]].forEach(([nombre, z]) => {
    const pane = mapa.createPane(nombre);
    pane.style.zIndex = z;
    if (nombre === "etiquetas" || nombre === "vias") pane.style.pointerEvents = "none";
  });
  const encima = [["tooltipPane", 550], ["popupPane", 560]].map(([nombre, z]) => {
    const pane = mapa.getContainer().appendChild(mapa.getPane(nombre));
    pane.style.zIndex = z;
    return pane;
  });
  const alinear = () => {
    const desplazamiento = mapa.containerPointToLayerPoint([0, 0]).multiplyBy(-1);
    encima.forEach((pane) => L.DomUtil.setPosition(pane, desplazamiento));
  };
  mapa.on("move zoom viewreset moveend zoomend resize", alinear);
  alinear();
}

/** Mapa base (oscuro, claro o satélite). */
export class Fondo {

  /** Guarda el mapa y la función que se llama si falla la carga. */
  constructor(mapa, alFallar) {
    this.mapa = mapa;
    this.alFallar = alFallar;
    this.capas = [];
    this.clave = null;
    this.errores = 0;
  }

  /** Tono del fondo actual, oscuro o claro. */
  get tono() {
    return FONDOS[this.clave]?.tono || "oscuro";
  }

  /** Cambia el mapa base. */
  poner(clave) {
    const fondo = FONDOS[clave] || FONDOS.oscuro;
    this.capas.forEach((c) => c.remove());
    this.clave = FONDOS[clave] ? clave : "oscuro";
    this.errores = 0;
    let avisado = false;
    this.capas = fondo.capas.map(([url, opciones]) => {
      const capa = L.tileLayer(url, { maxZoom: 19, ...opciones });
      capa.on("tileerror", () => {
        this.errores += 1;
        if (!avisado && this.errores > 12 && this.clave !== "osm") {
          avisado = true;
          this.alFallar(this.clave);
        }
      });
      return capa.addTo(this.mapa);
    });
    this.mapa.getContainer().dataset.tono = fondo.tono;
  }
}

let datosRed = null;

/** Pide una vez el mapa de la red al servicio de red. */
export async function cargarRed() {
  if (!datosRed) datosRed = await api("/red/mapa");
  return datosRed;
}

/** Coordenadas del trazado de una forma de Cercanías, invertida si hace falta. */
export function geometriaForma(forma) {
  if (!datosRed || !forma) return null;
  const invertida = forma.endsWith("_INV");
  const base = invertida ? forma.slice(0, -4) : forma;
  const linea = datosRed.lineas.find((l) => l.id === base);
  if (!linea) return null;
  return invertida ? [...linea.coords].reverse() : linea.coords;
}

/** Factor de grosor de las líneas según el zoom. */
function factorZoom(zoom) {
  if (zoom <= 5) return 0.6;
  if (zoom <= 6) return 0.75;
  if (zoom <= 7) return 0.9;
  if (zoom <= 9) return 1.1;
  if (zoom <= 11) return 1.4;
  return 1.8;
}

/** Red de líneas de AV, LD, MD y Cercanías dibujada en canvas. */
export class RedLineas {

  /** Prepara el dibujo de las líneas en su capa. */
  constructor(mapa) {
    this.mapa = mapa;
    this.render = L.canvas({ pane: "lineas", padding: 0.4 });
    this.grupo = null;
    this.trazos = [];
    this.tono = "oscuro";
    this.mapa.on("zoomend", () => this.estilo());
  }

  /** Índice de líneas para encarrilar los trenes, si la capa está visible. */
  get indice() {
    return this.grupo && this.mapa.hasLayer(this.grupo) ? this.indiceLineas : null;
  }

  /** Muestra u oculta la red y la carga la primera vez. */
  async mostrar(visible, tono) {
    this.tono = tono;
    if (!visible) {
      if (this.grupo) this.grupo.remove();
      return;
    }
    if (!this.grupo) {
      let datos;
      try { datos = await cargarRed(); } catch (error) { return; }
      if (!datos.lineas.length) { datosRed = null; return; }
      const lineas = [...datos.lineas].sort((a, b) => ORDEN.indexOf(a.categoria) - ORDEN.indexOf(b.categoria));
      const capas = [];
      this.trazos = [];
      for (const linea of lineas) {
        const color = linea.categoria === "cercanias" ? linea.color || COLORES.cercanias : COLORES[linea.categoria];
        const borde = L.polyline(linea.coords, { renderer: this.render, interactive: false, lineCap: "round", lineJoin: "round" });
        const trazo = L.polyline(linea.coords, { renderer: this.render, color, lineCap: "round", lineJoin: "round" })
          .bindTooltip(linea.categoria === "cercanias" ? `Cercanías <b>${esc(linea.nombre)}</b>` : esc(CATEGORIAS[linea.categoria]), { sticky: true, className: "tooltip-linea", direction: "top", offset: [0, -6] });
        this.trazos.push({ linea, borde, trazo });
        capas.push(borde, trazo);
      }
      this.grupo = L.layerGroup(capas);
      this.indiceLineas = new IndiceLineas(datos.lineas);
    }
    this.grupo.addTo(this.mapa);
    this.estilo();
  }

  /** Ajusta el grosor de las líneas al zoom. */
  estilo() {
    if (!this.grupo || !this.mapa.hasLayer(this.grupo)) return;
    const zoom = this.mapa.getZoom();
    const factor = factorZoom(zoom);
    const borde = BORDE[this.tono] || BORDE.oscuro;
    for (const { linea, borde: casing, trazo } of this.trazos) {
      const grosor = GROSOR[linea.categoria] * factor;
      const tenue = linea.categoria === "cercanias" && zoom < 8 ? 0.55 : linea.categoria === "md" && this.tono !== "claro" ? 0.8 : 1;
      casing.setStyle({ color: borde, weight: grosor + 2.4, opacity: 0.9 * tenue });
      trazo.setStyle({ weight: grosor, opacity: tenue });
    }
  }
}

/** Vías reales de OpenRailwayMap. */
export class CapaVias {

  /** Prepara la capa de teselas de OpenRailwayMap. */
  constructor(mapa) {
    this.capa = L.tileLayer("https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png", {
      pane: "vias", maxZoom: 19, subdomains: "abc", opacity: 0.6, className: "teselas-vias",
      attribution: 'Vías: <a href="https://www.openrailwaymap.org/" target="_blank" rel="noopener">OpenRailwayMap</a> (CC BY-SA)',
    });
    this.mapa = mapa;
  }

  /** Muestra u oculta las vías. */
  mostrar(visible) {
    if (visible) this.capa.addTo(this.mapa);
    else this.capa.remove();
  }
}

/** Estaciones de la red con su nombre. */
export class CapaEstaciones {

  /** Guarda el mapa y la función que se llama al pulsar una estación. */
  constructor(mapa, alPulsar) {
    this.mapa = mapa;
    this.alPulsar = alPulsar;
    this.render = L.canvas({ pane: "estaciones", padding: 0.3 });
    this.marcas = null;
    this.visible = false;
    this.tono = "oscuro";
    this.mapa.on("zoomend", () => this.filtrar());
  }

  /** Muestra u oculta las estaciones y las carga la primera vez. */
  async mostrar(visible, tono) {
    this.visible = visible;
    this.tono = tono;
    if (visible && !this.marcas) {
      try {
        const estaciones = await api("/red/estaciones");
        this.marcas = estaciones.map((e) => {
          const marca = L.circleMarker([e.lat, e.lon], { renderer: this.render, radius: 3 })
            .bindTooltip(`<b>${esc(e.nombre)}</b>`, { direction: "top", offset: [0, -4], className: "tooltip-linea" })
            .on("click", () => this.alPulsar(e));
          marca.soloCercanias = !e.servicios.includes("ld");
          return marca;
        });
      } catch (error) {
        return;
      }
    }
    this.filtrar();
  }

  /** Muestra más o menos estaciones según el zoom. */
  filtrar() {
    if (!this.marcas) return;
    const zoom = this.mapa.getZoom();
    const radio = zoom >= 12 ? 5 : zoom >= 9 ? 4 : 2.6;
    const claro = this.tono === "claro";
    for (const marca of this.marcas) {
      const ver = this.visible && (!marca.soloCercanias || zoom >= 10);
      if (ver && !this.mapa.hasLayer(marca)) marca.addTo(this.mapa);
      if (!ver && this.mapa.hasLayer(marca)) marca.remove();
      if (ver) marca.setStyle({ radius: radio, color: claro ? "#3b4652" : "#0a0d12", weight: 1.4, fillColor: claro ? "#ffffff" : "#e8edf2", fillOpacity: 1 });
    }
  }
}
