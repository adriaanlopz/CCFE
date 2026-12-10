"""Lectura de las cinco fuentes de Renfe, en directo o desde una muestra grabada."""

import json
import logging
import time
from collections import deque
from datetime import datetime
from pathlib import Path
from typing import Deque, Dict, Optional

import httpx

AGENTE = "CCFE/0.1 (proyecto educativo)"
HISTORIAL_LECTURAS = 40
URLS = {
    "flota": "https://tiempo-real.largorecorrido.renfe.com/renfe-visor/flotaLD.json",
    "recorridos": "https://tiempo-real.largorecorrido.renfe.com/renfe-visor/trenesConEstacionesLD.json",
    "posiciones": "https://gtfsrt.renfe.com/vehicle_positions.json",
    "retrasos": "https://gtfsrt.renfe.com/trip_updates.json",
    "avisos": "https://gtfsrt.renfe.com/alerts.json",
}
FICHEROS = {
    "flota": "flotaLD.json",
    "recorridos": "trenesConEstacionesLD.json",
    "posiciones": "vehicle_positions.json",
    "retrasos": "trip_updates.json",
    "avisos": "alerts.json",
}

log = logging.getLogger("ccfe.fuentes")


class EstadoFuente:
    """Estado de lectura de una fuente de Renfe."""

    def __init__(self, nombre: str, origen: str) -> None:
        """Crea el estado de una fuente sin lecturas todavía."""
        self.nombre: str = nombre
        self.origen: str = origen
        self.ultimo_ok: Optional[datetime] = None
        self.ultimo_error: Optional[str] = None
        self.error_en: Optional[datetime] = None
        self.elementos: int = 0
        self.ultima_lectura_ok: bool = False
        self.ultimo_ms: Optional[int] = None
        self.historial: Deque[dict] = deque(maxlen=HISTORIAL_LECTURAS)

    @property
    def disponible(self) -> bool:
        """Indica si la última lectura fue correcta."""
        return self.ultima_lectura_ok

    def a_dict(self) -> dict:
        """Devuelve el estado de la fuente como diccionario."""
        return {
            "nombre": self.nombre, "origen": self.origen, "disponible": self.disponible, "elementos": self.elementos,
            "ultimo_ok": self.ultimo_ok.isoformat(timespec="seconds") if self.ultimo_ok else None,
            "ultimo_error": self.ultimo_error, "ultimo_ms": self.ultimo_ms, "historial": list(self.historial),
        }

    def anotar(self, correcta: bool, milisegundos: int, elementos: int) -> None:
        """Apunta el resultado de una lectura en el historial."""
        self.ultima_lectura_ok = correcta
        self.ultimo_ms = milisegundos
        self.historial.append({"momento": datetime.now().isoformat(timespec="seconds"), "ok": correcta,
                               "ms": milisegundos, "elementos": elementos})


class LectorFuentes:
    """Lee las fuentes de Renfe en directo o desde una muestra grabada."""

    def __init__(self, modo: str = "directo", carpeta: Optional[Path] = None, http=httpx) -> None:
        """Prepara el lector en modo directo o grabado; ValueError si el modo no existe."""
        if modo not in ("directo", "grabado"):
            raise ValueError(f"Modo de fuentes desconocido: {modo}")
        self.modo: str = modo
        self.carpeta: Optional[Path] = carpeta
        self.http = http
        self.estados: Dict[str, EstadoFuente] = {
            nombre: EstadoFuente(nombre, URLS[nombre] if modo == "directo" else str((carpeta or Path(".")) / FICHEROS[nombre]))
            for nombre in URLS
        }

    def leer(self, nombre: str) -> dict:
        """Lee una fuente, apunta si fue bien y devuelve su JSON; si falla, lanza el error."""
        estado = self.estados[nombre]
        inicio = time.perf_counter()
        try:
            if self.modo == "grabado":
                datos = json.loads((self.carpeta / FICHEROS[nombre]).read_text(encoding="utf-8"))
            else:
                respuesta = self.http.get(URLS[nombre], headers={"User-Agent": AGENTE}, timeout=15)
                respuesta.raise_for_status()
                datos = respuesta.json()
        except Exception as error:
            estado.ultimo_error = f"{type(error).__name__}: {error}"[:200]
            estado.error_en = datetime.now()
            estado.anotar(False, round((time.perf_counter() - inicio) * 1000), 0)
            log.warning("Fuente %s no disponible: %s", nombre, estado.ultimo_error)
            raise
        estado.ultimo_ok = datetime.now()
        estado.elementos = len(datos.get("trenes", datos.get("entity", [])))
        estado.anotar(True, round((time.perf_counter() - inicio) * 1000), estado.elementos)
        return datos

    def resumen(self) -> list[dict]:
        """Devuelve el estado de todas las fuentes."""
        return [estado.a_dict() for estado in self.estados.values()]
