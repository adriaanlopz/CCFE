/* Capa animada de trenes: los mueve suavemente sobre las vías entre lecturas y los dibuja en canvas. */

import { CORTOS, colorTren } from "../util.js";

const METROS_GRADO = 111320;
const MAX_EXTRAPOLACION_S = 45;
const SUAVIZADO_S = 0.7;
const SALTO_MAXIMO_M = 5000;
const SALTO_PISTA_M = 1500;
const ENGANCHE_PISTA_M = 60;
const CURVA_MIN_PX = 44;
const DISTANCIA_TRAZADO_M = 400;
const RADIO_TOQUE = 13;
const LARGO_M = { av: 200, ld: 185, md: 100, cercanias: 100 };
const LARGO_COCHE_M = 25;
const ESTELA_S = 90;
const MUESTREO_ESTELA_MS = 2000;
const SEPARACION_ESTELA_S = 15;
const CELDA = 0.05;
const RADIO_VIA_M = { av: 8000, ld: 8000, md: 8000, cercanias: 800 };
const PESOS = {
  av: { av: 1, ld: 1.3, md: 1.8 },
  ld: { av: 1, ld: 1, md: 1.3 },
  md: { md: 1, ld: 1, av: 1.3 },
  cercanias: { cercanias: 1 },
};
const TONOS = {
  oscuro: { cuerpo: "#f4f6f8", borde: "#05070a", rastro: "255,255,255", cristal: "rgba(8,11,16,.8)", texto: "#f2f5f8", contorno: "rgba(8,10,14,.92)", halo: "255,255,255" },
  satelite: { cuerpo: "#f4f6f8", borde: "#05070a", rastro: "255,255,255", cristal: "rgba(8,11,16,.8)", texto: "#f2f5f8", contorno: "rgba(8,10,14,.92)", halo: "255,255,255" },
  claro: { cuerpo: "#141920", borde: "#ffffff", rastro: "20,25,32", cristal: "rgba(255,255,255,.75)", texto: "#111820", contorno: "rgba(255,255,255,.95)", halo: "20,25,32" },
};

/** Convierte grados en radianes. */
function rad(grados) {
  return (grados * Math.PI) / 180;
}

/** Desplaza un punto unos metros en una dirección. */
function mover(lat, lon, rumbo, metros) {
  return [
    lat + (metros * Math.cos(rad(rumbo))) / METROS_GRADO,
    lon + (metros * Math.sin(rad(rumbo))) / (METROS_GRADO * Math.cos(rad(lat))),
  ];
}

/** Distancia aproximada en metros entre dos puntos. */
function distancia(lat1, lon1, lat2, lon2) {
  const x = (lon2 - lon1) * METROS_GRADO * Math.cos(rad((lat1 + lat2) / 2));
  const y = (lat2 - lat1) * METROS_GRADO;
  return Math.hypot(x, y);
}

/** Diferencia entre dos rumbos, entre -180 y 180 grados. */
function diferenciaAngulo(a, b) {
  return ((b - a + 540) % 360) - 180;
}

/** Proyecta un punto sobre un segmento y da la distancia y la posición. */
function proyectarTramo(lat, lon, a, b) {
  const escala = METROS_GRADO * Math.cos(rad(lat));
  const ax = (a[1] - lon) * escala, ay = (a[0] - lat) * METROS_GRADO;
  const bx = (b[1] - lon) * escala, by = (b[0] - lat) * METROS_GRADO;
  const dx = bx - ax, dy = by - ay;
  const largo2 = dx * dx + dy * dy;
  const t = largo2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / largo2)) : 0;
  return { t, d: Math.hypot(ax + dx * t, ay + dy * t) };
}

/** Línea con distancias acumuladas para mover un tren a lo largo de ella. */
export class Trazado {

  /** Calcula las distancias acumuladas del trazado. */
  constructor(coordenadas) {
    this.puntos = coordenadas.map(([lat, lon]) => [lat, lon]);
    this.acumulado = [0];
    for (let i = 1; i < this.puntos.length; i++) {
      const [a, b] = [this.puntos[i - 1], this.puntos[i]];
      this.acumulado.push(this.acumulado[i - 1] + distancia(a[0], a[1], b[0], b[1]));
    }
    this.largo = this.acumulado[this.acumulado.length - 1] || 0;
  }

  /** Punto del trazado más cercano a unas coordenadas. */
  proyectar(lat, lon) {
    let mejor = { d: Infinity, s: 0, i: 1 };
    for (let i = 1; i < this.puntos.length; i++) {
      const { t, d } = proyectarTramo(lat, lon, this.puntos[i - 1], this.puntos[i]);
      if (d < mejor.d) mejor = { d, s: this.acumulado[i - 1] + (this.acumulado[i] - this.acumulado[i - 1]) * t, i };
    }
    return mejor;
  }

