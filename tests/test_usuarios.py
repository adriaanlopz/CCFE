import pytest
from fastapi.testclient import TestClient

from usuarios.main import app, get_servicio
from usuarios.services.usuarios_service import UsuariosService


@pytest.fixture
def http():
    servicio = UsuariosService(con_datos_demo=True)
    app.dependency_overrides[get_servicio] = lambda: servicio
    with TestClient(app) as cliente:
        yield cliente
    app.dependency_overrides.clear()


def test_los_cinco_miembros_entran_como_supervisores(http):
    for usuario in ("adrian", "carlos", "jorge", "david", "eduardo"):
        respuesta = http.post("/auth/login", json={"email": f"{usuario}@ccfe.es", "password": "ccfe123"})
        assert respuesta.status_code == 200 and respuesta.json()["rol"] == "supervisor"
    assert http.post("/auth/login", json={"email": "adrian@ccfe.es", "password": "mal"}).status_code == 401


def test_perfil_necesita_token(http):
    assert http.get("/usuarios/me").status_code == 401
