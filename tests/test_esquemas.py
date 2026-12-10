"""Prueba de que cada API publica sus esquemas en OpenAPI."""

from fastapi.testclient import TestClient

from alertas.main import app as app_alertas
from asignaciones.main import app as app_asignaciones
from incidencias.main import app as app_incidencias
from usuarios.main import app as app_usuarios


def test_cada_api_publica_sus_esquemas_de_entrada_y_salida():
    """Cada servicio expone en /openapi.json sus esquemas de entrada y salida."""
    esperados = {
        app_incidencias: {"IncidenciaCreate", "IncidenciaUpdate", "IncidenciaRead", "EstadoUpdate"},
        app_asignaciones: {"AsignacionCreate", "AsignacionUpdate", "AsignacionRead", "ViasLibresRead"},
        app_alertas: {"AlertaCreate", "AlertaRead", "AvisoIn"},
        app_usuarios: {"UsuarioCreate", "UsuarioRead", "Credenciales", "Token"},
    }
    for app, nombres in esperados.items():
        esquemas = TestClient(app).get("/openapi.json").json()["components"]["schemas"]
        assert nombres <= set(esquemas), (app.title, nombres - set(esquemas))
