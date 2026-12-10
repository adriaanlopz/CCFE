"""Fábrica de la aplicación FastAPI común a todos los microservicios."""

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse


def crear_aplicacion(titulo: str, descripcion: str) -> FastAPI:
    """Crea la app FastAPI de un servicio con CORS, root_path y las rutas / y /health."""
    app = FastAPI(title=f"CCFE - {titulo}", description=descripcion, version="0.1.0", root_path=os.getenv("ROOT_PATH", ""))
    origenes = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]
    app.add_middleware(CORSMiddleware, allow_origins=origenes, allow_methods=["*"], allow_headers=["*"])

    @app.get("/", include_in_schema=False)
    def inicio():
        """Redirige la raíz a la documentación interactiva de la API."""
        return RedirectResponse(f"{app.root_path}/docs")

    @app.get("/health", tags=["sistema"])
    def estado():
        """Indica que el servicio está vivo; lo usa el healthcheck de Docker."""
        return {"status": "ok", "servicio": titulo.lower()}

    return app
