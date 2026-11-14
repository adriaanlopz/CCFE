from datetime import datetime
from typing import Optional

from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field

from asignaciones.models.asignacion import MINUTOS_MAXIMOS, MINUTOS_MINIMOS, AsignacionVia, ConflictoVia
from asignaciones.services.asignaciones_service import VIAS_POR_DEFECTO, AsignacionesService
from comun.aplicacion import crear_aplicacion
from comun.seguridad import UsuarioToken, puede_registrar, usuario_actual

app = crear_aplicacion("Asignaciones", "Asignación de vías de llegada en las estaciones, con detección de conflictos entre trenes.")

servicio = AsignacionesService()


def get_servicio() -> AsignacionesService:
    return servicio


class AsignacionCreate(BaseModel):
    estacion: str = Field(min_length=1, max_length=20)
    estacion_nombre: str = Field(min_length=1, max_length=120)
    via: str = Field(min_length=1, max_length=10)
    tren_id: str = Field(min_length=1, max_length=40)
    tren: str = Field(min_length=1, max_length=80)
    llegada: datetime
    minutos: int = Field(default=5, ge=MINUTOS_MINIMOS, le=MINUTOS_MAXIMOS)
    forzar: bool = False


class AsignacionUpdate(BaseModel):
    via: Optional[str] = Field(default=None, min_length=1, max_length=10)
    minutos: Optional[int] = Field(default=None, ge=MINUTOS_MINIMOS, le=MINUTOS_MAXIMOS)
    forzar: bool = False


def a_dict(asignacion: AsignacionVia) -> dict:
    return {
        "id": asignacion.id, "estacion": asignacion.estacion, "estacion_nombre": asignacion.estacion_nombre, "via": asignacion.via,
        "tren_id": asignacion.tren_id, "tren": asignacion.tren, "llegada": asignacion.llegada.isoformat(timespec="minutes"),
        "salida": asignacion.salida.isoformat(timespec="minutes"), "minutos": asignacion.minutos,
        "asignada_por": asignacion.asignada_por, "cambios": asignacion.cambios,
    }


def conflicto(error: ConflictoVia) -> HTTPException:
    return HTTPException(409, {"mensaje": str(error), "conflictos": [a_dict(a) for a in error.conflictos]})


def buscar(asignaciones: AsignacionesService, id_asignacion: str) -> AsignacionVia:
    try:
        return asignaciones.obtener(id_asignacion)
    except KeyError:
        raise HTTPException(404, "Asignación no encontrada")


@app.post("/asignaciones", status_code=201, tags=["asignaciones"])
def alta(datos: AsignacionCreate, usuario: UsuarioToken = Depends(puede_registrar), asignaciones: AsignacionesService = Depends(get_servicio)):
    try:
        asignacion = asignaciones.crear(datos.estacion, datos.estacion_nombre, datos.via, datos.tren_id, datos.tren,
                                        datos.llegada.replace(tzinfo=None), datos.minutos, usuario.nombre, datos.forzar)
    except ConflictoVia as error:
        raise conflicto(error)
    except ValueError as error:
        raise HTTPException(409, {"mensaje": str(error), "conflictos": []})
    return a_dict(asignacion)


@app.get("/asignaciones", tags=["asignaciones"])
def lista(estacion: Optional[str] = None, tren_id: Optional[str] = None, _: UsuarioToken = Depends(usuario_actual),
          asignaciones: AsignacionesService = Depends(get_servicio)):
    return [a_dict(a) for a in asignaciones.listar(estacion, tren_id)]


@app.get("/asignaciones/{id_asignacion}", tags=["asignaciones"])
def ficha(id_asignacion: str, _: UsuarioToken = Depends(usuario_actual), asignaciones: AsignacionesService = Depends(get_servicio)):
    return a_dict(buscar(asignaciones, id_asignacion))


@app.patch("/asignaciones/{id_asignacion}", tags=["asignaciones"])
def cambiar(id_asignacion: str, datos: AsignacionUpdate, usuario: UsuarioToken = Depends(puede_registrar),
            asignaciones: AsignacionesService = Depends(get_servicio)):
    buscar(asignaciones, id_asignacion)
    try:
        return a_dict(asignaciones.mover(id_asignacion, usuario.nombre, datos.via, datos.minutos, datos.forzar))
    except ConflictoVia as error:
        raise conflicto(error)


@app.delete("/asignaciones/{id_asignacion}", tags=["asignaciones"])
def baja(id_asignacion: str, _: UsuarioToken = Depends(puede_registrar), asignaciones: AsignacionesService = Depends(get_servicio)):
    buscar(asignaciones, id_asignacion)
    return a_dict(asignaciones.eliminar(id_asignacion))


@app.get("/estaciones/{codigo}/vias-libres", tags=["asignaciones"])
def libres(codigo: str, llegada: datetime, minutos: int = 5, total: int = VIAS_POR_DEFECTO, _: UsuarioToken = Depends(usuario_actual),
           asignaciones: AsignacionesService = Depends(get_servicio)):
    return {"estacion": codigo, "libres": asignaciones.vias_libres(codigo, llegada.replace(tzinfo=None), max(MINUTOS_MINIMOS, min(minutos, MINUTOS_MAXIMOS)), max(1, min(total, 40)))}