  /** Rumbo del trazado en un tramo. */
  rumboEn(i) {
    const [a, b] = [this.puntos[Math.max(0, i - 1)], this.puntos[Math.min(this.puntos.length - 1, i)]];
    const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
    const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  /** Coordenadas y rumbo a una distancia del inicio. */
  punto(s) {
    const objetivo = Math.max(0, Math.min(this.largo, s));
    let bajo = 1, alto = this.acumulado.length - 1;
    while (bajo < alto) {
      const medio = (bajo + alto) >> 1;
      if (this.acumulado[medio] < objetivo) bajo = medio + 1;
      else alto = medio;
    }
    const i = Math.max(1, bajo);
    const tramo = this.acumulado[i] - this.acumulado[i - 1];
    const t = tramo ? (objetivo - this.acumulado[i - 1]) / tramo : 0;
    const [a, b] = [this.puntos[i - 1], this.puntos[i]];
    return { lat: a[0] + (b[0] - a[0]) * t, lon: a[1] + (b[1] - a[1]) * t, i };
  }

  /** Avanza unos metros por el trazado desde una posición. */
  avanzar(lat, lon, metros, rumbo) {
    if (this.puntos.length < 2) return null;
    const proyeccion = this.proyectar(lat, lon);
    if (proyeccion.d > DISTANCIA_TRAZADO_M) return null;
    const rumboTramo = this.rumboEn(proyeccion.i);
    const sentido = rumbo === null || rumbo === undefined || Math.abs(diferenciaAngulo(rumbo, rumboTramo)) <= 90 ? 1 : -1;
    const s = Math.max(0, Math.min(this.largo, proyeccion.s + sentido * metros));
    const destino = this.punto(s);
    const rumboFinal = (this.rumboEn(destino.i) + (sentido > 0 ? 0 : 180)) % 360;
    return { lat: destino.lat, lon: destino.lon, rumbo: rumboFinal, trazado: this, s, sentido };
  }

  /** Puntos del trazado entre dos distancias. */
  tramo(desde, hasta) {
    const [a, b] = desde <= hasta ? [desde, hasta] : [hasta, desde];
    const inicio = this.punto(a), fin = this.punto(b);
    const puntos = [[inicio.lat, inicio.lon]];
    for (let i = inicio.i; i < fin.i; i++) puntos.push(this.puntos[i]);
    puntos.push([fin.lat, fin.lon]);
    return desde <= hasta ? puntos : puntos.reverse();
  }

  /** Corta el trazado en el punto más cercano a una posición. */
  partir(lat, lon) {
    const { s } = this.proyectar(lat, lon);
    const corte = this.punto(s);
    const antes = this.puntos.slice(0, corte.i).concat([[corte.lat, corte.lon]]);
    const despues = [[corte.lat, corte.lon]].concat(this.puntos.slice(corte.i));
    return { antes, despues };
  }
}

/** Índice por celdas de las líneas para encontrar la vía de cada tren. */
export class IndiceLineas {

  /** Reparte los trazados de las líneas en celdas. */
  constructor(lineas) {
    this.lineas = lineas.filter((l) => l.coords?.length > 1).map((l) => ({ ...l, trazado: new Trazado(l.coords) }));
    this.celdas = new Map();
    this.lineas.forEach((linea, li) => {
      const puntos = linea.trazado.puntos;
      for (let i = 1; i < puntos.length; i++) {
        const [a, b] = [puntos[i - 1], puntos[i]];
        const pasos = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / (CELDA / 2)));
        const vistas = new Set();
        for (let k = 0; k <= pasos; k++) {
          const clave = `${Math.floor((a[0] + ((b[0] - a[0]) * k) / pasos) / CELDA)},${Math.floor((a[1] + ((b[1] - a[1]) * k) / pasos) / CELDA)}`;
          if (vistas.has(clave)) continue;
          vistas.add(clave);
          if (!this.celdas.has(clave)) this.celdas.set(clave, []);
          this.celdas.get(clave).push([li, i]);
        }
      }
    });
  }

  /** Busca la línea más probable por la que va un tren. */
  buscar(lat, lon, tren) {
    const pesos = PESOS[tren.categoria] || PESOS.md;
    const radio = RADIO_VIA_M[tren.categoria] || 5000;
    const forma = tren.forma ? tren.forma.replace(/_INV$/, "") : null;
    const anilloLat = Math.ceil(radio / (CELDA * METROS_GRADO)) + 1;
    const anilloLon = Math.ceil(radio / (CELDA * METROS_GRADO * Math.cos(rad(lat)))) + 1;
    const cx = Math.floor(lat / CELDA), cy = Math.floor(lon / CELDA);
    const revisados = new Set();
    let mejor = null;
    for (let x = cx - anilloLat; x <= cx + anilloLat; x++) {
      for (let y = cy - anilloLon; y <= cy + anilloLon; y++) {
        for (const [li, i] of this.celdas.get(`${x},${y}`) || []) {
          const clave = li * 1000000 + i;
          if (revisados.has(clave)) continue;
          revisados.add(clave);
          const linea = this.lineas[li];
          let peso = pesos[linea.categoria];
          if (!peso) continue;
          if (tren.categoria === "cercanias") {
            if (forma && linea.id === forma) peso = 0.35;
            else if (tren.linea && linea.nombre === tren.linea) peso = 0.6;
          }
          const { t, d } = proyectarTramo(lat, lon, linea.trazado.puntos[i - 1], linea.trazado.puntos[i]);
          if (d > radio) continue;
          const coste = d * peso;
          if (!mejor || coste < mejor.coste) mejor = { coste, linea, i, t };
        }
      }
    }
    if (!mejor) return null;
    const { trazado } = mejor.linea;
    const s = trazado.acumulado[mejor.i - 1] + (trazado.acumulado[mejor.i] - trazado.acumulado[mejor.i - 1]) * mejor.t;
    return { trazado, s, i: mejor.i };
  }
}

