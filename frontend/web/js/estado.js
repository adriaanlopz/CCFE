/* Estado compartido del panel: usuario, trenes, alertas, filtros y permisos por perfil. */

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
  ultimaLectura: 0,
  incidencias: [],
  incidenciaFoco: null,
  filtros: { categorias: new Set(["av", "ld", "md", "cercanias"]), estados: new Set(["en_marcha", "parado_estacion", "parado_via", "sin_senal"]), texto: "", soloRetraso: false },
  capas: preferencia("capas", { base: "oscuro", red: true, vias: false, estaciones: false, nombres: true, atenuar: true }),
};

export const acciones = {
  refrescar: async () => {},
  abrirDetalle: () => {},
  seguir: () => {},
};

const PERMISOS = {
  incidencias_crear: ["operador", "supervisor"],
  incidencias_resolver: ["operador", "mantenimiento", "supervisor"],
  vias: ["operador", "supervisor"],
};

/** Indica si el perfil del usuario puede hacer la acción indicada. */
export function puede(accion) {
  return (PERMISOS[accion] || []).includes(estado.usuario?.rol);
}

/** Indica si el usuario es supervisor. */
export function esSupervisor() {
  return estado.usuario?.rol === "supervisor";
}

/** Busca un tren por su id en la última lectura. */
export function trenPorId(id) {
  return estado.trenes.find((t) => t.id === id);
}

/** Indica si un tren cumple los filtros de categoría, estado, texto y retraso. */
export function pasaFiltros(tren) {
  const f = estado.filtros;
  if (!f.categorias.has(tren.categoria) || !f.estados.has(tren.estado)) return false;
  if (f.soloRetraso && (tren.retraso_min || 0) < 15) return false;
  if (!f.texto) return true;
  const buscado = f.texto.toLowerCase();
  return [tren.numero, tren.titulo, tren.origen, tren.destino, tren.estacion_siguiente, tren.linea].some((v) => String(v || "").toLowerCase().includes(buscado));
}
