import logging
import os
import threading
import time
from pathlib import Path
from typing import Literal, Optional

from fastapi import Depends, HTTPException
from pydantic import BaseModel, Field

from comun.aplicacion import crear_aplicacion
from comun.seguridad import UsuarioToken, solo_supervisor, usuario_actual
from trenes.services.clientes import ClientesTrenes
from trenes.services.fuentes import LectorFuentes
from trenes.services.trenes_service import TrenesService

log = logging.getLogger("ccfe.trenes")
app = crear_aplicacion("Trenes", "Posición, estado y retrasos de los trenes de Renfe en tiempo real (AV, LD, MD y Cercanías).")

MODO = os.getenv("TRENES_FUENTES", "directo")
CARPETA = Path(os.getenv("TRENES_CARPETA_GRABADA", "muestras/ultima"))
INTERVALO = int(os.getenv("TRENES_INTERVALO", "15"))

clientes = ClientesTrenes()
servicio = TrenesService(LectorFuentes(MODO, CARPETA), clientes)
_actualizando = threading.Lock()


def get_servicio() -> TrenesService:
    return servicio


def actualizar(trenes: TrenesService) -> None:
    if not _actualizando.acquire(blocking=False):
        return
    try:
        trenes.actualizar()
    except Exception:
        log.exception("Fallo al actualizar los trenes")
    finally:
        _actualizando.release()


def bucle() -> None:
    while True:
        actualizar(servicio)
        time.sleep(INTERVALO)


if os.getenv("TRENES_AUTOARRANQUE", "1") == "1":
    threading.Thread(target=bucle, daemon=True).start()


@app.get("/trenes", tags=["trenes"])
def lista(
    categoria: Optional[Literal["av", "ld", "md", "cercanias"]] = None,
    estado: Optional[Literal["en_marcha", "parado_estacion", "parado_via", "sin_senal"]] = None,
    q: Optional[str] = None,
    retraso_min: Optional[int] = None,
    _: UsuarioToken = Depends(usuario_actual),
    trenes: TrenesService = Depends(get_servicio),
):
    return trenes.listar(categoria, estado, q, retraso_min)


@app.get("/trenes/{id_tren}", tags=["trenes"])
def ficha(id_tren: str, _: UsuarioToken = Depends(usuario_actual), trenes: TrenesService = Depends(get_servicio)):
    datos = trenes.detalle(id_tren)
    if datos is None:
        raise HTTPException(404, "Ese tren ya no está en circulación")
    return datos


@app.get("/estadisticas", tags=["operación"])
def estadisticas(_: UsuarioToken = Depends(usuario_actual), trenes: TrenesService = Depends(get_servicio)):
    return trenes.estadisticas()


class Geometria(BaseModel):
    estaciones: list[str] = []
    tramo: list[list[float]] = []
    radio_m: int = Field(default=1500, ge=100, le=50000)


@app.post("/afectados", tags=["trenes"])
def afectados(geometria: Geometria, _: UsuarioToken = Depends(usuario_actual), trenes: TrenesService = Depends(get_servicio)):
    return trenes.afectados(geometria.estaciones, geometria.tramo, geometria.radio_m)


@app.get("/publico", tags=["público"])
def publico(trenes: TrenesService = Depends(get_servicio)):
    return trenes.publico()


@app.get("/fuentes", tags=["operación"])
def fuentes(_: UsuarioToken = Depends(usuario_actual), trenes: TrenesService = Depends(get_servicio)):
    return {"modo": trenes.lector.modo, "intervalo_s": INTERVALO, "ciclos": trenes.ciclos,
            "actualizado": trenes.actualizado_en.isoformat(timespec="seconds") if trenes.actualizado_en else None,
            "fuentes": trenes.lector.resumen()}


@app.get("/avisos", tags=["operación"])
def avisos(_: UsuarioToken = Depends(usuario_actual), trenes: TrenesService = Depends(get_servicio)):
    return trenes.avisos


@app.get("/estaciones/{codigo}/paso", tags=["trenes"])
def paso(codigo: str, _: UsuarioToken = Depends(usuario_actual), trenes: TrenesService = Depends(get_servicio)):
    return trenes.paso_por_estacion(codigo)


@app.post("/actualizar", tags=["operación"])
def forzar(_: UsuarioToken = Depends(solo_supervisor), trenes: TrenesService = Depends(get_servicio)):
    actualizar(trenes)
    return trenes.estadisticas()
