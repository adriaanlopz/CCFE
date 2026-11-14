import { preferencia } from "./util.js";

export const estado = {
  usuario: null,
  trenes: [],
  estadisticas: null,
  resumenAlertas: null,
  alertas: [],
  vista: "mapa",
  detalleId: null,
  detalle: null,
  seguir: false,
  estacionSeleccionada: null,
  ultimaLectura: 0,
  filtros: { categorias: new Set(["av", "ld", "md", "cercanias"]), estados: new Set(["en_marcha", "parado_estacion", "parado_via", "sin_senal"]), texto: "", soloRetraso: false },
  capas: preferencia("capas", { base: "oscuro", red: true, vias: false, estaciones: false, nombres: true, atenuar: true }),
};

export const acciones = {
  refrescar: async () => {},
  abrirDetalle: () => {},
  irAEstacion: () => {},
  seguir: () => {},
};

export function esSupervisor() {
  return estado.usuario?.rol === "supervisor";
}

export function trenPorId(id) {
  return estado.trenes.find((t) => t.id === id);
}

export function pasaFiltros(tren) {
  const f = estado.filtros;
  if (!f.categorias.has(tren.categoria) || !f.estados.has(tren.estado)) return false;
  if (f.soloRetraso && (tren.retraso_min || 0) < 15) return false;
  if (!f.texto) return true;
  const buscado = f.texto.toLowerCase();
  return [tren.numero, tren.titulo, tren.origen, tren.destino, tren.estacion_siguiente, tren.linea].some((v) => String(v || "").toLowerCase().includes(buscado));
}