/** Capa que anima y dibuja todos los trenes en un canvas. */
export class CapaTrenes {

  /** Crea el canvas, conecta los eventos del mapa y arranca la animación. */
  constructor(mapa, contenedor, opciones) {
    this.mapa = mapa;
    this.opciones = opciones;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "capa-trenes";
    contenedor.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d");
    this.estados = new Map();
    this.visibles = new Set();
    this.puntos = [];
    this.seleccionado = null;
    this.encima = null;
    this.zoomando = false;
    this.indiceUsado = null;
    this.ultimo = performance.now();
    this.alFotograma = null;
    this.eventos = {
      zoomstart: () => { this.zoomando = true; this.canvas.classList.add("oculto"); },
      zoomend: () => { this.zoomando = false; this.dibujar(); this.canvas.classList.remove("oculto"); },
      resize: () => this.ajustar(),
      mousemove: (e) => this.pasar(e.containerPoint),
      mouseout: () => this.pasar(null),
      click: (e) => {
        const id = this.buscar(e.containerPoint, RADIO_TOQUE + 4);
        if (id) this.opciones.alPulsar(id);
      },
    };
    Object.entries(this.eventos).forEach(([nombre, funcion]) => mapa.on(nombre, funcion));
    this.ajustar();
    this.bucle = requestAnimationFrame((t) => this.fotograma(t));
  }

  /** Para la animación y desconecta los eventos. */
  destruir() {
    cancelAnimationFrame(this.bucle);
    Object.entries(this.eventos).forEach(([nombre, funcion]) => this.mapa.off(nombre, funcion));
    this.canvas.remove();
  }

