"""Pruebas de integración: varios servicios conectados entre sí con clientes de prueba."""

from datetime import datetime

import pytest
from fastapi.testclient import TestClient

import alertas.main as alertas
import incidencias.main as incidencias
import red.main as red
import trenes.main as trenes
from conftest import FIXTURES
from trenes.services.fuentes import LectorFuentes
from trenes.services.trenes_service import TrenesService


@pytest.fixture
def sistema():
    """Conecta trenes, red, alertas e incidencias en memoria y lo deshace al terminar."""
    red.servicio.cargar(FIXTURES / "gtfs_ld_muestra.zip", FIXTURES / "gtfs_cercanias_muestra.zip")
    clientes = trenes.clientes
    servicio = TrenesService(LectorFuentes("grabado", FIXTURES), clientes)
    trenes.app.dependency_overrides[trenes.get_servicio] = lambda: servicio
    otros = incidencias.servicio.clientes
    conexiones = [(clientes.red, red.app), (clientes.alertas, alertas.app), (clientes.incidencias, incidencias.app),
                  (otros.red, red.app), (otros.alertas, alertas.app), (otros.trenes, trenes.app)]
    originales = [(c, c.http, c.url_base) for c, _ in conexiones]
    for cliente, aplicacion in conexiones:
        cliente.http, cliente.url_base = TestClient(aplicacion), "http://testserver"
    yield servicio
    for cliente, http, url in originales:
        cliente.http, cliente.url_base = http, url
    trenes.app.dependency_overrides.clear()
    incidencias.servicio.incidencias.clear()


def test_trenes_red_y_alertas_juntos(sistema, operador):
    """El servicio de trenes resuelve nombres con red y deja alertas y avisos en alertas."""
    sistema.actualizar(datetime(2030, 3, 1, 12, 0))
    alvia = sistema.a_dict(sistema.trenes["ld-04167"])
    assert alvia["origen"] == "Madrid-Chamartín-Clara Campoamor" and alvia["estacion_siguiente"] == "San Sebastián-Donostia"
    c3 = sistema.a_dict(sistema.trenes["cer-22358"])
    assert c3["linea"] == "C3"
    http = TestClient(alertas.app)
    titulos = [a["titulo"] for a in http.get("/alertas", headers=operador).json()]
    assert "Monitorización iniciada" in titulos
    assert len(http.get("/avisos-renfe", headers=operador).json()) == 6


def test_incidencia_creada_por_un_operador_llega_a_los_trenes(sistema, operador):
    """Una incidencia nueva marca a los trenes afectados, suma su retraso y crea su alerta."""
    sistema.actualizar(datetime(2030, 3, 1, 12, 0))
    http = TestClient(incidencias.app)
    creada = http.post("/incidencias", json={"tipo": "via_unica", "gravedad": "moderada", "titulo": "Vía única por obras",
                                              "desde": "11511", "hasta": "11600"}, headers=operador).json()
    assert creada["tramo"] == "San Sebastián-Donostia - Irun"
    afectados = http.get(f"/incidencias/{creada['id']}/afectados", headers=operador).json()
    assert "ld-04167" in {a["id"] for a in afectados}
    sistema.actualizar(datetime(2030, 3, 1, 12, 0, 20))
    alvia = sistema.a_dict(sistema.trenes["ld-04167"])
    assert alvia["incidencias"][0]["titulo"] == "Vía única por obras" and alvia["retraso_previsto"] == alvia["retraso_min"] + 25
    titulos = [a["titulo"] for a in TestClient(alertas.app).get("/alertas", headers=operador).json()]
    assert "Nueva incidencia: Vía única por obras" in titulos
