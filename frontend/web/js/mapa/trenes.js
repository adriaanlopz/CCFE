import { CORTOS, colorTren } from "../util.js";

const METROS_GRADO = 111320;
const MAX_EXTRAPOLACION_S = 45;
const SUAVIZADO_S = 0.7;
const SALTO_MAXIMO_M = 5000;
const DISTANCIA_TRAZADO_M = 400;
const RADIO_TOQUE = 13;
const BORDES = { oscuro: "#0a0d12", claro: "#ffffff", satelite: "#05070a" };
const LARGO_M = { av: 200, ld: 185, md: 100, cercanias: 100 };
const LARGO_COCHE_M = 25;
const ESTELA_S = 90;
const MUESTREO_ESTELA_MS = 2000;
const SEPARACION_ESTELA_S = 15;

function rad(grados) {
  return (grados * Math.PI) / 180;
}

function mover(lat, lon, rumbo, metros) {
  return [
    lat + (metros * Math.cos(rad(rumbo))) / METROS_GRADO,
    lon + (metros * Math.sin(rad(rumbo))) / (METROS_GRADO * Math.cos(rad(lat))),
  ];
}

function distancia(lat1, lon1, lat2, lon2) {
  const x = (lon2 - lon1) * METROS_GRADO * Math.cos(rad((lat1 + lat2) / 2));
  const y = (lat2 - lat1) * METROS_GRADO;
  return Math.hypot(x, y);
}

function hexAlfa(color, alfa) {
  if (color.startsWith("#") && (color.length === 7 || color.length === 4)) {
    const corto = color.length === 4;
    const canal = (i) => parseInt(corto ? color[i] + color[i] : color.slice(2 * i - 1, 2 * i + 1), 16);
    return `rgba(${canal(1)},${canal(2)},${canal(3)},${alfa})`;
  }
  return color;
}

function diferenciaAngulo(a, b) {
  return ((b - a + 540) % 360) - 180;
}

export class Trazado {

  constructor(coordenadas) {
    this.puntos = coordenadas.map(([lat, lon]) => [lat, lon]);
    this.acumulado = [0];
    for (let i = 1; i < this.puntos.length; i++) {
      const [a, b] = [this.puntos[i - 1], this.puntos[i]];
      this.acumulado.push(this.acumulado[i - 1] + distancia(a[0], a[1], b[0], b[1]));
    }
    this.largo = this.acumulado[this.acumulado.length - 1] || 0;
  }

  proyectar(lat, lon) {
    let mejor = { d: Infinity, s: 0, i: 0 };
    const escala = METROS_GRADO * Math.cos(rad(lat));
    for (let i = 1; i < this.puntos.length; i++) {
      const [a, b] = [this.puntos[i - 1], this.puntos[i]];
      const ax = (a[1] - lon) * escala, ay = (a[0] - lat) * METROS_GRADO;
      const bx = (b[1] - lon) * escala, by = (b[0] - lat) * METROS_GRADO;
      const dx = bx - ax, dy = by - ay;
      const largo2 = dx * dx + dy * dy;
      const t = largo2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / largo2)) : 0;
      const d = Math.hypot(ax + dx * t, ay + dy * t);
      if (d < mejor.d) mejor = { d, s: this.acumulado[i - 1] + (this.acumulado[i] - this.acumulado[i - 1]) * t, i };
    }
    return mejor;
  }

  rumboEn(i) {
    const [a, b] = [this.puntos[Math.max(0, i - 1)], this.puntos[Math.min(this.puntos.length - 1, i)]];
    const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
    const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  punto(s) {
    const objetivo = Math.max(0, Math.min(this.largo, s));
    let i = 1;
    while (i < this.acumulado.length - 1 && this.acumulado[i] < objetivo) i++;
    const tramo = this.acumulado[i] - this.acumulado[i - 1];
    const t = tramo ? (objetivo - this.acumulado[i - 1]) / tramo : 0;
    const [a, b] = [this.puntos[i - 1], this.puntos[i]];
    return { lat: a[0] + (b[0] - a[0]) * t, lon: a[1] + (b[1] - a[1]) * t, i };
  }

  avanzar(lat, lon, metros, rumbo) {
    if (this.puntos.length < 2) return null;
    const proyeccion = this.proyectar(lat, lon);
    if (proyeccion.d > DISTANCIA_TRAZADO_M) return null;
    const rumboTramo = this.rumboEn(proyeccion.i);
    const sentido = rumbo === null || rumbo === undefined || Math.abs(diferenciaAngulo(rumbo, rumboTramo)) <= 90 ? 1 : -1;
    const destino = this.punto(proyeccion.s + sentido * metros);
    const rumboFinal = (this.rumboEn(destino.i) + (sentido > 0 ? 0 : 180)) % 360;
    return { lat: destino.lat, lon: destino.lon, rumbo: rumboFinal };
  }

  partir(lat, lon) {
    const { s } = this.proyectar(lat, lon);
    const corte = this.punto(s);
    const antes = this.puntos.slice(0, corte.i).concat([[corte.lat, corte.lon]]);
    const despues = [[corte.lat, corte.lon]].concat(this.puntos.slice(corte.i));
    return { antes, despues };
  }
}

