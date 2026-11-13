import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse


def crear_aplicacion(titulo: str, descripcion: str) -> FastAPI:
    app = FastAPI(title=f"TrenOps - {titulo}", description=descripcion, version="0.1.0", root_path=os.getenv("ROOT_PATH", ""))
    origenes = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]
    app.add_middleware(CORSMiddleware, allow_origins=origenes, allow_methods=["*"], allow_headers=["*"])

    @app.get("/", include_in_schema=False)
    def inicio():
        return RedirectResponse(f"{app.root_path}/docs")

    @app.get("/health", tags=["sistema"])
    def estado():
        return {"status": "ok", "servicio": titulo.lower()}

    return app
