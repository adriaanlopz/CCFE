/* Utilidades de la interfaz: iconos, formato de horas y retrasos, avisos, preferencias y gráficas. */

const ICONOS = {
  tren: '<rect x="5" y="3" width="14" height="13" rx="3"/><path d="M5 10h14"/><path d="M8 20l-2 2"/><path d="M16 20l2 2"/><path d="M9 13h.01"/><path d="M15 13h.01"/><path d="M8 16l-1 3h10l-1-3"/>',
  campana: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  mapa: '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
  lista: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
  estacion: '<path d="M3 21h18"/><path d="M5 21V9l7-5 7 5v12"/><path d="M9 21v-6h6v6"/>',
  aviso: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  datos: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  cerrar: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  capas: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  buscar: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  seguir: '<line x1="2" x2="5" y1="12" y2="12"/><line x1="19" x2="22" y1="12" y2="12"/><line x1="12" x2="12" y1="2" y2="5"/><line x1="12" x2="12" y1="19" y2="22"/><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/>',
  ajustar: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
  mas: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  menos: '<path d="M5 12h14"/>',
  plegar: '<path d="m15 18-6-6 6-6"/>',
  desplegar: '<path d="m9 18 6-6-6-6"/>',
  abajo: '<path d="m6 9 6 6 6-6"/>',
  actualizar: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  servidor: '<rect width="20" height="8" x="2" y="2" rx="2"/><rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6 6h.01"/><path d="M6 18h.01"/>',
  pulso: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  reloj: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  salir: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  velocidad: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  ficha: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h8"/><path d="M8 17h5"/>',
  escudo: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
};

export const ESTADOS = {
  en_marcha: "En marcha",
  parado_estacion: "Parado en estación",
  parado_via: "Parado en vía",
  sin_senal: "Sin señal",
};

export const CATEGORIAS = { av: "Alta Velocidad", ld: "Larga Distancia", md: "Media Distancia", cercanias: "Cercanías" };
export const CORTOS = { av: "AV", ld: "LD", md: "MD", cercanias: "Cercanías" };
export const COLORES = { av: "#b07cff", ld: "#2ec4d6", md: "#4cc38a", cercanias: "#5b9cf0" };

/** Devuelve el SVG de un icono por su nombre. */
export function icono(nombre, clase = "") {
  return `<svg class="icono ${clase}" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[nombre] || ""}</svg>`;
}

/** Escapa un texto para insertarlo en HTML sin riesgo. */
export function esc(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/** Formatea una fecha ISO como hora HH:MM. */
export function hora(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Texto de cuánto tiempo ha pasado desde una fecha. */
export function hace(iso) {
  if (!iso) return "sin datos";
  const segundos = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000));
  if (segundos < 60) return `hace ${segundos} s`;
  const minutos = Math.round(segundos / 60);
  if (minutos < 60) return `hace ${minutos} min`;
  return `hace ${Math.floor(minutos / 60)} h ${minutos % 60} min`;
}

/** Etiqueta de color con el estado de un tren. */
export function chipEstado(estadoTren) {
  return `<span class="estado e-${esc(estadoTren)}">${esc(ESTADOS[estadoTren] || estadoTren)}</span>`;
}

/** Etiqueta de color con el producto o la categoría de un tren. */
export function chipCategoria(tren) {
  return `<span class="categoria" style="--c:${COLORES[tren.categoria] || "#98a3ad"}">${esc(tren.producto || CATEGORIAS[tren.categoria])}</span>`;
}

/** Etiqueta con el color de la línea de Cercanías. */
export function chipLinea(tren) {
  if (!tren.linea) return "";
  return `<span class="linea-chip" style="background:${esc(tren.color || COLORES.cercanias)}">${esc(tren.linea)}</span>`;
}

/** Texto del retraso con su color: puntual, adelantado o con retraso. */
export function textoRetraso(minutos) {
  if (minutos === null || minutos === undefined) return '<span class="tenue">-</span>';
  if (minutos <= 0) return `<span class="puntual">${minutos < 0 ? minutos : "0"} min</span>`;
  return `<span class="retraso ${minutos >= 30 ? "grave" : ""}">+${minutos} min</span>`;
}

/** Color del tren: el de su línea en Cercanías o el de su categoría. */
export function colorTren(tren) {
  return tren.categoria === "cercanias" && tren.color ? tren.color : COLORES[tren.categoria] || "#98a3ad";
}

/** Velocidad del tren en km/h, o 0 si está parado. */
export function velocidadTexto(tren) {
  if (tren.estado !== "en_marcha") return "0 km/h";
  return tren.velocidad_kmh >= 1 ? `${Math.round(tren.velocidad_kmh)} km/h` : "-";
}

