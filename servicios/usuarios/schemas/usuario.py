from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Credenciales(BaseModel):
    email: str = Field(min_length=3)
    password: str = Field(min_length=1)


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    rol: str
    nombre: str


class UsuarioCreate(BaseModel):
    tipo: Literal["consulta", "operador", "mantenimiento", "supervisor"]
    nombre: str = Field(min_length=1)
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(min_length=8)
    turno: Literal["mañana", "tarde", "noche"] = "mañana"


class UsuarioRead(BaseModel):
    id: str
    nombre: str
    email: str
    rol: str
    turno: str
    activo: bool

    model_config = ConfigDict(from_attributes=True)
