import logging
import os
import threading
from pathlib import Path
from typing import Literal, Optional

from fastapi import Depends, HTTPException
from pydantic import BaseModel

from comun.aplicacion import crear_aplicacion
from comun.seguridad import UsuarioToken, solo_supervisor, usuario_actual
from red.services.cargador_gtfs import URL_GTFS_CERCANIAS, URL_GTFS_LD, descargar
from red.services.red_service import RedService

log = logging.getLogger("trenops.red")
app = crear_aplicacion("Red", "Estaciones y líneas de la red ferroviaria a partir de los horarios oficiales (GTFS) de Renfe.")

servicio = RedService()
_cargando = threading.Lock()


def get_servicio() -> RedService:
    return servicio


def rutas_gtfs() -> tuple[Path, Path]:
    cache = Path(os.getenv("RED_CACHE", "/datos"))
    ld = os.getenv("RED_GTFS_LD")
    cercanias = os.getenv("RED_GTFS_CERCANIAS")
    ruta_ld = Path(ld) if ld else descargar(URL_GTFS_LD, cache / "gtfs_ld.zip")
    ruta_cer = Path(cercanias) if cercanias else descargar(URL_GTFS_CERCANIAS, cache / "gtfs_cercanias.zip")
    return ruta_ld, ruta_cer


def cargar_red(red: RedService) -> None:
    if not _cargando.acquire(blocking=False):
        return
    try:
        red.cargar(*rutas_gtfs())
        log.info("Red cargada: %s", red.resumen())
    except Exception as error:
        red.errores.append(f"{type(error).__name__}: {error}")
        log.exception("No se pudo cargar la red")
    finally:
        _cargando.release()


if os.getenv("RED_AUTOCARGA", "1") == "1":
    threading.Thread(target=cargar_red, args=(servicio,), daemon=True).start()


class Resolver(BaseModel):
    estaciones: list[str] = []
    viajes: list[str] = []


def a_dict(estacion) -> dict:
    return {"codigo": estacion.codigo, "nombre": estacion.nombre, "lat": estacion.lat, "lon": estacion.lon, "servicios": estacion.servicios}


@app.get("/estado", tags=["red"])
def estado(_: UsuarioToken = Depends(usuario_actual), red: RedService = Depends(get_servicio)):
    return red.resumen()


@app.get("/estaciones", tags=["red"])
def estaciones(servicio: Optional[Literal["ld", "cercanias"]] = None, _: UsuarioToken = Depends(usuario_actual), red: RedService = Depends(get_servicio)):
    return [a_dict(e) for e in red.listar_estaciones(servicio)]


@app.get("/estaciones/buscar", tags=["red"])
def buscar(q: str, _: UsuarioToken = Depends(usuario_actual), red: RedService = Depends(get_servicio)):
    return [a_dict(e) for e in red.buscar(q)]


@app.get("/estaciones/{codigo}", tags=["red"])
def ficha(codigo: str, _: UsuarioToken = Depends(usuario_actual), red: RedService = Depends(get_servicio)):
    estacion = red.estacion(codigo)
    if estacion is None:
        raise HTTPException(404, "Estación no encontrada")
    return a_dict(estacion)


@app.get("/lineas", tags=["red"])
def lineas(_: UsuarioToken = Depends(usuario_actual), red: RedService = Depends(get_servicio)):
    vistas = {}
    for linea in red.lineas.values():
        clave = (linea.nucleo, linea.nombre)
        vistas.setdefault(clave, {"nombre": linea.nombre, "nucleo": linea.nucleo, "color": linea.color, "descripcion": linea.descripcion})
    return sorted(vistas.values(), key=lambda l: (l["nucleo"], l["nombre"]))


@app.get("/mapa", tags=["red"])
def mapa(_: UsuarioToken = Depends(usuario_actual), red: RedService = Depends(get_servicio)):
    return red.mapa


@app.post("/resolver", tags=["red"])
def resolver(datos: Resolver, _: UsuarioToken = Depends(usuario_actual), red: RedService = Depends(get_servicio)):
    return red.resolver(datos.estaciones, datos.viajes)


@app.post("/recargar", status_code=202, tags=["red"])
def recargar(_: UsuarioToken = Depends(solo_supervisor), red: RedService = Depends(get_servicio)):
    threading.Thread(target=cargar_red, args=(red,), daemon=True).start()
    return {"mensaje": "Recargando los horarios de Renfe"}
