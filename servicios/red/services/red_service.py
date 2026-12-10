"""Lógica del servicio de red: carga de los GTFS y consultas de estaciones, líneas y viajes."""

import unicodedata
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from red.models.red import Estacion, LineaCercanias, Viaje
from red.services.cargador_gtfs import leer_tabla
from red.services.mapa_red import categoria_producto, construir_mapa


def normalizar(texto: str) -> str:
    """Quita tildes y pasa a minúsculas para comparar nombres."""
    sin_tildes = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return sin_tildes.lower()


class RedService:
    """Carga los horarios de Renfe y resuelve estaciones, líneas y viajes."""

    def __init__(self) -> None:
        """Crea la red vacía, a la espera de cargar los horarios."""
        self.estaciones: Dict[str, Estacion] = {}
        self.lineas: Dict[str, LineaCercanias] = {}
        self.viajes: Dict[str, str] = {}
        self.formas: Dict[str, str] = {}
        self.mapa: dict = {"lineas": [], "tramos_ld": 0}
        self.cargada_en: Optional[datetime] = None
        self.errores: List[str] = []

    @property
    def cargada(self) -> bool:
        """Indica si la red ya se ha cargado."""
        return self.cargada_en is not None

    def cargar(self, gtfs_ld: Optional[Path], gtfs_cercanias: Optional[Path]) -> None:
        """Carga estaciones, líneas, viajes y mapa de los dos GTFS y los sustituye de golpe."""
        estaciones: Dict[str, Estacion] = {}
        lineas: Dict[str, LineaCercanias] = {}
        viajes: Dict[str, str] = {}
        formas: Dict[str, str] = {}
        for ruta, servicio in ((gtfs_ld, "ld"), (gtfs_cercanias, "cercanias")):
            if ruta is None:
                continue
            for fila in leer_tabla(ruta, "stops.txt"):
                codigo = fila.get("stop_id", "")
                if not codigo or not fila.get("stop_lat"):
                    continue
                estacion = estaciones.get(codigo)
                if estacion is None:
                    estacion = Estacion(codigo, fila.get("stop_name", codigo), float(fila["stop_lat"]), float(fila["stop_lon"]))
                    estaciones[codigo] = estacion
                estacion.anadir_servicio(servicio)
        if gtfs_cercanias is not None:
            for fila in leer_tabla(gtfs_cercanias, "routes.txt"):
                linea = LineaCercanias(fila["route_id"], fila.get("route_short_name", ""), fila.get("route_long_name", ""),
                                       fila.get("route_color", ""), fila.get("route_text_color", ""))
                lineas[linea.id] = linea
            for fila in leer_tabla(gtfs_cercanias, "trips.txt"):
                viajes[fila["trip_id"]] = fila["route_id"]
                if fila.get("shape_id"):
                    formas[fila["trip_id"]] = fila["shape_id"]
        mapa = self._construir_mapa(gtfs_ld, gtfs_cercanias, estaciones, lineas, viajes, formas)
        self.estaciones, self.lineas, self.viajes, self.formas, self.mapa = estaciones, lineas, viajes, formas, mapa
        self.cargada_en = datetime.now()

    @staticmethod
    def _construir_mapa(gtfs_ld: Optional[Path], gtfs_cercanias: Optional[Path], estaciones: Dict[str, Estacion],
                        lineas: Dict[str, LineaCercanias], viajes: Dict[str, str], formas: Dict[str, str]) -> dict:
        """Prepara los recorridos y las formas de los GTFS y construye el mapa."""
        recorridos: List[Tuple[Tuple[str, ...], str]] = []
        if gtfs_ld is not None:
            productos = {f["route_id"]: f.get("route_short_name", "") for f in leer_tabla(gtfs_ld, "routes.txt")}
            categorias = {f["trip_id"]: categoria_producto(productos.get(f["route_id"], "")) for f in leer_tabla(gtfs_ld, "trips.txt")}
            paradas: Dict[str, List[Tuple[int, str]]] = defaultdict(list)
            for fila in leer_tabla(gtfs_ld, "stop_times.txt"):
                if fila.get("stop_sequence", "").isdigit():
                    paradas[fila["trip_id"]].append((int(fila["stop_sequence"]), fila["stop_id"]))
            vistos = set()
            for id_viaje, lista in paradas.items():
                recorrido = (tuple(codigo for _, codigo in sorted(lista)), categorias.get(id_viaje, "md"))
                if recorrido not in vistos:
                    vistos.add(recorrido)
                    recorridos.append(recorrido)
        coordenadas = {codigo: (e.lat, e.lon) for codigo, e in estaciones.items() if "ld" in e.servicios}
        puntos: Dict[str, List[Tuple[int, float, float]]] = defaultdict(list)
        linea_por_forma: Dict[str, dict] = {}
        if gtfs_cercanias is not None:
            for fila in leer_tabla(gtfs_cercanias, "shapes.txt"):
                puntos[fila["shape_id"]].append((int(fila["shape_pt_sequence"]), float(fila["shape_pt_lat"]), float(fila["shape_pt_lon"])))
            for id_viaje, id_forma in formas.items():
                if id_forma not in linea_por_forma and viajes.get(id_viaje) in lineas:
                    linea = lineas[viajes[id_viaje]]
                    linea_por_forma[id_forma] = {"nombre": linea.nombre, "color": linea.color}
        ordenados = {forma: [(lat, lon) for _, lat, lon in sorted(lista)] for forma, lista in puntos.items()}
        mapa = construir_mapa(recorridos, coordenadas, ordenados, linea_por_forma)
        mapa["generado"] = datetime.now().isoformat(timespec="seconds")
        return mapa

    def estacion(self, codigo: str) -> Optional[Estacion]:
        """Devuelve una estación por su código, con o sin ceros a la izquierda."""
        return self.estaciones.get(codigo) or self.estaciones.get(codigo.lstrip("0"))

    def viaje(self, id_viaje: str) -> Viaje:
        """Devuelve el viaje con su línea de Cercanías."""
        return Viaje(id_viaje, self.lineas.get(self.viajes.get(id_viaje, "")))

    def listar_estaciones(self, servicio: Optional[str] = None) -> List[Estacion]:
        """Lista las estaciones por nombre, todas o de un servicio."""
        lista = [e for e in self.estaciones.values() if servicio is None or servicio in e.servicios]
        return sorted(lista, key=lambda e: e.nombre)

    def buscar(self, texto: str, limite: int = 20) -> List[Estacion]:
        """Busca estaciones por nombre sin tildes, primero las que empiezan por el texto."""
        buscado = normalizar(texto)
        coincidencias = [e for e in self.estaciones.values() if buscado in normalizar(e.nombre) or e.codigo == texto]
        coincidencias.sort(key=lambda e: (not normalizar(e.nombre).startswith(buscado), len(e.nombre)))
        return coincidencias[:limite]

    def resolver(self, codigos: List[str], viajes: List[str]) -> dict:
        """Devuelve los datos de las estaciones y las líneas de los viajes pedidos."""
        estaciones = {}
        for codigo in codigos:
            estacion = self.estacion(codigo)
            if estacion is not None:
                estaciones[codigo] = {"codigo": estacion.codigo, "nombre": estacion.nombre, "lat": estacion.lat, "lon": estacion.lon}
        lineas = {}
        for id_viaje in viajes:
            linea = self.viaje(id_viaje).linea
            if linea is not None:
                lineas[id_viaje] = {"id": linea.id, "nombre": linea.nombre, "descripcion": linea.descripcion,
                                    "color": linea.color, "color_texto": linea.color_texto, "nucleo": linea.nucleo,
                                    "forma": self.formas.get(id_viaje)}
        return {"estaciones": estaciones, "viajes": lineas}

    def resumen(self) -> dict:
        """Devuelve el estado de la carga y los recuentos de la red."""
        return {
            "cargada": self.cargada,
            "cargada_en": self.cargada_en.isoformat(timespec="seconds") if self.cargada_en else None,
            "estaciones": len(self.estaciones),
            "lineas_cercanias": len(self.lineas),
            "viajes_cercanias": len(self.viajes),
            "lineas_mapa": len(self.mapa["lineas"]),
            "errores": self.errores[-5:],
        }
