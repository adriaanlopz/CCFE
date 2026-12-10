"""Esquemas Pydantic de entrada y salida del servicio de alertas."""

from typing import List, Optional

from pydantic import BaseModel, Field

from alertas.models.alerta import NivelAlerta


class AlertaCreate(BaseModel):
    """Datos para crear una alerta (los envían otros servicios o un supervisor)."""

    tipo: str = Field(default="manual", max_length=30)
    nivel: NivelAlerta = NivelAlerta.INFO
    titulo: str = Field(min_length=1, max_length=200)
    mensaje: str = Field(default="", max_length=1000)
    tren_id: Optional[str] = None
    numero: Optional[str] = None


class AvisoIn(BaseModel):
    """Aviso oficial de Renfe recibido del servicio de trenes."""

    id: str
    texto: str = ""
    lineas: List[str] = []
    inicio: Optional[str] = None
    fin: Optional[str] = None


class AlertaRead(BaseModel):
    """Alerta o aviso tal como lo devuelve la API."""

    id: str
    tipo: str
    nivel: NivelAlerta
    titulo: str
    mensaje: str
    fecha: str
    leida: bool
    leida_por: Optional[str] = None
    tren_id: Optional[str] = None
    numero: Optional[str] = None
    id_renfe: Optional[str] = None
    lineas: Optional[List[str]] = None
    inicio: Optional[str] = None
    fin: Optional[str] = None
