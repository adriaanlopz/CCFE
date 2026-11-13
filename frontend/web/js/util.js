const ICONOS = {
  tren: '<rect x="5" y="3" width="14" height="13" rx="3"/><path d="M5 10h14"/><path d="M8 20l-2 2"/><path d="M16 20l2 2"/><path d="M9 13h.01"/><path d="M15 13h.01"/><path d="M8 16l-1 3h10l-1-3"/>',
  campana: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  mapa: '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
  lista: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
  estacion: '<path d="M3 21h18"/><path d="M5 21V9l7-5 7 5v12"/><path d="M9 21v-6h6v6"/>',
  aviso: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  datos: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  cerrar: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
};

export const ESTADOS = {
  en_marcha: "En marcha",
  parado_estacion: "Parado en estación",
  parado_via: "Parado en vía",
  sin_senal: "Sin señal",
};

export const CATEGORIAS = { av: "Alta Velocidad", ld: "Larga Distancia", md: "Media Distancia", cercanias: "Cercanías" };
export const COLORES = { av: "#62b4cc", ld: "#b39ddb", md: "#6fbf8e", cercanias: "#7ea6c9" };

export function icono(nombre) {
  return `<svg class="icono" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[nombre] || ""}</svg>`;
}

export function esc(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function hora(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function hace(iso) {
  if (!iso) return "sin datos";
  const segundos = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000));
  if (segundos < 60) return `hace ${segundos} s`;
  const minutos = Math.round(segundos / 60);
  if (minutos < 60) return `hace ${minutos} min`;
  return `hace ${Math.floor(minutos / 60)} h ${minutos % 60} min`;
}

export function chipEstado(estadoTren) {
  return `<span class="estado e-${esc(estadoTren)}">${esc(ESTADOS[estadoTren] || estadoTren)}</span>`;
}

export function chipCategoria(tren) {
  return `<span class="categoria c-${esc(tren.categoria)}">${esc(tren.producto || CATEGORIAS[tren.categoria])}</span>`;
}

export function chipLinea(tren) {
  if (!tren.linea) return "";
  return `<span class="linea-chip" style="background:${esc(tren.color || COLORES.cercanias)}">${esc(tren.linea)}</span>`;
}

export function textoRetraso(minutos) {
  if (minutos === null || minutos === undefined) return '<span class="tenue">-</span>';
  if (minutos <= 0) return `<span class="num" style="color:var(--verde)">${minutos < 0 ? minutos : "0"} min</span>`;
  return `<span class="retraso ${minutos >= 30 ? "grave" : ""}">+${minutos} min</span>`;
}

export function colorTren(tren) {
  return tren.categoria === "cercanias" && tren.color ? tren.color : COLORES[tren.categoria] || "#98a3ad";
}

export function avisar(texto, nivel = "info") {
  const contenedor = document.getElementById("avisos");
  if (!contenedor) return;
  const caja = document.createElement("div");
  caja.className = `aviso-flotante ${nivel}`;
  caja.textContent = texto;
  contenedor.appendChild(caja);
  setTimeout(() => caja.remove(), nivel === "critica" ? 9000 : 5000);
  while (contenedor.children.length > 4) contenedor.firstChild.remove();
}

export function pintarIconos(raiz = document) {
  raiz.querySelectorAll("[data-icono]").forEach((marca) => {
    marca.outerHTML = icono(marca.dataset.icono);
  });
}
