import uuid
from abc import ABC, abstractmethod
from datetime import datetime
from enum import Enum
from typing import Dict, List, Optional, Type


class Gravedad(str, Enum):
    """Gravedad de una incidencia."""
    LEVE = "leve"
    MODERADA = "moderada"
    GRAVE = "grave"


class EstadoIncidencia(str, Enum):
    """Estados por los que pasa una incidencia."""
    ABIERTA = "abierta"
    EN_CURSO = "en_curso"
    RESUELTA = "resuelta"


RETRASO_BASE_MIN = {Gravedad.LEVE: 5, Gravedad.MODERADA: 15, Gravedad.GRAVE: 40}
RADIO_BASE_M = 1500


class Punto:
    """Estación con sus coordenadas."""

    def __init__(self, codigo: str, nombre: str, lat: float, lon: float) -> None:
        self.codigo: str = codigo
        self.nombre: str = nombre
        self.lat: float = lat
        self.lon: float = lon

    def a_dict(self) -> dict:
        return {"codigo": self.codigo, "nombre": self.nombre, "lat": self.lat, "lon": self.lon}


class Cambio:
    """Entrada del historial de una incidencia."""

    def __init__(self, usuario: str, accion: str) -> None:
        self.momento: datetime = datetime.now()
        self.usuario: str = usuario
        self.accion: str = accion

    def a_dict(self) -> dict:
        return {"momento": self.momento.isoformat(timespec="seconds"), "usuario": self.usuario, "accion": self.accion}


class Incidencia(ABC):
    """Problema en la vía que retrasa a los trenes de un tramo."""

    tipo: str = ""
    nombre: str = ""

    def __init__(self, titulo: str, descripcion: str, gravedad: Gravedad, desde: Punto, hasta: Optional[Punto],
                 creada_por: str, aviso_viajeros: str = "") -> None:
        self.id: str = str(uuid.uuid4())
        self.titulo: str = titulo
        self.descripcion: str = descripcion
        self.gravedad: Gravedad = gravedad
        self.desde: Punto = desde
        self.hasta: Optional[Punto] = hasta
        self.aviso_viajeros: str = aviso_viajeros
        self.estado: EstadoIncidencia = EstadoIncidencia.ABIERTA
        self.creada_por: str = creada_por
        self.creada_en: datetime = datetime.now()
        self.actualizada_en: datetime = self.creada_en
        self.resuelta_en: Optional[datetime] = None
        self.historial: List[Cambio] = [Cambio(creada_por, "creada")]

    @abstractmethod
    def retraso_estimado(self) -> int:
        ...

    def radio_m(self) -> int:
        return RADIO_BASE_M

    def corta_la_via(self) -> bool:
        return False

    @property
    def activa(self) -> bool:
        return self.estado != EstadoIncidencia.RESUELTA

    def tramo(self) -> str:
        return f"{self.desde.nombre} - {self.hasta.nombre}" if self.hasta else self.desde.nombre

    def actualizar(self, usuario: str, **cambios) -> None:
        if not self.activa:
            raise ValueError("Una incidencia resuelta no se puede modificar")
        aplicados = []
        for campo in ("titulo", "descripcion", "gravedad", "aviso_viajeros"):
            valor = cambios.get(campo)
            if valor is not None and valor != getattr(self, campo):
                setattr(self, campo, Gravedad(valor) if campo == "gravedad" else valor)
                aplicados.append(campo)
        if aplicados:
            self.actualizada_en = datetime.now()
            self.historial.append(Cambio(usuario, f"modificada: {', '.join(aplicados)}"))

    def cambiar_estado(self, nuevo: EstadoIncidencia, usuario: str) -> None:
        if nuevo == self.estado:
            return
        if self.estado == EstadoIncidencia.RESUELTA:
            raise ValueError("La incidencia ya está resuelta")
        self.estado = nuevo
        self.actualizada_en = datetime.now()
        self.resuelta_en = self.actualizada_en if nuevo == EstadoIncidencia.RESUELTA else None
        self.historial.append(Cambio(usuario, f"estado: {nuevo.value}"))

    def geometria(self) -> dict:
        puntos = [[self.desde.lat, self.desde.lon]] + ([[self.hasta.lat, self.hasta.lon]] if self.hasta else [])
        codigos = [self.desde.codigo] + ([self.hasta.codigo] if self.hasta else [])
        return {"estaciones": codigos, "tramo": puntos, "radio_m": self.radio_m()}

    def __str__(self) -> str:
        return f"{self.nombre} en {self.tramo()} ({self.gravedad.value})"


class Averia(Incidencia):
    """Avería en la infraestructura; si es grave, corta la vía."""

    tipo = "averia"
    nombre = "Avería"

    def retraso_estimado(self) -> int:
        return RETRASO_BASE_MIN[self.gravedad]

    def corta_la_via(self) -> bool:
        return self.gravedad == Gravedad.GRAVE


class Obras(Incidencia):
    """Obras programadas, con un retraso menor."""

    tipo = "obras"
    nombre = "Obras"

    def retraso_estimado(self) -> int:
        return round(RETRASO_BASE_MIN[self.gravedad] * 0.6)


class ViaUnica(Incidencia):
    """Circulación por una sola vía, que suma 10 minutos."""

    tipo = "via_unica"
    nombre = "Circulación por vía única"

    def retraso_estimado(self) -> int:
        return RETRASO_BASE_MIN[self.gravedad] + 10


class Meteorologia(Incidencia):
    """Meteorología adversa, que afecta a una zona amplia."""

    tipo = "meteorologia"
    nombre = "Meteorología adversa"

    def retraso_estimado(self) -> int:
        return round(RETRASO_BASE_MIN[self.gravedad] * 0.8)

    def radio_m(self) -> int:
        return RADIO_BASE_M * 10


class OtraIncidencia(Incidencia):
    """Cualquier otro problema en la vía."""

    tipo = "otra"
    nombre = "Otra incidencia"

    def retraso_estimado(self) -> int:
        return RETRASO_BASE_MIN[self.gravedad]


TIPOS: Dict[str, Type[Incidencia]] = {clase.tipo: clase for clase in (Averia, Obras, ViaUnica, Meteorologia, OtraIncidencia)}
