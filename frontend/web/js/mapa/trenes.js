import { CORTOS, colorTren } from "../util.js";

const METROS_GRADO = 111320;
const MAX_EXTRAPOLACION_S = 45;
const SUAVIZADO_S = 0.7;
const SALTO_MAXIMO_M = 5000;
const DISTANCIA_TRAZADO_M = 400;
const RADIO_TOQUE = 13;
const BORDES = { oscuro: "#0a0d12", claro: "#ffffff", satelite: "#05070a" };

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
    for (const tren of trenes) {
      if (tren.lat === null || tren.lon === null) continue;
      presentes.add(tren.id);
      if (filtro(tren)) this.visibles.add(tren.id);
      const momento = Date.parse(tren.actualizado) || Date.now();
      let e = this.estados.get(tren.id);
      if (!e) {
        e = { tren, lat: tren.lat, lon: tren.lon, rumbo: tren.rumbo, baseLat: tren.lat, baseLon: tren.lon, baseT: momento, trazado: null };
        this.estados.set(tren.id, e);
        const objetivo = this.objetivo(e);
        Object.assign(e, { lat: objetivo.lat, lon: objetivo.lon, rumbo: objetivo.rumbo });
      }
      e.tren = tren;
      if (tren.lat !== e.baseLat || tren.lon !== e.baseLon || momento !== e.baseT) {
        Object.assign(e, { baseLat: tren.lat, baseLon: tren.lon, baseT: momento });
      }
      if (distancia(e.lat, e.lon, tren.lat, tren.lon) > SALTO_MAXIMO_M) Object.assign(e, { lat: tren.lat, lon: tren.lon });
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
    let rumbo = tren.rumbo;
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
    }
    if (this.alFotograma) this.alFotograma();
    if (!this.zoomando) this.dibujar(ahora);
    this.bucle = requestAnimationFrame((t) => this.fotograma(t));
  }

  buscar(punto, radio = RADIO_TOQUE) {
    if (!punto) return null;
    let mejor = null, distanciaMejor = radio;
    for (const p of this.puntos) {
      const d = Math.hypot(p.x - punto.x, p.y - punto.y);
      if (d <= distanciaMejor) { mejor = p.id; distanciaMejor = d; }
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

  escala() {
    const zoom = this.mapa.getZoom();
    return zoom <= 5 ? 0.9 : zoom <= 7 ? 1 : zoom <= 9 ? 1.1 : zoom <= 11 ? 1.2 : 1.35;
  }

  dibujar(ahora = performance.now()) {
    const ctx = this.ctx;
    const tamano = this.mapa.getSize();
    ctx.clearRect(0, 0, tamano.x, tamano.y);
    const tono = this.opciones.tono();
    const borde = BORDES[tono] || BORDES.oscuro;
    const k = this.escala();
    const foco = this.seleccionado && this.opciones.atenuar() ? this.seleccionado : null;
    const conNombre = this.opciones.nombres() && this.mapa.getZoom() >= 10;
    this.puntos = [];
    const dibujados = [];
    for (const id of this.visibles) {
      const e = this.estados.get(id);
      if (!e) continue;
      const p = this.mapa.latLngToContainerPoint([e.lat, e.lon]);
      if (p.x < -30 || p.y < -30 || p.x > tamano.x + 30 || p.y > tamano.y + 30) continue;
      dibujados.push([e, p]);
    }
    dibujados.sort((a, b) => (a[0].tren.id === this.seleccionado) - (b[0].tren.id === this.seleccionado) || (a[0].tren.id === this.encima) - (b[0].tren.id === this.encima));
    for (const [e, p] of dibujados) {
      const id = e.tren.id;
      this.puntos.push({ id, x: p.x, y: p.y });
      ctx.globalAlpha = foco && id !== foco ? 0.25 : e.tren.estado === "sin_senal" ? 0.5 : 1;
      if (id === this.seleccionado || id === this.encima) this.halo(ctx, p, k, ahora, id === this.seleccionado);
      this.figura(ctx, e, p, id === this.seleccionado || id === this.encima ? k * 1.25 : k, borde, ahora);
    }
    ctx.globalAlpha = 1;
    const etiquetas = dibujados.filter(([e]) => e.tren.id === this.seleccionado || e.tren.id === this.encima || (conNombre && dibujados.length < 250 && (!foco || e.tren.id === foco)));
    for (const [e, p] of etiquetas) this.etiqueta(ctx, e.tren, p, k, tono, e.tren.id === this.seleccionado);
  }

  halo(ctx, p, k, ahora, seleccionado) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 15 * k, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,.13)";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(255,255,255,.85)";
    ctx.stroke();
    if (seleccionado) {
      const fase = (ahora % 1800) / 1800;
      ctx.beginPath();
      ctx.arc(p.x, p.y, (15 + 14 * fase) * k, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - fase)})`;
      ctx.stroke();
    }
    ctx.restore();
  }

  figura(ctx, e, p, k, borde, ahora) {
    const tren = e.tren;
    const color = colorTren(tren);
    ctx.save();
    ctx.translate(p.x, p.y);
    if (tren.estado === "parado_via") {
      const fase = (ahora % 1600) / 1600;
      ctx.beginPath();
      ctx.arc(0, 0, (7 + 9 * fase) * k, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,90,79,${0.7 * (1 - fase)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = borde;
    ctx.fillStyle = color;
    const enMarcha = tren.estado === "en_marcha" && e.rumbo !== null && e.rumbo !== undefined;
    if (enMarcha) {
      ctx.save();
      ctx.rotate(rad(e.rumbo));
      ctx.scale(k, k);
      ctx.beginPath();
      ctx.moveTo(0, -9.5);
      ctx.lineTo(6.8, 7);
      ctx.lineTo(0, 3.2);
      ctx.lineTo(-6.8, 7);
      ctx.closePath();
      ctx.lineWidth = 1.6 / k;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (tren.estado === "sin_senal") {
      ctx.beginPath();
      ctx.arc(0, 0, 4.6 * k, 0, Math.PI * 2);
      ctx.fillStyle = borde;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = color;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, 5 * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (tren.estado === "parado_via") {
        ctx.beginPath();
        ctx.arc(0, 0, 8.2 * k, 0, Math.PI * 2);
        ctx.strokeStyle = "#ff5a4f";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    const retraso = tren.retraso_min || 0;
    if (retraso >= 15) {
      ctx.beginPath();
      ctx.arc(6.5 * k, -6.5 * k, (retraso >= 30 ? 3.4 : 2.7) * k, 0, Math.PI * 2);
      ctx.fillStyle = retraso >= 30 ? "#ff7847" : "#f5b83d";
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = borde;
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  etiqueta(ctx, tren, p, k, tono, fuerte) {
    const texto = tren.linea ? `${tren.linea} ${tren.numero}` : `${tren.categoria === "cercanias" ? "" : CORTOS[tren.categoria] + " "}${tren.numero}`;
    ctx.save();
    ctx.font = `${fuerte ? 700 : 600} ${fuerte ? 12 : 11}px Inter, "Segoe UI", system-ui, sans-serif`;
    ctx.textBaseline = "middle";
    const x = p.x + 11 * k + 4, y = p.y;
    ctx.lineWidth = 3.5;
    ctx.lineJoin = "round";
    ctx.strokeStyle = tono === "claro" ? "rgba(255,255,255,.95)" : "rgba(8,10,14,.92)";
    ctx.fillStyle = tono === "claro" ? "#111820" : "#f2f5f8";
    ctx.strokeText(texto, x, y);
    ctx.fillText(texto, x, y);
    ctx.restore();
  }
}
