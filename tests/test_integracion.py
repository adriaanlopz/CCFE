from datetime import datetime

import pytest
from fastapi.testclient import TestClient

import alertas.main as alertas
import red.main as red
import trenes.main as trenes
from conftest import FIXTURES
from trenes.services.fuentes import LectorFuentes
from trenes.services.trenes_service import TrenesService


@pytest.fixture
def sistema():
    red.servicio.cargar(FIXTURES / "gtfs_ld_muestra.zip", FIXTURES / "gtfs_cercanias_muestra.zip")
    clientes = trenes.clientes
    originales = [(c, c.http, c.url_base) for c in (clientes.red, clientes.alertas)]
    clientes.red.http, clientes.red.url_base = TestClient(red.app), "http://testserver"
    clientes.alertas.http, clientes.alertas.url_base = TestClient(alertas.app), "http://testserver"
    yield TrenesService(LectorFuentes("grabado", FIXTURES), clientes)
    for cliente, http, url in originales:
        cliente.http, cliente.url_base = http, url


def test_trenes_red_y_alertas_juntos(sistema, operador):
    sistema.actualizar(datetime(2030, 3, 1, 12, 0))
    alvia = sistema.a_dict(sistema.trenes["ld-04167"])
    assert alvia["origen"] == "Madrid-Chamartín-Clara Campoamor" and alvia["estacion_siguiente"] == "San Sebastián-Donostia"
    c3 = sistema.a_dict(sistema.trenes["cer-22358"])
    assert c3["linea"] == "C3"
    http = TestClient(alertas.app)
    titulos = [a["titulo"] for a in http.get("/alertas", headers=operador).json()]
    assert "Monitorización iniciada" in titulos
    assert len(http.get("/avisos-renfe", headers=operador).json()) == 6
