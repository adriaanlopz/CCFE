"""Descarga de los horarios GTFS de Renfe y lectura de sus tablas CSV."""

import csv
import io
import logging
import time
import zipfile
from pathlib import Path
from typing import Iterator

import httpx

URL_GTFS_LD = "https://ssl.renfe.com/gtransit/Fichero_AV_LD/google_transit.zip"
URL_GTFS_CERCANIAS = "https://ssl.renfe.com/ftransit/Fichero_CER_FOMENTO/fomento_transit.zip"
AGENTE = "CCFE/0.1 (proyecto educativo)"
HORAS_VALIDEZ = 24

log = logging.getLogger("ccfe.red")


def descargar(url: str, destino: Path, horas_validez: int = HORAS_VALIDEZ) -> Path:
    """Descarga un fichero si no hay copia reciente; si falla, usa la copia anterior."""
    if destino.exists() and time.time() - destino.stat().st_mtime < horas_validez * 3600:
        return destino
    destino.parent.mkdir(parents=True, exist_ok=True)
    temporal = destino.with_suffix(".descargando")
    try:
        with httpx.stream("GET", url, headers={"User-Agent": AGENTE}, timeout=120, follow_redirects=True) as respuesta:
            respuesta.raise_for_status()
            with open(temporal, "wb") as fichero:
                for trozo in respuesta.iter_bytes():
                    fichero.write(trozo)
        temporal.replace(destino)
    except (httpx.HTTPError, OSError) as error:
        temporal.unlink(missing_ok=True)
        if destino.exists():
            log.warning("No se pudo actualizar %s (%s): uso la copia anterior", url, error)
            return destino
        raise
    return destino


def leer_tabla(ruta_zip: Path, nombre: str) -> Iterator[dict]:
    """Lee una tabla CSV de dentro del zip GTFS y devuelve sus filas como diccionarios."""
    with zipfile.ZipFile(ruta_zip) as archivo:
        if nombre not in archivo.namelist():
            return
        crudo = archivo.read(nombre)
    try:
        texto = crudo.decode("utf-8-sig")
    except UnicodeDecodeError:
        texto = crudo.decode("latin-1")
    for fila in csv.DictReader(io.StringIO(texto)):
        yield {(clave or "").strip(): (valor or "").strip() for clave, valor in fila.items()}