/** Muestra un aviso emergente que desaparece solo. */
export function avisar(texto, nivel = "info") {
  const contenedor = document.getElementById("avisos");
  if (!contenedor) return;
  const caja = document.createElement("div");
  caja.className = `aviso-flotante ${nivel}`;
  caja.textContent = texto;
  contenedor.appendChild(caja);
  setTimeout(() => { caja.classList.add("saliendo"); setTimeout(() => caja.remove(), 250); }, nivel === "critica" ? 9000 : 5000);
  while (contenedor.children.length > 4) contenedor.firstChild.remove();
}

/** Sustituye las marcas data-icono por su SVG. */
export function pintarIconos(raiz = document) {
  raiz.querySelectorAll("[data-icono]").forEach((marca) => {
    marca.outerHTML = icono(marca.dataset.icono, marca.className || "");
  });
}

/** Anima un número desde su valor anterior hasta el nuevo. */
export function animarNumero(elemento, valor, formato = (v) => Math.round(v).toLocaleString("es-ES")) {
  if (!elemento) return;
  const anterior = Number(elemento.dataset.valor);
  elemento.dataset.valor = valor;
  if (!Number.isFinite(anterior) || anterior === valor) {
    elemento.textContent = formato(valor);
    return;
  }
  elemento.classList.remove("cambio");
  void elemento.offsetWidth;
  elemento.classList.add("cambio");
  const inicio = performance.now();
  const paso = (ahora) => {
    const t = Math.min(1, (ahora - inicio) / 600);
    const suave = 1 - (1 - t) ** 3;
    elemento.textContent = formato(anterior + (valor - anterior) * suave);
    if (t < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

/** Lee una preferencia guardada en el navegador. */
export function preferencia(clave, porDefecto) {
  try {
    const valor = localStorage.getItem(`ccfe.${clave}`);
    return valor === null ? porDefecto : JSON.parse(valor);
  } catch (e) {
    return porDefecto;
  }
}

/** Guarda una preferencia en el navegador. */
export function guardarPreferencia(clave, valor) {
  try { localStorage.setItem(`ccfe.${clave}`, JSON.stringify(valor)); } catch (e) {}
}

/** Dibuja una gráfica pequeña en SVG para los indicadores. */
export function miniGrafica(valores, ancho = 56, alto = 18) {
  if (valores.length < 2) return "";
  const minimo = Math.min(...valores), maximo = Math.max(...valores);
  const rango = maximo - minimo || 1;
  const x = (i) => 1 + (i / (valores.length - 1)) * (ancho - 4);
  const y = (v) => alto - 2 - ((v - minimo) / rango) * (alto - 5);
  const puntos = valores.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  return `<svg class="mini" viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" aria-hidden="true">
    <path class="area" d="M${x(0).toFixed(1)},${alto} L${puntos.join(" L")} L${x(valores.length - 1).toFixed(1)},${alto} Z"/>
    <polyline points="${puntos.join(" ")}"/><circle cx="${x(valores.length - 1).toFixed(1)}" cy="${y(valores[valores.length - 1]).toFixed(1)}" r="1.9"/></svg>`;
}

/** Dibuja la gráfica de una serie temporal (retraso o velocidad) en SVG. */
export function graficaSerie(serie, unidad) {
  if (!serie || serie.length < 2) return '<p class="tenue grafica-vacia">Aún no hay suficientes lecturas: la gráfica se llena sola cada 15 s.</p>';
  const ancho = 320, alto = 74;
  const valores = serie.map(([, v]) => v);
  const tiempos = serie.map(([t]) => new Date(t).getTime());
  const minimo = Math.min(0, ...valores), maximo = Math.max(...valores, minimo + 1);
  const x = (t) => 4 + ((t - tiempos[0]) / Math.max(1, tiempos[tiempos.length - 1] - tiempos[0])) * (ancho - 8);
  const y = (v) => alto - 6 - ((v - minimo) / (maximo - minimo)) * (alto - 14);
  const puntos = serie.map(([, v], i) => `${x(tiempos[i]).toFixed(1)},${y(v).toFixed(1)}`);
  const ultimo = valores[valores.length - 1];
  return `<div class="grafica">
    <svg viewBox="0 0 ${ancho} ${alto}" preserveAspectRatio="none" aria-hidden="true">
      <line class="eje" x1="0" x2="${ancho}" y1="${y(maximo).toFixed(1)}" y2="${y(maximo).toFixed(1)}"/>
      <line class="eje" x1="0" x2="${ancho}" y1="${y(minimo).toFixed(1)}" y2="${y(minimo).toFixed(1)}"/>
      <path class="area" d="M${x(tiempos[0]).toFixed(1)},${y(minimo).toFixed(1)} L${puntos.join(" L")} L${x(tiempos[tiempos.length - 1]).toFixed(1)},${y(minimo).toFixed(1)} Z"/>
      <polyline points="${puntos.join(" ")}"/>
    </svg>
    <div class="grafica-pie"><span>${hora(serie[0][0])}</span><span>máx. ${Math.round(maximo)} ${unidad} · ahora <b>${Math.round(ultimo)} ${unidad}</b></span><span>${hora(serie[serie.length - 1][0])}</span></div>
  </div>`;
}
