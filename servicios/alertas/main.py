from typing import Optional

from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field

from alertas.models.alerta import Alerta, NivelAlerta
from alertas.services.alertas_service import AlertasService
from comun.aplicacion import crear_aplicacion
from comun.seguridad import UsuarioToken, supervisor_o_servicio, usuario_actual

app = crear_aplicacion("Alertas", "Alertas del centro de control y avisos oficiales de Renfe.")

servicio = AlertasService()


def get_servicio() -> AlertasService:
    return servicio


class AlertaCreate(BaseModel):
    tipo: str = Field(default="manual", max_length=30)
    nivel: NivelAlerta = NivelAlerta.INFO
    titulo: str = Field(min_length=1, max_length=200)
    mensaje: str = Field(default="", max_length=1000)
    tren_id: Optional[str] = None
    numero: Optional[str] = None


class AvisoIn(BaseModel):
    id: str
    texto: str = ""
    lineas: list[str] = []
    inicio: Optional[str] = None
    fin: Optional[str] = None


def a_dict(alerta: Alerta) -> dict:
    datos = {
        "id": alerta.id, "tipo": alerta.tipo, "nivel": alerta.nivel.value, "titulo": alerta.titulo, "mensaje": alerta.mensaje,
        "fecha": alerta.fecha.isoformat(timespec="seconds"), "leida": alerta.leida, "leida_por": alerta.leida_por,
    }
    for campo in ("tren_id", "numero", "lineas", "inicio", "fin", "id_renfe"):
        if hasattr(alerta, campo):
            datos[campo] = getattr(alerta, campo)
    return datos


@app.post("/alertas", status_code=201, tags=["alertas"])
def alta(datos: AlertaCreate, _: UsuarioToken = Depends(supervisor_o_servicio), alertas: AlertasService = Depends(get_servicio)):
    return a_dict(alertas.crear(datos.tipo, datos.nivel, datos.titulo, datos.mensaje, datos.tren_id, datos.numero))


@app.get("/alertas", tags=["alertas"])
def lista(
    tipo: Optional[str] = None,
    nivel: Optional[NivelAlerta] = None,
    solo_sin_leer: bool = False,
    limite: int = 100,
    _: UsuarioToken = Depends(usuario_actual),
    alertas: AlertasService = Depends(get_servicio),
):
    return [a_dict(a) for a in alertas.listar(tipo, nivel, solo_sin_leer, min(limite, 500))]


@app.get("/alertas/resumen", tags=["alertas"])
def resumen(_: UsuarioToken = Depends(usuario_actual), alertas: AlertasService = Depends(get_servicio)):
    return alertas.resumen()


@app.patch("/alertas/leidas", tags=["alertas"])
def leer_todas(usuario: UsuarioToken = Depends(usuario_actual), alertas: AlertasService = Depends(get_servicio)):
    return {"marcadas": alertas.marcar_todas(usuario.nombre)}


@app.patch("/alertas/{id_alerta}/leida", tags=["alertas"])
def leer(id_alerta: str, usuario: UsuarioToken = Depends(usuario_actual), alertas: AlertasService = Depends(get_servicio)):
    try:
        return a_dict(alertas.marcar_leida(id_alerta, usuario.nombre))
    except KeyError:
        raise HTTPException(404, "Alerta no encontrada")


@app.put("/avisos-renfe", tags=["avisos"])
def sincronizar(avisos: list[AvisoIn], _: UsuarioToken = Depends(supervisor_o_servicio), alertas: AlertasService = Depends(get_servicio)):
    return alertas.sincronizar_avisos([a.model_dump() for a in avisos])


@app.get("/avisos-renfe", tags=["avisos"])
def lista_avisos(linea: Optional[str] = None, _: UsuarioToken = Depends(usuario_actual), alertas: AlertasService = Depends(get_servicio)):
    return [a_dict(a) for a in alertas.listar_avisos(linea)]