  /** Ajusta el canvas al tamaño del mapa y a la densidad de la pantalla. */
  ajustar() {
    const tamano = this.mapa.getSize();
    const ratio = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(tamano.x * ratio);
    this.canvas.height = Math.round(tamano.y * ratio);
    this.canvas.style.width = `${tamano.x}px`;
    this.canvas.style.height = `${tamano.y}px`;
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  /** Índice de líneas disponible, o null. */
  indice() {
    return this.opciones.indice ? this.opciones.indice() : null;
  }

  /** Coloca un tren sobre la línea más probable. */
  encarrilar(e, indice) {
    if (!indice) return null;
    const encontrado = indice.buscar(e.baseLat, e.baseLon, e.tren);
    if (!encontrado) return null;
    const rumboTramo = encontrado.trazado.rumboEn(encontrado.i);
    const rumbo = e.tren.rumbo;
    let sentido = 1;
    if (rumbo !== null && rumbo !== undefined) sentido = Math.abs(diferenciaAngulo(rumbo, rumboTramo)) <= 90 ? 1 : -1;
    else if (e.via && e.via.trazado === encontrado.trazado) sentido = e.via.sentido;
    return { trazado: encontrado.trazado, s: encontrado.s, sentido };
  }

  /** Crea la estela inicial del tren con sus últimas posiciones. */
  sembrarRastro(e, estela, ahoraMs) {
    const puntos = (estela || []).slice(0, -1);
    e.rastro = puntos.map(([lat, lon], i) => {
      let punto = { lat, lon };
      if (e.via) {
        const proyeccion = e.via.trazado.proyectar(lat, lon);
        if (proyeccion.d < RADIO_VIA_M[e.tren.categoria]) punto = e.via.trazado.punto(proyeccion.s);
      }
      return { lat: punto.lat, lon: punto.lon, t: ahoraMs - (puntos.length - i) * SEPARACION_ESTELA_S * 1000 };
    });
  }

  /** Recibe la nueva lectura de trenes y prepara su animación. */
  datos(trenes, filtro) {
    const presentes = new Set();
    this.visibles = new Set();
    const ahoraMs = Date.now();
    const indice = this.indice();
    const cambioIndice = indice !== this.indiceUsado;
    this.indiceUsado = indice;
    for (const tren of trenes) {
      if (tren.lat === null || tren.lon === null) continue;
      presentes.add(tren.id);
      if (filtro(tren)) this.visibles.add(tren.id);
      const momento = Date.parse(tren.actualizado) || ahoraMs;
      let e = this.estados.get(tren.id);
      if (!e) {
        e = { tren, lat: tren.lat, lon: tren.lon, rumbo: tren.rumbo, baseLat: tren.lat, baseLon: tren.lon, baseT: momento, trazado: null, via: null, rastro: [], muestra: 0 };
        this.estados.set(tren.id, e);
        e.via = this.encarrilar(e, indice);
        this.sembrarRastro(e, tren.estela, ahoraMs);
        const objetivo = this.objetivo(e);
        Object.assign(e, { lat: objetivo.lat, lon: objetivo.lon, rumbo: objetivo.rumbo });
        continue;
      }
      e.tren = tren;
      const nuevaLectura = tren.lat !== e.baseLat || tren.lon !== e.baseLon || momento !== e.baseT;
      if (nuevaLectura) Object.assign(e, { baseLat: tren.lat, baseLon: tren.lon, baseT: momento });
      if (nuevaLectura || cambioIndice) e.via = this.encarrilar(e, indice);
      if (distancia(e.lat, e.lon, tren.lat, tren.lon) > SALTO_MAXIMO_M + (e.via ? RADIO_VIA_M[tren.categoria] : 0)) {
        const objetivo = this.objetivo(e);
        Object.assign(e, { lat: objetivo.lat, lon: objetivo.lon, rastro: [] });
      }
    }
    for (const id of [...this.estados.keys()]) if (!presentes.has(id)) this.estados.delete(id);
  }

  /** Asigna al tren elegido el trazado de su recorrido. */
  ponerTrazado(id, coordenadas) {
    for (const e of this.estados.values()) e.trazado = null;
    const e = this.estados.get(id);
    if (e && coordenadas?.length > 1) e.trazado = new Trazado(coordenadas);
    return e?.trazado || null;
  }

  /** Marca un tren como seleccionado. */
  seleccionar(id) {
    this.seleccionado = id;
    if (!id) for (const e of this.estados.values()) e.trazado = null;
  }

  /** Posición animada actual de un tren. */
  posicion(id) {
    const e = this.estados.get(id);
    return e ? L.latLng(e.lat, e.lon) : null;
  }

  /** Calcula hacia dónde debe moverse el tren hasta la siguiente lectura. */
  objetivo(e) {
    const tren = e.tren;
    const velocidad = (tren.velocidad_kmh || 0) / 3.6;
    const enMarcha = tren.estado === "en_marcha" && velocidad >= 1.5;
    const segundos = Math.max(0, Math.min(MAX_EXTRAPOLACION_S, (Date.now() - e.baseT) / 1000));
    const metros = enMarcha ? velocidad * segundos : 0;
    if (e.trazado) {
      const sobreVia = e.trazado.avanzar(e.baseLat, e.baseLon, metros, tren.rumbo);
      if (sobreVia) return sobreVia;
    }
    if (e.via) {
      const s = Math.max(0, Math.min(e.via.trazado.largo, e.via.s + e.via.sentido * metros));
      const punto = e.via.trazado.punto(s);
      const rumbo = (e.via.trazado.rumboEn(punto.i) + (e.via.sentido > 0 ? 0 : 180)) % 360;
      return { lat: punto.lat, lon: punto.lon, rumbo, trazado: e.via.trazado, s, sentido: e.via.sentido };
    }
    if (!enMarcha || tren.rumbo === null || tren.rumbo === undefined) return { lat: e.baseLat, lon: e.baseLon, rumbo: tren.rumbo };
    const [lat, lon] = mover(e.baseLat, e.baseLon, tren.rumbo, metros);
    return { lat, lon, rumbo: tren.rumbo };
  }

  /** Mueve y dibuja todos los trenes en cada fotograma. */
  fotograma(ahora) {
    const paso = Math.min(0.25, (ahora - this.ultimo) / 1000);
    this.ultimo = ahora;
    const k = 1 - Math.exp(-paso / SUAVIZADO_S);
    const ahoraMs = Date.now();
    const indice = this.indice();
    if (indice !== this.indiceUsado) {
      this.indiceUsado = indice;
      for (const e of this.estados.values()) e.via = this.encarrilar(e, indice);
    }
    for (const e of this.estados.values()) {
      const objetivo = this.objetivo(e);
      if (objetivo.trazado && e.pista === objetivo.trazado && e.sentidoPista === objetivo.sentido) {
        this.avanzarPorPista(e, objetivo, paso, k);
      } else {
        if (e.previo) {
          const avance = distancia(e.previo.lat, e.previo.lon, objetivo.lat, objetivo.lon);
          const esperado = ((e.tren.velocidad_kmh || 0) / 3.6) * paso * 1.5 + 1;
          if (avance <= esperado) {
            e.lat += objetivo.lat - e.previo.lat;
            e.lon += objetivo.lon - e.previo.lon;
          }
        }
        e.lat += (objetivo.lat - e.lat) * k;
        e.lon += (objetivo.lon - e.lon) * k;
        e.pista = null;
        if (objetivo.trazado && distancia(e.lat, e.lon, objetivo.lat, objetivo.lon) < ENGANCHE_PISTA_M) {
          Object.assign(e, { pista: objetivo.trazado, sentidoPista: objetivo.sentido, s: objetivo.s, lat: objetivo.lat, lon: objetivo.lon });
        }
      }
      e.previo = { lat: objetivo.lat, lon: objetivo.lon };
      if (objetivo.rumbo !== null && objetivo.rumbo !== undefined) {
        e.rumbo = e.rumbo === null || e.rumbo === undefined ? objetivo.rumbo : (e.rumbo + diferenciaAngulo(e.rumbo, objetivo.rumbo) * Math.min(1, k * 2) + 360) % 360;
      }
      if (ahoraMs - e.muestra >= MUESTREO_ESTELA_MS) {
        e.muestra = ahoraMs;
        const ultimo = e.rastro[e.rastro.length - 1];
        if (!ultimo || distancia(ultimo.lat, ultimo.lon, e.lat, e.lon) > 3) e.rastro.push({ lat: e.lat, lon: e.lon, t: ahoraMs });
        while (e.rastro.length && e.rastro[0].t < ahoraMs - ESTELA_S * 1000) e.rastro.shift();
      }
    }
    if (this.alFotograma) this.alFotograma();
    if (!this.zoomando) this.dibujar(ahora);
    this.bucle = requestAnimationFrame((t) => this.fotograma(t));
  }

  /** Avanza el tren por su trazado hacia su posición objetivo. */
  avanzarPorPista(e, objetivo, paso, k) {
    const pista = objetivo.trazado;
    const sentido = objetivo.sentido;
    const velocidad = (e.tren.velocidad_kmh || 0) / 3.6;
    const enMarcha = e.tren.estado === "en_marcha" && velocidad >= 1.5;
    const delante = (objetivo.s - e.s) * sentido;
    if (Math.abs(delante) > SALTO_PISTA_M) e.s = objetivo.s;
    else if (delante > 0) e.s += sentido * Math.min(delante, (enMarcha ? velocidad * paso : 0) + delante * k);
    else if (!enMarcha && delante < -15) e.s += sentido * delante * k * 0.25;
    e.s = Math.max(0, Math.min(pista.largo, e.s));
    const punto = pista.punto(e.s);
    e.lat = punto.lat;
    e.lon = punto.lon;
    objetivo.rumbo = (pista.rumboEn(punto.i) + (sentido > 0 ? 0 : 180)) % 360;
  }

  /** Tren más cercano a un punto de la pantalla. */
  buscar(punto, radio = RADIO_TOQUE) {
    if (!punto) return null;
    let mejor = null, distanciaMejor = Infinity;
    for (const p of this.puntos) {
      const d = Math.hypot(p.x - punto.x, p.y - punto.y);
      if (d <= Math.max(radio, p.r) && d < distanciaMejor) { mejor = p.id; distanciaMejor = d; }
    }
    return mejor;
  }

  /** Resalta el tren bajo el ratón. */
  pasar(punto) {
    const id = this.buscar(punto);
    if (id !== this.encima) {
      this.encima = id;
      this.mapa.getContainer().classList.toggle("sobre-tren", Boolean(id));
    }
    const e = id ? this.estados.get(id) : null;
    this.opciones.alPasar(e ? e.tren : null, punto);
  }

  /** Tamaño del dibujo del tren según el zoom y su composición. */
  medidas(e, zoom) {
    const metrosPixel = (40075016.686 * Math.cos(rad(e.lat))) / (256 * 2 ** zoom);
    const unidades = Math.max(1, Math.min(2, e.tren.material?.length || 1));
    const largoM = (LARGO_M[e.tren.categoria] || 120) * unidades;
    const minimo = Math.min(46, 8 * 1.25 ** (zoom - 5)) * (this.opciones.escala || 1);
    const largo = Math.max(minimo, Math.min(320, largoM / metrosPixel));
    const ancho = Math.max(3.6, Math.min(13, largo * 0.27));
    return { largo, ancho, metrosPixel, coches: Math.max(1, Math.round(largoM / LARGO_COCHE_M)) };
  }

  dibujar(ahora = performance.now()) {
    const ctx = this.ctx;
    const tamano = this.mapa.getSize();
    ctx.clearRect(0, 0, tamano.x, tamano.y);
    const tono = TONOS[this.opciones.tono()] || TONOS.oscuro;
    const zoom = this.mapa.getZoom();
    const foco = this.seleccionado && this.opciones.atenuar() ? this.seleccionado : null;
    const conNombre = this.opciones.nombres() && zoom >= 10;
    this.puntos = [];
    const dibujados = [];
    for (const id of this.visibles) {
      const e = this.estados.get(id);
      if (!e) continue;
      const p = this.mapa.latLngToContainerPoint([e.lat, e.lon]);
      if (p.x < -160 || p.y < -160 || p.x > tamano.x + 160 || p.y > tamano.y + 160) continue;
      dibujados.push([e, p]);
    }
    dibujados.sort((a, b) => (a[0].tren.id === this.seleccionado) - (b[0].tren.id === this.seleccionado) || (a[0].tren.id === this.encima) - (b[0].tren.id === this.encima));
    for (const [e, p] of dibujados) {
      const id = e.tren.id;
      const destacado = id === this.seleccionado || id === this.encima;
      const m = this.medidas(e, zoom);
      if (destacado) { m.largo *= 1.12; m.ancho *= 1.12; }
      this.puntos.push({ id, x: p.x, y: p.y, r: Math.max(RADIO_TOQUE, m.largo / 2) });
      ctx.globalAlpha = foco && id !== foco ? 0.25 : 1;
      this.estela(ctx, e, p, m, zoom, ahora, destacado, tono);
      if (destacado) this.halo(ctx, p, m, ahora, id === this.seleccionado, tono);
      this.figura(ctx, e, p, m, ahora, tono);
    }
    ctx.globalAlpha = 1;
    const etiquetas = dibujados.filter(([e]) => e.tren.id === this.seleccionado || e.tren.id === this.encima || (conNombre && dibujados.length < 250 && (!foco || e.tren.id === foco)));
    for (const [e, p] of etiquetas) this.etiqueta(ctx, e.tren, p, this.medidas(e, zoom), tono, e.tren.id === this.seleccionado);
  }

  /** Dibuja la estela del tren. */
  estela(ctx, e, p, m, zoom, ahora, destacado, tono) {
    const tren = e.tren;
    const enMarcha = tren.estado === "en_marcha" && (tren.velocidad_kmh || 0) >= 3 && e.rumbo !== null && e.rumbo !== undefined;
    let puntos = [];
    if (zoom >= 8 || destacado) puntos = e.rastro.map((r) => this.mapa.latLngToContainerPoint([r.lat, r.lon]));
    puntos.push(p);
    let largo = 0;
    for (let i = 1; i < puntos.length; i++) largo += Math.hypot(puntos[i].x - puntos[i - 1].x, puntos[i].y - puntos[i - 1].y);
    if (largo < m.largo * 0.9 + 6) {
      if (!enMarcha) return;
      const cola = m.largo / 2 + Math.max(12, m.largo);
      const r = rad(e.rumbo);
      puntos = [{ x: p.x - Math.sin(r) * cola, y: p.y + Math.cos(r) * cola }, p];
    }
    const inicio = puntos[0];
    const degradado = ctx.createLinearGradient(inicio.x, inicio.y, p.x, p.y);
    degradado.addColorStop(0, `rgba(${tono.rastro},0)`);
    degradado.addColorStop(1, `rgba(${tono.rastro},${enMarcha ? 0.42 : 0.18})`);
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(inicio.x, inicio.y);
    for (let i = 1; i < puntos.length; i++) ctx.lineTo(puntos[i].x, puntos[i].y);
    ctx.strokeStyle = degradado;
    ctx.lineWidth = Math.max(2, m.ancho * 0.6);
    ctx.stroke();
    if (enMarcha) {
      const velocidadPx = Math.max(14, Math.min(90, (tren.velocidad_kmh / 3.6) / m.metrosPixel));
      const brillo = ctx.createLinearGradient(inicio.x, inicio.y, p.x, p.y);
      brillo.addColorStop(0, `rgba(${tono.rastro},0)`);
      brillo.addColorStop(1, `rgba(${tono.rastro},.95)`);
      ctx.setLineDash([2, 10]);
      ctx.lineDashOffset = -((ahora / 1000) * velocidadPx) % 12;
      ctx.strokeStyle = brillo;
      ctx.lineWidth = Math.max(1.3, m.ancho * 0.26);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Dibuja el halo del tren seleccionado o destacado. */
  halo(ctx, p, m, ahora, seleccionado, tono) {
    const radio = Math.max(15, m.largo / 2 + 7);
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, radio, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${tono.halo},.1)`;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = `rgba(${tono.halo},.85)`;
    ctx.stroke();
    if (seleccionado) {
      const fase = (ahora % 1800) / 1800;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radio + 14 * fase, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${tono.halo},${0.5 * (1 - fase)})`;
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Dibuja el tren con su forma, color y sentido. */
  figura(ctx, e, p, m, ahora, tono) {
    const tren = e.tren;
    const { largo: L, ancho: W } = m;
    ctx.save();
    ctx.translate(p.x, p.y);
    if (tren.estado === "parado_via") {
      const fase = (ahora % 1600) / 1600;
      const base = Math.max(8, L / 2 + 3);
      ctx.beginPath();
      ctx.arc(0, 0, base + 10 * fase, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,90,79,${0.75 * (1 - fase)})`;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, base, 0, Math.PI * 2);
      ctx.strokeStyle = "#ff5a4f";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (e.pista && L >= CURVA_MIN_PX && tren.estado !== "sin_senal") {
      ctx.restore();
      if (this.figuraCurva(ctx, e, m, tono)) {
        this.insignia(ctx, tren, p, L, tono);
        return;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
    }
    ctx.rotate(rad(e.rumbo ?? 90));
    const morro = Math.min(W * 1.4, L * 0.3);
    const radio = W * 0.32;
    ctx.beginPath();
    ctx.moveTo(0, -L / 2);
    ctx.quadraticCurveTo(W / 2, -L / 2, W / 2, -L / 2 + morro);
    ctx.lineTo(W / 2, L / 2 - radio);
    ctx.quadraticCurveTo(W / 2, L / 2, W / 2 - radio, L / 2);
    ctx.lineTo(-W / 2 + radio, L / 2);
    ctx.quadraticCurveTo(-W / 2, L / 2, -W / 2, L / 2 - radio);
    ctx.lineTo(-W / 2, -L / 2 + morro);
    ctx.quadraticCurveTo(-W / 2, -L / 2, 0, -L / 2);
    ctx.closePath();
    const sinSenal = tren.estado === "sin_senal";
    ctx.lineWidth = 1.6;
    if (sinSenal) {
      ctx.fillStyle = tono.borde;
      ctx.globalAlpha *= 0.85;
      ctx.fill();
      ctx.setLineDash([3, 2]);
      ctx.strokeStyle = tono.cuerpo;
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.fillStyle = tono.cuerpo;
      ctx.strokeStyle = tono.borde;
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -L / 2 + morro * 0.95);
      ctx.lineTo(0, L / 2 - Math.max(radio, 1.5));
      ctx.strokeStyle = colorTren(tren);
      ctx.lineWidth = Math.max(1.6, W * 0.36);
      ctx.lineCap = "butt";
      ctx.stroke();
      if (L >= 22) {
        const y1 = -L / 2 + morro * 0.3, y2 = -L / 2 + morro * 0.8;
        ctx.beginPath();
        ctx.moveTo(-W * 0.2, y1);
        ctx.lineTo(W * 0.2, y1);
        ctx.lineTo(W * 0.34, y2);
        ctx.lineTo(-W * 0.34, y2);
        ctx.closePath();
        ctx.fillStyle = tono.cristal;
        ctx.fill();
      }
      const tramo = (L - morro) / m.coches;
      if (m.coches > 1 && tramo >= 9) {
        ctx.strokeStyle = tono.borde;
        ctx.globalAlpha *= 0.55;
        ctx.lineWidth = 1;
        for (let i = 1; i < m.coches; i++) {
          const y = -L / 2 + morro + tramo * i;
          ctx.beginPath();
          ctx.moveTo(-W / 2 + 0.5, y);
          ctx.lineTo(W / 2 - 0.5, y);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
    this.insignia(ctx, tren, p, L, tono);
  }

  /** Dibuja el aviso de incidencia o de retraso sobre el tren. */
  insignia(ctx, tren, p, L, tono) {
    if (tren.incidencias?.length && L >= 10) {
      const x = p.x - 9, y = p.y - 9;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x + 6, y + 5);
      ctx.lineTo(x - 6, y + 5);
      ctx.closePath();
      ctx.fillStyle = "#ff5a4f";
      ctx.strokeStyle = tono.borde;
      ctx.lineWidth = 1.4;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 7px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("!", x, y + 1.5);
      ctx.restore();
    }
    const retraso = tren.retraso_min || 0;
    if (retraso >= 15 && L >= 12) {
      const r = retraso >= 30 ? 5 : 4.2;
      const x = p.x + Math.min(L / 2, 18) + 4, y = p.y - Math.min(L / 2, 18) - 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = tono.cuerpo;
      ctx.strokeStyle = tono.borde;
      ctx.lineWidth = 1.4;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = tono.borde;
      ctx.font = `800 ${retraso >= 30 ? 8 : 7}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("!", x, y + 0.5);
      ctx.restore();
    }
  }

  /** Dibuja el tren siguiendo la curva de la vía. */
  figuraCurva(ctx, e, m, tono) {
    const largoM = m.largo * m.metrosPixel;
    const sentido = e.sentidoPista;
    const pista = e.pista;
    const cola = e.s - (sentido * largoM) / 2;
    const cabeza = e.s + (sentido * largoM) / 2;
    if (Math.min(cola, cabeza) < 0 || Math.max(cola, cabeza) > pista.largo) return false;
    const aPantalla = ([lat, lon]) => this.mapa.latLngToContainerPoint([lat, lon]);
    const puntos = pista.tramo(cola, cabeza).map(aPantalla);
    if (puntos.length < 2) return false;
    const W = m.ancho;
    const trazar = () => {
      ctx.beginPath();
      ctx.moveTo(puntos[0].x, puntos[0].y);
      for (let i = 1; i < puntos.length; i++) ctx.lineTo(puntos[i].x, puntos[i].y);
    };
    const travesano = (s, ancho, color, grosor) => {
      const delta = m.metrosPixel * 2;
      const a = aPantalla(Object.values(pista.punto(s - delta)).slice(0, 2));
      const b = aPantalla(Object.values(pista.punto(s + delta)).slice(0, 2));
      const largo = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nx = -(b.y - a.y) / largo, ny = (b.x - a.x) / largo;
      const centro = aPantalla(Object.values(pista.punto(s)).slice(0, 2));
      ctx.beginPath();
      ctx.moveTo(centro.x - (nx * ancho) / 2, centro.y - (ny * ancho) / 2);
      ctx.lineTo(centro.x + (nx * ancho) / 2, centro.y + (ny * ancho) / 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = grosor;
      ctx.stroke();
    };
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    trazar();
    ctx.strokeStyle = tono.borde;
    ctx.lineWidth = W + 3;
    ctx.stroke();
    trazar();
    ctx.strokeStyle = tono.cuerpo;
    ctx.lineWidth = W;
    ctx.stroke();
    ctx.lineCap = "butt";
    trazar();
    ctx.strokeStyle = colorTren(e.tren);
    ctx.lineWidth = Math.max(1.6, W * 0.36);
    ctx.stroke();
    const tramo = largoM / m.coches;
    if (m.coches > 1 && tramo / m.metrosPixel >= 9) {
      ctx.globalAlpha *= 0.6;
      for (let i = 1; i < m.coches; i++) travesano(cola + sentido * tramo * i, W - 1, tono.borde, 1);
      ctx.globalAlpha /= 0.6;
    }
    travesano(cabeza - sentido * W * 0.75 * m.metrosPixel, W * 0.62, tono.cristal, Math.max(1.5, W * 0.4));
    ctx.restore();
    return true;
  }

  /** Dibuja el número o la línea del tren junto a él. */
  etiqueta(ctx, tren, p, m, tono, fuerte) {
    const base = tren.linea ? `${tren.linea} ${tren.numero}` : `${tren.categoria === "cercanias" ? "" : CORTOS[tren.categoria] + " "}${tren.numero}`;
    const texto = (tren.retraso_min || 0) >= 5 ? `${base}  +${tren.retraso_min}'` : base;
    ctx.save();
    ctx.font = `${fuerte ? 700 : 600} ${fuerte ? 12 : 11}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.textBaseline = "middle";
    const x = p.x + Math.max(10, Math.min(m.largo / 2, 40)) + 7, y = p.y;
    ctx.lineWidth = 3.5;
    ctx.lineJoin = "round";
    ctx.strokeStyle = tono.contorno;
    ctx.fillStyle = tono.texto;
    ctx.strokeText(texto, x, y);
    ctx.fillText(texto, x, y);
    ctx.restore();
  }
}
