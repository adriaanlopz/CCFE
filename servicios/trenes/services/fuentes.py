import json
import logging
from datetime import datetime
from pathlib import Path
from typing import Dict, Optional

import httpx

AGENTE = "TrenOps/0.1 (proyecto educativo)"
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

log = logging.getLogger("trenops.fuentes")


class EstadoFuente:

    def __init__(self, nombre: str, origen: str) -> None:
        self.nombre: str = nombre
        self.origen: str = origen
        self.ultimo_ok: Optional[datetime] = None
        self.ultimo_error: Optional[str] = None
        self.error_en: Optional[datetime] = None
        self.elementos: int = 0
        self.ultima_lectura_ok: bool = False

    @property
    def disponible(self) -> bool:
        return self.ultima_lectura_ok

    def a_dict(self) -> dict:
        return {
            "nombre": self.nombre, "origen": self.origen, "disponible": self.disponible, "elementos": self.elementos,
            "ultimo_ok": self.ultimo_ok.isoformat(timespec="seconds") if self.ultimo_ok else None,
            "ultimo_error": self.ultimo_error,
        }


class LectorFuentes:

    def __init__(self, modo: str = "directo", carpeta: Optional[Path] = None, http=httpx) -> None:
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
        estado = self.estados[nombre]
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
            estado.ultima_lectura_ok = False
            log.warning("Fuente %s no disponible: %s", nombre, estado.ultimo_error)
            raise
        estado.ultimo_ok = datetime.now()
        estado.ultima_lectura_ok = True
        estado.elementos = len(datos.get("trenes", datos.get("entity", [])))
        return datos

    def resumen(self) -> list[dict]:
        return [estado.a_dict() for estado in self.estados.values()]
