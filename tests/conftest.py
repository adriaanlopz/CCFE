"""Configuración común de las pruebas: rutas de importación y cabeceras con tokens de cada perfil."""

import os
from pathlib import Path

os.environ["RED_AUTOCARGA"] = "0"
os.environ["TRENES_AUTOARRANQUE"] = "0"

import pytest

from comun.seguridad import crear_token, token_servicio

FIXTURES = Path(__file__).parent / "fixtures"


def cabeceras(rol: str = "operador", minutos: int = 30) -> dict:
    """Devuelve la cabecera Authorization con un token del rol indicado."""
    if rol == "servicio":
        return {"Authorization": f"Bearer {token_servicio('pruebas')}"}
    nombre = "Supervisora de prueba" if rol == "supervisor" else "Operador de prueba"
    return {"Authorization": f"Bearer {crear_token(f'id-{rol}', nombre, rol, minutos)}"}


@pytest.fixture
def operador() -> dict:
    """Cabeceras con un token de operador."""
    return cabeceras("operador")


@pytest.fixture
def supervisor() -> dict:
    """Cabeceras con un token de supervisor."""
    return cabeceras("supervisor")


@pytest.fixture
def servicio_interno() -> dict:
    """Cabeceras con un token de servicio interno."""
    return cabeceras("servicio")
