import logging
import os

import httpx
from fastapi import HTTPException

log = logging.getLogger("ccfe")
TIEMPO_ESPERA = float(os.getenv("TIEMPO_ESPERA_HTTP", "5"))


class ServicioNoDisponible(Exception):
    """Otro servicio no responde."""
    pass


class ClienteServicio:
    """Cliente HTTP para llamar a otro microservicio con un token."""

    def __init__(self, nombre: str, url_base: str, http=httpx) -> None:
        self.nombre = nombre
        self.url_base = url_base.rstrip("/")
        self.http = http

    def _peticion(self, metodo: str, ruta: str, token: str, **kwargs):
        cabeceras = {"Authorization": f"Bearer {token}"}
        try:
            respuesta = self.http.request(metodo, f"{self.url_base}{ruta}", headers=cabeceras, timeout=TIEMPO_ESPERA, **kwargs)
        except httpx.HTTPError as error:
            log.warning("No se pudo contactar con %s: %s", self.nombre, error)
            raise ServicioNoDisponible(self.nombre) from error
        if respuesta.status_code == 404:
            return None
        if respuesta.status_code >= 400:
            raise HTTPException(respuesta.status_code, f"{self.nombre}: {respuesta.text}")
        return respuesta.json() if respuesta.content else {}

    def get(self, ruta: str, token: str, **kwargs):
        return self._peticion("GET", ruta, token, **kwargs)

    def post(self, ruta: str, token: str, **kwargs):
        return self._peticion("POST", ruta, token, **kwargs)

    def put(self, ruta: str, token: str, **kwargs):
        return self._peticion("PUT", ruta, token, **kwargs)

    def delete(self, ruta: str, token: str, **kwargs):
        return self._peticion("DELETE", ruta, token, **kwargs)


def url_de(servicio: str) -> str:
    return os.getenv(f"{servicio.upper()}_URL", f"http://{servicio}:8000")
