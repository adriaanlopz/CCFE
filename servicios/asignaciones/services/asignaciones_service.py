"""Lógica del servicio de asignaciones: reservas de vía y detección de solapamientos."""

from datetime import datetime, timedelta
from typing import Dict, List, Optional

from asignaciones.models.asignacion import AsignacionVia, ConflictoVia

VIAS_POR_DEFECTO = 10


class AsignacionesService:
    """Asigna vías de llegada y detecta los solapamientos entre trenes."""

    def __init__(self) -> None:
        """Crea el almacén en memoria de asignaciones."""
        self.asignaciones: Dict[str, AsignacionVia] = {}

    def conflictos(self, estacion: str, via: str, desde: datetime, hasta: datetime, excepto: Optional[str] = None) -> List[AsignacionVia]:
        """Devuelve las reservas que ocupan esa vía en el intervalo, salvo la indicada."""
        return [a for a in self.asignaciones.values() if a.id != excepto and a.ocupa(estacion, via, desde, hasta)]

    def crear(self, estacion: str, estacion_nombre: str, via: str, tren_id: str, tren: str, llegada: datetime, minutos: int,
              usuario: str, forzar: bool = False) -> AsignacionVia:
        """Crea una reserva; ValueError si el tren ya tiene vía en la estación y ConflictoVia si choca."""
        if any(a.tren_id == tren_id and a.estacion == estacion for a in self.asignaciones.values()):
            raise ValueError(f"{tren} ya tiene vía asignada en {estacion_nombre}: cámbiala en lugar de crear otra")
        asignacion = AsignacionVia(estacion, estacion_nombre, via, tren_id, tren, llegada, minutos, usuario)
        choques = self.conflictos(estacion, asignacion.via, asignacion.llegada, asignacion.salida)
        if choques and not forzar:
            raise ConflictoVia(choques)
        self.asignaciones[asignacion.id] = asignacion
        return asignacion

    def listar(self, estacion: Optional[str] = None, tren_id: Optional[str] = None, ahora: Optional[datetime] = None) -> List[AsignacionVia]:
        """Quita las caducadas y lista las reservas por estación, hora y vía."""
        self.limpiar(ahora or datetime.now())
        lista = [a for a in self.asignaciones.values() if (estacion is None or a.estacion == estacion) and (tren_id is None or a.tren_id == tren_id)]
        return sorted(lista, key=lambda a: (a.estacion_nombre, a.llegada, a.via))

    def obtener(self, id_asignacion: str) -> AsignacionVia:
        """Devuelve una reserva por su id; KeyError si no existe."""
        asignacion = self.asignaciones.get(id_asignacion)
        if asignacion is None:
            raise KeyError(id_asignacion)
        return asignacion

    def mover(self, id_asignacion: str, usuario: str, via: Optional[str] = None, minutos: Optional[int] = None, forzar: bool = False) -> AsignacionVia:
        """Cambia la vía o la duración de una reserva comprobando antes los choques."""
        asignacion = self.obtener(id_asignacion)
        nueva_via = via.strip() if via and via.strip() else asignacion.via
        nuevos_minutos = minutos or asignacion.minutos
        choques = self.conflictos(asignacion.estacion, nueva_via, asignacion.llegada, asignacion.llegada + timedelta(minutes=nuevos_minutos), excepto=asignacion.id)
        if choques and not forzar:
            raise ConflictoVia(choques)
        asignacion.mover(usuario, nueva_via, nuevos_minutos)
        return asignacion

    def eliminar(self, id_asignacion: str) -> AsignacionVia:
        """Borra una reserva y la devuelve."""
        asignacion = self.obtener(id_asignacion)
        del self.asignaciones[id_asignacion]
        return asignacion

    def vias_libres(self, estacion: str, llegada: datetime, minutos: int, total: int = VIAS_POR_DEFECTO) -> List[str]:
        """Devuelve las vías, de la 1 a la total, que están libres en ese intervalo."""
        hasta = llegada + timedelta(minutes=minutos)
        return [str(v) for v in range(1, total + 1) if not self.conflictos(estacion, str(v), llegada, hasta)]

    def limpiar(self, ahora: datetime) -> int:
        """Borra las reservas caducadas y devuelve cuántas eran."""
        caducadas = [i for i, a in self.asignaciones.items() if a.caducada(ahora)]
        for id_asignacion in caducadas:
            del self.asignaciones[id_asignacion]
        return len(caducadas)

    def resumen(self) -> dict:
        """Devuelve el número de reservas y de estaciones con reservas."""
        return {"total": len(self.asignaciones), "estaciones": len({a.estacion for a in self.asignaciones.values()})}
