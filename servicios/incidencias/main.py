from typing import Literal, Optional

from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field

from comun.aplicacion import crear_aplicacion
from comun.seguridad import UsuarioToken, puede_registrar, puede_resolver, solo_supervisor, usuario_actual
from incidencias.models.incidencia import TIPOS, EstadoIncidencia, Gravedad, Incidencia
from incidencias.services.incidencias_service import ClientesIncidencias, IncidenciasService

app = crear_aplicacion("Incidencias", "Incidencias que registran los operadores (averías, obras, vía única...) y los trenes a los que afectan.")

servicio = IncidenciasService(ClientesIncidencias())


def get_servicio() -> IncidenciasService:
    return servicio


class IncidenciaCreate(BaseModel):
    tipo: Literal["averia", "obras", "via_unica", "meteorologia", "otra"]
    gravedad: Gravedad = Gravedad.MODERADA
    titulo: str = Field(min_length=3, max_length=120)
    descripcion: str = Field(default="", max_length=1000)
    desde: str = Field(min_length=1, max_length=20)
    hasta: Optional[str] = Field(default=None, max_length=20)
    aviso_viajeros: str = Field(default="", max_length=300)


class IncidenciaUpdate(BaseModel):
    titulo: Optional[str] = Field(default=None, min_length=3, max_length=120)
    descripcion: Optional[str] = Field(default=None, max_length=1000)
    gravedad: Optional[Gravedad] = None
    aviso_viajeros: Optional[str] = Field(default=None, max_length=300)


class EstadoUpdate(BaseModel):
    estado: EstadoIncidencia


def a_dict(incidencia: Incidencia) -> dict:
    return {
        "id": incidencia.id, "tipo": incidencia.tipo, "tipo_texto": incidencia.nombre, "titulo": incidencia.titulo,
        "descripcion": incidencia.descripcion, "gravedad": incidencia.gravedad.value, "estado": incidencia.estado.value,
        "activa": incidencia.activa, "desde": incidencia.desde.a_dict(), "hasta": incidencia.hasta.a_dict() if incidencia.hasta else None,
        "tramo": incidencia.tramo(), "aviso_viajeros": incidencia.aviso_viajeros, "retraso_estimado": incidencia.retraso_estimado(),
        "corta_la_via": incidencia.corta_la_via(), "radio_m": incidencia.radio_m(), "creada_por": incidencia.creada_por,
        "creada_en": incidencia.creada_en.isoformat(timespec="seconds"), "actualizada_en": incidencia.actualizada_en.isoformat(timespec="seconds"),
        "resuelta_en": incidencia.resuelta_en.isoformat(timespec="seconds") if incidencia.resuelta_en else None,
        "historial": [c.a_dict() for c in incidencia.historial],
    }


def buscar(incidencias: IncidenciasService, id_incidencia: str) -> Incidencia:
    try:
        return incidencias.obtener(id_incidencia)
    except KeyError:
        raise HTTPException(404, "Incidencia no encontrada")


@app.get("/tipos", tags=["incidencias"])
def tipos(_: UsuarioToken = Depends(usuario_actual)):
    return {"tipos": [{"tipo": clave, "nombre": clase.nombre} for clave, clase in TIPOS.items()],
            "gravedades": [g.value for g in Gravedad], "estados": [e.value for e in EstadoIncidencia]}


@app.post("/incidencias", status_code=201, tags=["incidencias"])
def alta(datos: IncidenciaCreate, usuario: UsuarioToken = Depends(puede_registrar), incidencias: IncidenciasService = Depends(get_servicio)):
    try:
        incidencia = incidencias.crear(datos.tipo, datos.titulo, datos.descripcion, datos.gravedad, datos.desde, datos.hasta,
                                       usuario.nombre, datos.aviso_viajeros)
    except ValueError as error:
        raise HTTPException(422, str(error))
    return a_dict(incidencia)


@app.get("/incidencias", tags=["incidencias"])
def lista(estado: Optional[EstadoIncidencia] = None, activas: bool = False, _: UsuarioToken = Depends(usuario_actual),
          incidencias: IncidenciasService = Depends(get_servicio)):
    return [a_dict(i) for i in incidencias.listar(estado, activas)]


@app.get("/incidencias/resumen", tags=["incidencias"])
def resumen(_: UsuarioToken = Depends(usuario_actual), incidencias: IncidenciasService = Depends(get_servicio)):
    return incidencias.resumen()


@app.get("/incidencias/{id_incidencia}", tags=["incidencias"])
def ficha(id_incidencia: str, _: UsuarioToken = Depends(usuario_actual), incidencias: IncidenciasService = Depends(get_servicio)):
    return a_dict(buscar(incidencias, id_incidencia))


@app.patch("/incidencias/{id_incidencia}", tags=["incidencias"])
def modificar(id_incidencia: str, datos: IncidenciaUpdate, usuario: UsuarioToken = Depends(puede_resolver),
              incidencias: IncidenciasService = Depends(get_servicio)):
    buscar(incidencias, id_incidencia)
    try:
        return a_dict(incidencias.modificar(id_incidencia, usuario.nombre, **datos.model_dump(exclude_none=True)))
    except ValueError as error:
        raise HTTPException(409, str(error))


@app.patch("/incidencias/{id_incidencia}/estado", tags=["incidencias"])
def estado(id_incidencia: str, datos: EstadoUpdate, usuario: UsuarioToken = Depends(puede_resolver),
           incidencias: IncidenciasService = Depends(get_servicio)):
    buscar(incidencias, id_incidencia)
    try:
        return a_dict(incidencias.cambiar_estado(id_incidencia, datos.estado, usuario.nombre))
    except ValueError as error:
        raise HTTPException(409, str(error))


@app.delete("/incidencias/{id_incidencia}", tags=["incidencias"])
def baja(id_incidencia: str, _: UsuarioToken = Depends(solo_supervisor), incidencias: IncidenciasService = Depends(get_servicio)):
    buscar(incidencias, id_incidencia)
    return a_dict(incidencias.eliminar(id_incidencia))


@app.get("/incidencias/{id_incidencia}/afectados", tags=["incidencias"])
def afectados(id_incidencia: str, _: UsuarioToken = Depends(usuario_actual), incidencias: IncidenciasService = Depends(get_servicio)):
    buscar(incidencias, id_incidencia)
    return incidencias.afectados(id_incidencia)
