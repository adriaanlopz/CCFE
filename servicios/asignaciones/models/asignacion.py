"""Modelo de asignaciones: la reserva de una vía y el error de conflicto."""

import uuid
from datetime import datetime, timedelta
from typing import List

MINUTOS_MINIMOS = 2
MINUTOS_MAXIMOS = 120


class AsignacionVia:
    """Reserva de una vía de una estación para un tren durante unos minutos."""

    def __init__(self, estacion: str, estacion_nombre: str, via: str, tren_id: str, tren: str, llegada: datetime,
                 minutos: int, asignada_por: str) -> None:
        """Crea la reserva; ValueError si falta la vía o la duración no está entre 2 y 120 min."""
        if not via.strip():
            raise ValueError("Indica la vía")
        if not MINUTOS_MINIMOS <= minutos <= MINUTOS_MAXIMOS:
            raise ValueError(f"La ocupación debe durar entre {MINUTOS_MINIMOS} y {MINUTOS_MAXIMOS} minutos")
        self.id: str = str(uuid.uuid4())
        self.estacion: str = estacion
        self.estacion_nombre: str = estacion_nombre
        self.via: str = via.strip()
        self.tren_id: str = tren_id
        self.tren: str = tren
        self.llegada: datetime = llegada
        self.minutos: int = minutos
        self.asignada_por: str = asignada_por
        self.creada_en: datetime = datetime.now()
        self.cambios: List[str] = []

    @property
    def salida(self) -> datetime:
        """Hora a la que el tren deja libre la vía."""
        return self.llegada + timedelta(minutes=self.minutos)

    def ocupa(self, estacion: str, via: str, desde: datetime, hasta: datetime) -> bool:
        """Indica si esta reserva ocupa esa vía de esa estación en el intervalo dado."""
        return self.estacion == estacion and self.via == via and self.llegada < hasta and desde < self.salida

    def solapa(self, otra: "AsignacionVia") -> bool:
        """Indica si otra reserva choca con esta."""
        return otra.id != self.id and self.ocupa(otra.estacion, otra.via, otra.llegada, otra.salida)

    def mover(self, usuario: str, via: str = None, minutos: int = None) -> None:
        """Cambia la vía o la duración y lo apunta en el historial de cambios."""
        if via is not None and via.strip() and via.strip() != self.via:
            self.cambios.append(f"{usuario}: vía {self.via} → {via.strip()}")
            self.via = via.strip()
        if minutos is not None and minutos != self.minutos:
            if not MINUTOS_MINIMOS <= minutos <= MINUTOS_MAXIMOS:
                raise ValueError(f"La ocupación debe durar entre {MINUTOS_MINIMOS} y {MINUTOS_MAXIMOS} minutos")
            self.cambios.append(f"{usuario}: {self.minutos} → {minutos} min")
            self.minutos = minutos

    def caducada(self, ahora: datetime, margen_horas: int = 2) -> bool:
        """Indica si la reserva terminó hace más de las horas de margen."""
        return self.salida < ahora - timedelta(hours=margen_horas)

    def __str__(self) -> str:
        """Texto legible con tren, vía, estación y horario."""
        return f"{self.tren} en vía {self.via} de {self.estacion_nombre} ({self.llegada:%H:%M}-{self.salida:%H:%M})"


class ConflictoVia(Exception):
    """Error al pedir una vía que otro tren ya ocupa en ese horario."""

    def __init__(self, conflictos: List[AsignacionVia]) -> None:
        """Guarda las asignaciones con las que se produce el choque."""
        super().__init__("La vía está ocupada en ese horario")
        self.conflictos: List[AsignacionVia] = conflictos
