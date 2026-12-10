"""API REST del servicio de trenes: posiciones, estado y retrasos en tiempo real."""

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
    """Devuelve la instancia única del servicio; se inyecta con Depends."""
    return servicio


def actualizar(trenes: TrenesService) -> None:
    """Lee una vez las fuentes de Renfe, sin permitir dos lecturas a la vez."""
    if not _actualizando.acquire(blocking=False):
        return
    try:
        trenes.actualizar()
    except Exception:
        log.exception("Fallo al actualizar los trenes")
    finally:
        _actualizando.release()


def bucle() -> None:
    """Actualiza los trenes cada INTERVALO segundos en un hilo aparte."""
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
    """Lista los trenes con filtros por categoría, estado, texto y retraso mínimo."""
    return trenes.listar(categoria, estado, q, retraso_min)


@app.get("/trenes/{id_tren}", tags=["trenes"])
def ficha(id_tren: str, _: UsuarioToken = Depends(usuario_actual), trenes: TrenesService = Depends(get_servicio)):
    """Devuelve la ficha completa de un tren; 404 si ya no circula."""
    datos = trenes.detalle(id_tren)
    if datos is None:
        raise HTTPException(404, "Ese tren ya no está en circulación")
    return datos


@app.get("/estadisticas", tags=["operación"])
def estadisticas(_: UsuarioToken = Depends(usuario_actual), trenes: TrenesService = Depends(get_servicio)):
    """Devuelve los totales de la red y su evolución reciente."""
    return trenes.estadisticas()


class Geometria(BaseModel):
    """Zona de una incidencia: estaciones, tramo y radio en metros."""
    estaciones: list[str] = []
    tramo: list[list[float]] = []
    radio_m: int = Field(default=1500, ge=100, le=50000)


@app.post("/afectados", tags=["trenes"])
def afectados(geometria: Geometria, _: UsuarioToken = Depends(usuario_actual), trenes: TrenesService = Depends(get_servicio)):
    """Devuelve los trenes que están en la zona dada o van a pasar por ella."""
    return trenes.afectados(geometria.estaciones, geometria.tramo, geometria.radio_m)


@app.get("/publico", tags=["público"])
def publico(trenes: TrenesService = Depends(get_servicio)):
    """Devuelve los datos del mapa público, sin necesidad de token."""
    return trenes.publico()


@app.get("/fuentes", tags=["operación"])
def fuentes(_: UsuarioToken = Depends(usuario_actual), trenes: TrenesService = Depends(get_servicio)):
    """Devuelve el modo de lectura y el estado de cada fuente de Renfe."""
    return {"modo": trenes.lector.modo, "intervalo_s": INTERVALO, "ciclos": trenes.ciclos,
            "actualizado": trenes.actualizado_en.isoformat(timespec="seconds") if trenes.actualizado_en else None,
            "fuentes": trenes.lector.resumen()}


@app.get("/avisos", tags=["operación"])
def avisos(_: UsuarioToken = Depends(usuario_actual), trenes: TrenesService = Depends(get_servicio)):
    """Devuelve los avisos oficiales de Renfe leídos en el último ciclo."""
    return trenes.avisos


@app.get("/estaciones/{codigo}/paso", tags=["trenes"])
def paso(codigo: str, _: UsuarioToken = Depends(usuario_actual), trenes: TrenesService = Depends(get_servicio)):
    """Lista los trenes que aún van a pasar por una estación, con su hora estimada."""
    return trenes.paso_por_estacion(codigo)


@app.post("/actualizar", tags=["operación"])
def forzar(_: UsuarioToken = Depends(solo_supervisor), trenes: TrenesService = Depends(get_servicio)):
    """Fuerza una lectura inmediata de las fuentes (solo supervisor)."""
    actualizar(trenes)
    return trenes.estadisticas()
