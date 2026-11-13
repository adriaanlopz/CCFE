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


def test_login_de_adrian_y_roles(http):
    operador = http.post("/auth/login", json={"email": "adrian.operador@trenops.es", "password": "operador123"})
    supervisor = http.post("/auth/login", json={"email": "adrian.supervisor@trenops.es", "password": "supervisor123"})
    assert (operador.json()["rol"], supervisor.json()["rol"]) == ("operador", "supervisor")
    assert http.post("/auth/login", json={"email": "adrian.operador@trenops.es", "password": "mal"}).status_code == 401


def test_perfil_necesita_token(http):
    assert http.get("/usuarios/me").status_code == 401