export class CapaTrenes {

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

  destruir() {
    cancelAnimationFrame(this.bucle);
    Object.entries(this.eventos).forEach(([nombre, funcion]) => this.mapa.off(nombre, funcion));
    this.canvas.remove();
  }

  ajustar() {
    const tamano = this.mapa.getSize();
    const ratio = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(tamano.x * ratio);
    this.canvas.height = Math.round(tamano.y * ratio);
    this.canvas.style.width = `${tamano.x}px`;
    this.canvas.style.height = `${tamano.y}px`;
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  datos(trenes, filtro) {
    const presentes = new Set();
    this.visibles = new Set();
    const ahoraMs = Date.now();
    for (const tren of trenes) {
      if (tren.lat === null || tren.lon === null) continue;
      presentes.add(tren.id);
      if (filtro(tren)) this.visibles.add(tren.id);
      const momento = Date.parse(tren.actualizado) || ahoraMs;
      let e = this.estados.get(tren.id);
      if (!e) {
        e = { tren, lat: tren.lat, lon: tren.lon, rumbo: tren.rumbo, baseLat: tren.lat, baseLon: tren.lon, baseT: momento, trazado: null, rastro: [], muestra: 0 };
        const estela = tren.estela || [];
        e.rastro = estela.slice(0, -1).map(([lat, lon], i) => ({ lat, lon, t: ahoraMs - (estela.length - 1 - i) * SEPARACION_ESTELA_S * 1000 }));
        this.estados.set(tren.id, e);
        const objetivo = this.objetivo(e);
        Object.assign(e, { lat: objetivo.lat, lon: objetivo.lon, rumbo: objetivo.rumbo });
      }
      e.tren = tren;
      if (tren.lat !== e.baseLat || tren.lon !== e.baseLon || momento !== e.baseT) {
        Object.assign(e, { baseLat: tren.lat, baseLon: tren.lon, baseT: momento });
      }
      if (distancia(e.lat, e.lon, tren.lat, tren.lon) > SALTO_MAXIMO_M) Object.assign(e, { lat: tren.lat, lon: tren.lon, rastro: [] });
    }
    for (const id of [...this.estados.keys()]) if (!presentes.has(id)) this.estados.delete(id);
  }

  ponerTrazado(id, coordenadas) {
    for (const e of this.estados.values()) e.trazado = null;
    const e = this.estados.get(id);
    if (e && coordenadas?.length > 1) e.trazado = new Trazado(coordenadas);
    return e?.trazado || null;
  }

  seleccionar(id) {
    this.seleccionado = id;
    if (!id) for (const e of this.estados.values()) e.trazado = null;
  }

  posicion(id) {
    const e = this.estados.get(id);
    return e ? L.latLng(e.lat, e.lon) : null;
  }

  objetivo(e) {
    const tren = e.tren;
    const velocidad = (tren.velocidad_kmh || 0) / 3.6;
    const rumbo = tren.rumbo;
    if (tren.estado !== "en_marcha" || velocidad < 1.5 || rumbo === null || rumbo === undefined) {
      return { lat: e.baseLat, lon: e.baseLon, rumbo };
    }
    const segundos = Math.max(0, Math.min(MAX_EXTRAPOLACION_S, (Date.now() - e.baseT) / 1000));
    const metros = velocidad * segundos;
    if (e.trazado) {
      const sobreVia = e.trazado.avanzar(e.baseLat, e.baseLon, metros, rumbo);
      if (sobreVia) return sobreVia;
    }
    const [lat, lon] = mover(e.baseLat, e.baseLon, rumbo, metros);
    return { lat, lon, rumbo };
  }

  fotograma(ahora) {
    const paso = Math.min(0.25, (ahora - this.ultimo) / 1000);
    this.ultimo = ahora;
    const k = 1 - Math.exp(-paso / SUAVIZADO_S);
    const ahoraMs = Date.now();
    for (const e of this.estados.values()) {
      const objetivo = this.objetivo(e);
      if (e.previo) {
        const avance = distancia(e.previo.lat, e.previo.lon, objetivo.lat, objetivo.lon);
        const esperado = ((e.tren.velocidad_kmh || 0) / 3.6) * paso * 1.5 + 1;
        if (avance <= esperado) {
          e.lat += objetivo.lat - e.previo.lat;
          e.lon += objetivo.lon - e.previo.lon;
        }
      }
      e.previo = { lat: objetivo.lat, lon: objetivo.lon };
      e.lat += (objetivo.lat - e.lat) * k;
      e.lon += (objetivo.lon - e.lon) * k;
      if (objetivo.rumbo !== null && objetivo.rumbo !== undefined) {
        e.rumbo = e.rumbo === null || e.rumbo === undefined ? objetivo.rumbo : (e.rumbo + diferenciaAngulo(e.rumbo, objetivo.rumbo) * k + 360) % 360;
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

  buscar(punto, radio = RADIO_TOQUE) {
    if (!punto) return null;
    let mejor = null, distanciaMejor = Infinity;
    for (const p of this.puntos) {
      const d = Math.hypot(p.x - punto.x, p.y - punto.y);
      if (d <= Math.max(radio, p.r) && d < distanciaMejor) { mejor = p.id; distanciaMejor = d; }
    }
    return mejor;
  }

  pasar(punto) {
    const id = this.buscar(punto);
    if (id !== this.encima) {
      this.encima = id;
      this.mapa.getContainer().classList.toggle("sobre-tren", Boolean(id));
    }
    const e = id ? this.estados.get(id) : null;
    this.opciones.alPasar(e ? e.tren : null, punto);
  }

  medidas(e, zoom) {
    const metrosPixel = (40075016.686 * Math.cos(rad(e.lat))) / (256 * 2 ** zoom);
    const unidades = Math.max(1, Math.min(2, e.tren.material?.length || 1));
    const largoM = (LARGO_M[e.tren.categoria] || 120) * unidades;
    const largo = Math.max(zoom < 9 ? 16 : 22, Math.min(280, largoM / metrosPixel));
    const ancho = Math.max(6, Math.min(12, largo * 0.09 + 3.8));
    return { largo, ancho, metrosPixel, coches: Math.max(1, Math.round(largoM / LARGO_COCHE_M)) };
  }

  dibujar(ahora = performance.now()) {
    const ctx = this.ctx;
    const tamano = this.mapa.getSize();
    ctx.clearRect(0, 0, tamano.x, tamano.y);
    const tono = this.opciones.tono();
    const borde = BORDES[tono] || BORDES.oscuro;
    const zoom = this.mapa.getZoom();
    const foco = this.seleccionado && this.opciones.atenuar() ? this.seleccionado : null;
    const conNombre = this.opciones.nombres() && zoom >= 10;
    this.puntos = [];
    const dibujados = [];
    for (const id of this.visibles) {
      const e = this.estados.get(id);
      if (!e) continue;
      const p = this.mapa.latLngToContainerPoint([e.lat, e.lon]);
      if (p.x < -120 || p.y < -120 || p.x > tamano.x + 120 || p.y > tamano.y + 120) continue;
      dibujados.push([e, p]);
    }
    dibujados.sort((a, b) => (a[0].tren.id === this.seleccionado) - (b[0].tren.id === this.seleccionado) || (a[0].tren.id === this.encima) - (b[0].tren.id === this.encima));
    for (const [e, p] of dibujados) {
      const id = e.tren.id;
      const destacado = id === this.seleccionado || id === this.encima;
      const m = this.medidas(e, zoom);
      if (destacado) { m.largo *= 1.12; m.ancho *= 1.12; }
      this.puntos.push({ id, x: p.x, y: p.y, r: Math.max(RADIO_TOQUE, m.largo / 2) });
      ctx.globalAlpha = foco && id !== foco ? 0.22 : e.tren.estado === "sin_senal" ? 0.5 : 1;
      this.estela(ctx, e, p, m, zoom, ahora, destacado);
      if (destacado) this.halo(ctx, p, m, ahora, id === this.seleccionado);
      this.figura(ctx, e, p, m, borde, ahora, zoom);
    }
    ctx.globalAlpha = 1;
    const etiquetas = dibujados.filter(([e]) => e.tren.id === this.seleccionado || e.tren.id === this.encima || (conNombre && dibujados.length < 250 && (!foco || e.tren.id === foco)));
    for (const [e, p] of etiquetas) this.etiqueta(ctx, e.tren, p, this.medidas(e, zoom), tono, e.tren.id === this.seleccionado);
  }

  estela(ctx, e, p, m, zoom, ahora, destacado) {
    const tren = e.tren;
    const enMarcha = tren.estado === "en_marcha" && (tren.velocidad_kmh || 0) >= 3 && e.rumbo !== null && e.rumbo !== undefined;
    let puntos = [];
    if (zoom >= 8 || destacado) puntos = e.rastro.map((r) => this.mapa.latLngToContainerPoint([r.lat, r.lon]));
    puntos.push(p);
    let largo = 0;
    for (let i = 1; i < puntos.length; i++) largo += Math.hypot(puntos[i].x - puntos[i - 1].x, puntos[i].y - puntos[i - 1].y);
    if (largo < m.largo * 0.9 + 6) {
      if (!enMarcha) return;
      const cola = m.largo / 2 + Math.max(14, m.largo * 0.9);
      const r = rad(e.rumbo);
      puntos = [{ x: p.x - Math.sin(r) * cola, y: p.y + Math.cos(r) * cola }, p];
    }
    const inicio = puntos[0];
    const color = colorTren(tren);
    const gradiente = ctx.createLinearGradient(inicio.x, inicio.y, p.x, p.y);
    gradiente.addColorStop(0, hexAlfa(color, 0));
    gradiente.addColorStop(1, hexAlfa(color, enMarcha ? 0.6 : 0.3));
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(inicio.x, inicio.y);
    for (let i = 1; i < puntos.length; i++) ctx.lineTo(puntos[i].x, puntos[i].y);
    ctx.strokeStyle = gradiente;
    ctx.lineWidth = Math.max(2.5, m.ancho * 0.75);
    ctx.stroke();
    if (enMarcha) {
      const velocidadPx = Math.max(14, Math.min(90, (tren.velocidad_kmh / 3.6) / m.metrosPixel));
      const brillo = ctx.createLinearGradient(inicio.x, inicio.y, p.x, p.y);
      brillo.addColorStop(0, "rgba(255,255,255,0)");
      brillo.addColorStop(1, "rgba(255,255,255,.75)");
      ctx.setLineDash([2, 11]);
      ctx.lineDashOffset = -((ahora / 1000) * velocidadPx) % 13;
      ctx.strokeStyle = brillo;
      ctx.lineWidth = Math.max(1.4, m.ancho * 0.28);
      ctx.stroke();
    }
    ctx.restore();
  }

  halo(ctx, p, m, ahora, seleccionado) {
    const radio = Math.max(15, m.largo / 2 + 7);
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, radio, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,.1)";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(255,255,255,.8)";
    ctx.stroke();
    if (seleccionado) {
      const fase = (ahora % 1800) / 1800;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radio + 14 * fase, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - fase)})`;
      ctx.stroke();
    }
    ctx.restore();
  }

  figura(ctx, e, p, m, borde, ahora, zoom) {
    const tren = e.tren;
    const color = colorTren(tren);
    const { largo: L, ancho: W } = m;
    ctx.save();
    ctx.translate(p.x, p.y);
    if (tren.estado === "parado_via") {
      const fase = (ahora % 1600) / 1600;
      const base = Math.max(9, L / 2 + 3);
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
    ctx.rotate(rad(e.rumbo ?? 90));
    const morro = Math.min(W * 1.5, L * 0.3);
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
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = borde;
    if (tren.estado === "sin_senal") {
      ctx.fillStyle = borde;
      ctx.fill();
      ctx.setLineDash([3, 2]);
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.fillStyle = color;
      ctx.fill();
      ctx.stroke();
    }
    if (W >= 6.5 && tren.estado !== "sin_senal") {
      ctx.beginPath();
      ctx.moveTo(0, -L / 2 + morro);
      ctx.lineTo(0, L / 2 - radio - 1);
      ctx.strokeStyle = "rgba(255,255,255,.32)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (L >= 22) {
      ctx.beginPath();
      const y1 = -L / 2 + morro * 0.35, y2 = -L / 2 + morro * 0.85;
      ctx.moveTo(-W * 0.22, y1);
      ctx.lineTo(W * 0.22, y1);
      ctx.lineTo(W * 0.36, y2);
      ctx.lineTo(-W * 0.36, y2);
      ctx.closePath();
      ctx.fillStyle = "rgba(6,10,16,.65)";
      ctx.fill();
    }
    const tramo = (L - morro) / m.coches;
    if (m.coches > 1 && tramo >= 8) {
      ctx.strokeStyle = hexAlfa(borde, 0.6);
      ctx.lineWidth = 1;
      for (let i = 1; i < m.coches; i++) {
        const y = -L / 2 + morro + tramo * i;
        ctx.beginPath();
        ctx.moveTo(-W / 2 + 0.5, y);
        ctx.lineTo(W / 2 - 0.5, y);
        ctx.stroke();
      }
    }
    if (tren.estado === "en_marcha" && zoom >= 11) {
      ctx.fillStyle = "rgba(255,250,220,.95)";
      ctx.beginPath();
      ctx.arc(0, -L / 2 + 1.6, Math.max(1.1, W * 0.13), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,80,70,.9)";
      ctx.beginPath();
      ctx.arc(0, L / 2 - 1.4, Math.max(0.9, W * 0.1), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    const retraso = tren.retraso_min || 0;
    if (retraso >= 15) {
      ctx.beginPath();
      ctx.arc(p.x + W / 2 + 4, p.y - W / 2 - 4, retraso >= 30 ? 3.6 : 2.9, 0, Math.PI * 2);
      ctx.fillStyle = retraso >= 30 ? "#ff7847" : "#f5b83d";
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = borde;
      ctx.fill();
      ctx.stroke();
    }
  }

  etiqueta(ctx, tren, p, m, tono, fuerte) {
    const texto = tren.linea ? `${tren.linea} ${tren.numero}` : `${tren.categoria === "cercanias" ? "" : CORTOS[tren.categoria] + " "}${tren.numero}`;
    ctx.save();
    ctx.font = `${fuerte ? 700 : 600} ${fuerte ? 12 : 11}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.textBaseline = "middle";
    const x = p.x + Math.max(12, Math.min(m.largo / 2, 40)) + 6, y = p.y;
    ctx.lineWidth = 3.5;
    ctx.lineJoin = "round";
    ctx.strokeStyle = tono === "claro" ? "rgba(255,255,255,.95)" : "rgba(8,10,14,.92)";
    ctx.fillStyle = tono === "claro" ? "#111820" : "#f2f5f8";
    ctx.strokeText(texto, x, y);
    ctx.fillText(texto, x, y);
    ctx.restore();
  }
}
