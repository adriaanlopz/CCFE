"""Esquemas Pydantic de entrada y salida del servicio de asignaciones."""

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field

from asignaciones.models.asignacion import MINUTOS_MAXIMOS, MINUTOS_MINIMOS


class AsignacionCreate(BaseModel):
    """Datos para reservar la vía de llegada de un tren."""

    estacion: str = Field(min_length=1, max_length=20)
    estacion_nombre: str = Field(min_length=1, max_length=120)
    via: str = Field(min_length=1, max_length=10)
    tren_id: str = Field(min_length=1, max_length=40)
    tren: str = Field(min_length=1, max_length=80)
    llegada: datetime
    minutos: int = Field(default=5, ge=MINUTOS_MINIMOS, le=MINUTOS_MAXIMOS)
    forzar: bool = False


class AsignacionUpdate(BaseModel):
    """Cambio de vía o de duración de una asignación."""

    via: Optional[str] = Field(default=None, min_length=1, max_length=10)
    minutos: Optional[int] = Field(default=None, ge=MINUTOS_MINIMOS, le=MINUTOS_MAXIMOS)
    forzar: bool = False


class AsignacionRead(BaseModel):
    """Asignación de vía tal como la devuelve la API."""

    id: str
    estacion: str
    estacion_nombre: str
    via: str
    tren_id: str
    tren: str
    llegada: str
    salida: str
    minutos: int
    asignada_por: str
    cambios: List[str]


class ViasLibresRead(BaseModel):
    """Vías libres de una estación en un horario."""

    estacion: str
    libres: List[str]
