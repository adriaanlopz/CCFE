import os
from pathlib import Path

os.environ["RED_AUTOCARGA"] = "0"
os.environ["TRENES_AUTOARRANQUE"] = "0"

import pytest

from comun.seguridad import crear_token, token_servicio

FIXTURES = Path(__file__).parent / "fixtures"


def cabeceras(rol: str = "operador", minutos: int = 30) -> dict:
    if rol == "servicio":
        return {"Authorization": f"Bearer {token_servicio('pruebas')}"}
    nombre = "Supervisora de prueba" if rol == "supervisor" else "Operador de prueba"
    return {"Authorization": f"Bearer {crear_token(f'id-{rol}', nombre, rol, minutos)}"}


@pytest.fixture
def operador() -> dict:
    return cabeceras("operador")


@pytest.fixture
def supervisor() -> dict:
    return cabeceras("supervisor")


@pytest.fixture
def servicio_interno() -> dict:
    return cabeceras("servicio")
