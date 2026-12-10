"""Esquemas Pydantic de entrada y salida del servicio de usuarios."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Credenciales(BaseModel):
    """Correo y contraseña para iniciar sesión."""
    email: str = Field(min_length=3)
    password: str = Field(min_length=1)


class Token(BaseModel):
    """Token JWT devuelto al iniciar sesión."""
    access_token: str
    token_type: str = "bearer"
    rol: str
    nombre: str


class UsuarioCreate(BaseModel):
    """Datos para dar de alta un usuario."""
    tipo: Literal["consulta", "operador", "mantenimiento", "supervisor"]
    nombre: str = Field(min_length=1)
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(min_length=8)
    turno: Literal["mañana", "tarde", "noche"] = "mañana"


class UsuarioRead(BaseModel):
    """Usuario tal como lo devuelve la API."""
    id: str
    nombre: str
    email: str
    rol: str
    turno: str
    activo: bool

    model_config = ConfigDict(from_attributes=True)
