import unicodedata
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

from red.models.red import Estacion, LineaCercanias, Viaje
from red.services.cargador_gtfs import leer_tabla


def normalizar(texto: str) -> str:
    sin_tildes = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return sin_tildes.lower()


class RedService:

    def __init__(self) -> None:
        self.estaciones: Dict[str, Estacion] = {}
        self.lineas: Dict[str, LineaCercanias] = {}
        self.viajes: Dict[str, str] = {}
        self.cargada_en: Optional[datetime] = None
        self.errores: List[str] = []

    @property
    def cargada(self) -> bool:
        return self.cargada_en is not None

    def cargar(self, gtfs_ld: Optional[Path], gtfs_cercanias: Optional[Path]) -> None:
        estaciones: Dict[str, Estacion] = {}
        lineas: Dict[str, LineaCercanias] = {}
        viajes: Dict[str, str] = {}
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
        self.estaciones, self.lineas, self.viajes = estaciones, lineas, viajes
        self.cargada_en = datetime.now()

    def estacion(self, codigo: str) -> Optional[Estacion]:
        return self.estaciones.get(codigo) or self.estaciones.get(codigo.lstrip("0"))

    def viaje(self, id_viaje: str) -> Viaje:
        return Viaje(id_viaje, self.lineas.get(self.viajes.get(id_viaje, "")))

    def listar_estaciones(self, servicio: Optional[str] = None) -> List[Estacion]:
        lista = [e for e in self.estaciones.values() if servicio is None or servicio in e.servicios]
        return sorted(lista, key=lambda e: e.nombre)

    def buscar(self, texto: str, limite: int = 20) -> List[Estacion]:
        buscado = normalizar(texto)
        coincidencias = [e for e in self.estaciones.values() if buscado in normalizar(e.nombre) or e.codigo == texto]
        coincidencias.sort(key=lambda e: (not normalizar(e.nombre).startswith(buscado), len(e.nombre)))
        return coincidencias[:limite]

    def resolver(self, codigos: List[str], viajes: List[str]) -> dict:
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
                                    "color": linea.color, "color_texto": linea.color_texto, "nucleo": linea.nucleo}
        return {"estaciones": estaciones, "viajes": lineas}

    def resumen(self) -> dict:
        return {
            "cargada": self.cargada,
            "cargada_en": self.cargada_en.isoformat(timespec="seconds") if self.cargada_en else None,
            "estaciones": len(self.estaciones),
            "lineas_cercanias": len(self.lineas),
            "viajes_cercanias": len(self.viajes),
            "errores": self.errores[-5:],
        }
