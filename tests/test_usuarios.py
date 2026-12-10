"""Pruebas del servicio de usuarios: cuentas del equipo, invitado y permisos."""

import pytest
from fastapi.testclient import TestClient

from usuarios.main import app, get_servicio
from usuarios.services.usuarios_service import UsuariosService


@pytest.fixture
def http():
    """Cliente de pruebas de la API de usuarios con las cuentas de demostración."""
    servicio = UsuariosService(con_datos_demo=True)
    app.dependency_overrides[get_servicio] = lambda: servicio
    with TestClient(app) as cliente:
        yield cliente
    app.dependency_overrides.clear()


def test_cada_miembro_tiene_los_cuatro_perfiles(http):
    """Cada miembro del equipo entra con sus cuatro perfiles y una clave mala da 401."""
    for usuario in ("adrian", "carlos", "jorge", "david", "eduardo"):
        for perfil in ("supervisor", "operador", "mantenimiento", "consulta"):
            respuesta = http.post("/auth/login", json={"email": f"{usuario}.{perfil}@ccfe.es", "password": "ccfe123"})
            assert respuesta.status_code == 200 and respuesta.json()["rol"] == perfil
    assert http.post("/auth/login", json={"email": "adrian.supervisor@ccfe.es", "password": "mal"}).status_code == 401
    assert http.post("/auth/login", json={"email": "adrian@ccfe.es", "password": "ccfe123"}).status_code == 401


def test_perfil_necesita_token(http):
    """Ver el perfil propio exige token."""
    assert http.get("/usuarios/me").status_code == 401


def test_invitado_entra_sin_credenciales_como_consulta(http):
    """El invitado entra sin credenciales con el perfil de consulta."""
    respuesta = http.post("/auth/invitado")
    assert respuesta.status_code == 200
    datos = respuesta.json()
    assert datos["rol"] == "consulta" and datos["nombre"] == "Invitado"
    perfil = http.get("/usuarios/me", headers={"Authorization": f"Bearer {datos['access_token']}"})
    assert perfil.status_code == 200 and perfil.json()["email"] == "invitado@ccfe.es"


def test_invitado_no_puede_gestionar_usuarios(http):
    """El invitado no puede ver la lista de usuarios."""
    token = http.post("/auth/invitado").json()["access_token"]
    assert http.get("/usuarios", headers={"Authorization": f"Bearer {token}"}).status_code == 403


def test_invitado_no_tiene_contrasena_conocida(http):
    """Nadie puede entrar como invitado con contraseña."""
    for clave in ("ccfe123", "", "invitado"):
        assert http.post("/auth/login", json={"email": "invitado@ccfe.es", "password": clave or "x"}).status_code == 401


def test_supervisor_puede_desactivar_al_invitado(http):
    """Si se desactiva la cuenta de invitado, el botón deja de funcionar."""
    servicio = app.dependency_overrides[get_servicio]()
    servicio.desactivar(servicio.invitado().id)
    assert http.post("/auth/invitado").status_code == 403


def test_invitado_desactivado_por_variable_de_entorno(http, monkeypatch):
    """Con INVITADO=0 el acceso de invitado queda desactivado."""
    monkeypatch.setenv("INVITADO", "0")
    assert http.post("/auth/invitado").status_code == 403
