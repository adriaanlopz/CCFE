"""API REST del servicio de incidencias: registro, ciclo de vida y trenes afectados."""

from typing import Optional

from fastapi import Depends, HTTPException

from comun.aplicacion import crear_aplicacion
from comun.seguridad import UsuarioToken, puede_registrar, puede_resolver, solo_supervisor, usuario_actual
from incidencias.models.incidencia import TIPOS, EstadoIncidencia, Gravedad, Incidencia
from incidencias.schemas.incidencia import EstadoUpdate, IncidenciaCreate, IncidenciaRead, IncidenciaUpdate
from incidencias.services.incidencias_service import ClientesIncidencias, IncidenciasService

app = crear_aplicacion("Incidencias", "Incidencias que registran los operadores (averías, obras, vía única...) y los trenes a los que afectan.")

servicio = IncidenciasService(ClientesIncidencias())


def get_servicio() -> IncidenciasService:
    """Devuelve la instancia única del servicio; se inyecta con Depends."""
    return servicio


def a_dict(incidencia: Incidencia) -> dict:
    """Convierte una incidencia en diccionario para la respuesta, con su retraso, radio e historial."""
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
    """Devuelve la incidencia o lanza 404 si no existe."""
    try:
        return incidencias.obtener(id_incidencia)
    except KeyError:
        raise HTTPException(404, "Incidencia no encontrada")


@app.get("/tipos", tags=["incidencias"])
def tipos(_: UsuarioToken = Depends(usuario_actual)):
    """Devuelve los tipos de incidencia, las gravedades y los estados posibles."""
    return {"tipos": [{"tipo": clave, "nombre": clase.nombre} for clave, clase in TIPOS.items()],
            "gravedades": [g.value for g in Gravedad], "estados": [e.value for e in EstadoIncidencia]}


@app.post("/incidencias", status_code=201, response_model=IncidenciaRead, tags=["incidencias"])
def alta(datos: IncidenciaCreate, usuario: UsuarioToken = Depends(puede_registrar), incidencias: IncidenciasService = Depends(get_servicio)):
    """Registra una incidencia (operador o supervisor); 422 si la estación no existe."""
    try:
        incidencia = incidencias.crear(datos.tipo, datos.titulo, datos.descripcion, datos.gravedad, datos.desde, datos.hasta,
                                       usuario.nombre, datos.aviso_viajeros)
    except ValueError as error:
        raise HTTPException(422, str(error))
    return a_dict(incidencia)


@app.get("/incidencias", response_model=list[IncidenciaRead], tags=["incidencias"])
def lista(estado: Optional[EstadoIncidencia] = None, activas: bool = False, _: UsuarioToken = Depends(usuario_actual),
          incidencias: IncidenciasService = Depends(get_servicio)):
    """Lista las incidencias, filtradas por estado o solo las activas."""
    return [a_dict(i) for i in incidencias.listar(estado, activas)]


@app.get("/incidencias/resumen", tags=["incidencias"])
def resumen(_: UsuarioToken = Depends(usuario_actual), incidencias: IncidenciasService = Depends(get_servicio)):
    """Devuelve los contadores de incidencias por gravedad y por estado."""
    return incidencias.resumen()


@app.get("/incidencias/{id_incidencia}", response_model=IncidenciaRead, tags=["incidencias"])
def ficha(id_incidencia: str, _: UsuarioToken = Depends(usuario_actual), incidencias: IncidenciasService = Depends(get_servicio)):
    """Devuelve una incidencia por su id."""
    return a_dict(buscar(incidencias, id_incidencia))


@app.patch("/incidencias/{id_incidencia}", response_model=IncidenciaRead, tags=["incidencias"])
def modificar(id_incidencia: str, datos: IncidenciaUpdate, usuario: UsuarioToken = Depends(puede_resolver),
              incidencias: IncidenciasService = Depends(get_servicio)):
    """Cambia título, descripción, gravedad o aviso de una incidencia abierta."""
    buscar(incidencias, id_incidencia)
    try:
        return a_dict(incidencias.modificar(id_incidencia, usuario.nombre, **datos.model_dump(exclude_none=True)))
    except ValueError as error:
        raise HTTPException(409, str(error))


@app.patch("/incidencias/{id_incidencia}/estado", response_model=IncidenciaRead, tags=["incidencias"])
def estado(id_incidencia: str, datos: EstadoUpdate, usuario: UsuarioToken = Depends(puede_resolver),
           incidencias: IncidenciasService = Depends(get_servicio)):
    """Cambia el estado de una incidencia; 409 si ya está resuelta."""
    buscar(incidencias, id_incidencia)
    try:
        return a_dict(incidencias.cambiar_estado(id_incidencia, datos.estado, usuario.nombre))
    except ValueError as error:
        raise HTTPException(409, str(error))


@app.delete("/incidencias/{id_incidencia}", response_model=IncidenciaRead, tags=["incidencias"])
def baja(id_incidencia: str, _: UsuarioToken = Depends(solo_supervisor), incidencias: IncidenciasService = Depends(get_servicio)):
    """Elimina una incidencia (solo supervisor)."""
    buscar(incidencias, id_incidencia)
    return a_dict(incidencias.eliminar(id_incidencia))


@app.get("/incidencias/{id_incidencia}/afectados", tags=["incidencias"])
def afectados(id_incidencia: str, _: UsuarioToken = Depends(usuario_actual), incidencias: IncidenciasService = Depends(get_servicio)):
    """Devuelve los trenes que circulan por la zona de la incidencia."""
    buscar(incidencias, id_incidencia)
    return incidencias.afectados(id_incidencia)
