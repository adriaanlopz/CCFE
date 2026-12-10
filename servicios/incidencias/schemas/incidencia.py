"""Esquemas Pydantic de entrada y salida del servicio de incidencias."""

from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from incidencias.models.incidencia import EstadoIncidencia, Gravedad


class IncidenciaCreate(BaseModel):
    """Datos para registrar una incidencia."""

    tipo: Literal["averia", "obras", "via_unica", "meteorologia", "otra"]
    gravedad: Gravedad = Gravedad.MODERADA
    titulo: str = Field(min_length=3, max_length=120)
    descripcion: str = Field(default="", max_length=1000)
    desde: str = Field(min_length=1, max_length=20)
    hasta: Optional[str] = Field(default=None, max_length=20)
    aviso_viajeros: str = Field(default="", max_length=300)


class IncidenciaUpdate(BaseModel):
    """Campos que se pueden cambiar de una incidencia abierta."""

    titulo: Optional[str] = Field(default=None, min_length=3, max_length=120)
    descripcion: Optional[str] = Field(default=None, max_length=1000)
    gravedad: Optional[Gravedad] = None
    aviso_viajeros: Optional[str] = Field(default=None, max_length=300)


class EstadoUpdate(BaseModel):
    """Nuevo estado de una incidencia."""

    estado: EstadoIncidencia


class PuntoRead(BaseModel):
    """Estación donde empieza o acaba una incidencia."""

    codigo: str
    nombre: str
    lat: float
    lon: float


class CambioRead(BaseModel):
    """Entrada del historial de una incidencia."""

    momento: str
    usuario: str
    accion: str


class IncidenciaRead(BaseModel):
    """Incidencia tal como la devuelve la API."""

    id: str
    tipo: str
    tipo_texto: str
    titulo: str
    descripcion: str
    gravedad: Gravedad
    estado: EstadoIncidencia
    activa: bool
    desde: PuntoRead
    hasta: Optional[PuntoRead] = None
    tramo: str
    aviso_viajeros: str
    retraso_estimado: int
    corta_la_via: bool
    radio_m: int
    creada_por: str
    creada_en: str
    actualizada_en: str
    resuelta_en: Optional[str] = None
    historial: List[CambioRead]
