"""Graba una muestra de las fuentes de Renfe en muestras/ para el modo grabado."""

import json
import shutil
import sys
from datetime import datetime
from pathlib import Path

import httpx

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "servicios"))

from trenes.services.fuentes import AGENTE, FICHEROS, URLS


def main() -> None:
    """Descarga todas las fuentes, las guarda con la fecha y las copia a muestras/ultima."""
    destino = RAIZ / "muestras" / datetime.now().strftime("%Y-%m-%d_%H%M")
    destino.mkdir(parents=True, exist_ok=True)
    for nombre, url in URLS.items():
        respuesta = httpx.get(url, headers={"User-Agent": AGENTE}, timeout=30)
        respuesta.raise_for_status()
        datos = respuesta.json()
        (destino / FICHEROS[nombre]).write_text(json.dumps(datos, ensure_ascii=False), encoding="utf-8")
        print(f"{nombre}: {len(datos.get('trenes', datos.get('entity', [])))} elementos")
    ultima = RAIZ / "muestras" / "ultima"
    shutil.rmtree(ultima, ignore_errors=True)
    shutil.copytree(destino, ultima)
    print(f"Muestra guardada en {destino} y copiada a {ultima}")


if __name__ == "__main__":
    main()
