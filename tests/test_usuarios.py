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


def test_cada_miembro_tiene_los_cuatro_perfiles(http):
    for usuario in ("adrian", "carlos", "jorge", "david", "eduardo"):
        for perfil in ("supervisor", "operador", "mantenimiento", "consulta"):
            respuesta = http.post("/auth/login", json={"email": f"{usuario}.{perfil}@ccfe.es", "password": "ccfe123"})
            assert respuesta.status_code == 200 and respuesta.json()["rol"] == perfil
    assert http.post("/auth/login", json={"email": "adrian.supervisor@ccfe.es", "password": "mal"}).status_code == 401
    assert http.post("/auth/login", json={"email": "adrian@ccfe.es", "password": "ccfe123"}).status_code == 401


def test_perfil_necesita_token(http):
    assert http.get("/usuarios/me").status_code == 401
