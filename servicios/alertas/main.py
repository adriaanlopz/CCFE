"""API REST del servicio de alertas y de los avisos oficiales de Renfe."""

from typing import Optional

from fastapi import Depends, HTTPException

from alertas.models.alerta import Alerta, NivelAlerta
from alertas.schemas.alerta import AlertaCreate, AlertaRead, AvisoIn
from alertas.services.alertas_service import AlertasService
from comun.aplicacion import crear_aplicacion
from comun.seguridad import UsuarioToken, supervisor_o_servicio, usuario_actual

app = crear_aplicacion("Alertas", "Alertas del centro de control y avisos oficiales de Renfe.")

servicio = AlertasService()


def get_servicio() -> AlertasService:
    """Devuelve la instancia única del servicio; se inyecta con Depends."""
    return servicio


def a_dict(alerta: Alerta) -> dict:
    """Convierte una alerta o un aviso en diccionario para la respuesta, con los campos que tenga."""
    datos = {
        "id": alerta.id, "tipo": alerta.tipo, "nivel": alerta.nivel.value, "titulo": alerta.titulo, "mensaje": alerta.mensaje,
        "fecha": alerta.fecha.isoformat(timespec="seconds"), "leida": alerta.leida, "leida_por": alerta.leida_por,
    }
    for campo in ("tren_id", "numero", "lineas", "inicio", "fin", "id_renfe"):
        if hasattr(alerta, campo):
            datos[campo] = getattr(alerta, campo)
    return datos


@app.post("/alertas", status_code=201, response_model=AlertaRead, response_model_exclude_none=True, tags=["alertas"])
def alta(datos: AlertaCreate, _: UsuarioToken = Depends(supervisor_o_servicio), alertas: AlertasService = Depends(get_servicio)):
    """Crea una alerta (solo supervisor u otro servicio)."""
    return a_dict(alertas.crear(datos.tipo, datos.nivel, datos.titulo, datos.mensaje, datos.tren_id, datos.numero))


@app.get("/alertas", response_model=list[AlertaRead], response_model_exclude_none=True, tags=["alertas"])
def lista(
    tipo: Optional[str] = None,
    nivel: Optional[NivelAlerta] = None,
    solo_sin_leer: bool = False,
    limite: int = 100,
    _: UsuarioToken = Depends(usuario_actual),
    alertas: AlertasService = Depends(get_servicio),
):
    """Lista las alertas con filtros por tipo, nivel y sin leer."""
    return [a_dict(a) for a in alertas.listar(tipo, nivel, solo_sin_leer, min(limite, 500))]


@app.get("/alertas/resumen", tags=["alertas"])
def resumen(_: UsuarioToken = Depends(usuario_actual), alertas: AlertasService = Depends(get_servicio)):
    """Devuelve los contadores de alertas: total, sin leer, urgentes y por nivel."""
    return alertas.resumen()


@app.patch("/alertas/leidas", tags=["alertas"])
def leer_todas(usuario: UsuarioToken = Depends(usuario_actual), alertas: AlertasService = Depends(get_servicio)):
    """Marca como leídas todas las alertas pendientes."""
    return {"marcadas": alertas.marcar_todas(usuario.nombre)}


@app.patch("/alertas/{id_alerta}/leida", response_model=AlertaRead, response_model_exclude_none=True, tags=["alertas"])
def leer(id_alerta: str, usuario: UsuarioToken = Depends(usuario_actual), alertas: AlertasService = Depends(get_servicio)):
    """Marca una alerta como leída por el usuario del token."""
    try:
        return a_dict(alertas.marcar_leida(id_alerta, usuario.nombre))
    except KeyError:
        raise HTTPException(404, "Alerta no encontrada")


@app.put("/avisos-renfe", tags=["avisos"])
def sincronizar(avisos: list[AvisoIn], _: UsuarioToken = Depends(supervisor_o_servicio), alertas: AlertasService = Depends(get_servicio)):
    """Sustituye los avisos de Renfe por los recibidos; lo llama el servicio de trenes."""
    return alertas.sincronizar_avisos([a.model_dump() for a in avisos])


@app.get("/avisos-renfe", response_model=list[AlertaRead], response_model_exclude_none=True, tags=["avisos"])
def lista_avisos(linea: Optional[str] = None, _: UsuarioToken = Depends(usuario_actual), alertas: AlertasService = Depends(get_servicio)):
    """Lista los avisos oficiales de Renfe, de todas las líneas o de una."""
    return [a_dict(a) for a in alertas.listar_avisos(linea)]
