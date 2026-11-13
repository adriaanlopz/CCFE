import pytest
from fastapi.testclient import TestClient

from conftest import FIXTURES
from red.main import app, get_servicio
from red.services.red_service import RedService


@pytest.fixture
def red():
    servicio = RedService()
    servicio.cargar(FIXTURES / "gtfs_ld_muestra.zip", FIXTURES / "gtfs_cercanias_muestra.zip")
    return servicio


@pytest.fixture
def http(red):
    app.dependency_overrides[get_servicio] = lambda: red
    with TestClient(app) as cliente:
        yield cliente
    app.dependency_overrides.clear()


def test_carga_estaciones_y_lineas(red):
    assert red.cargada
    assert red.estacion("17000").nombre == "Madrid-Chamartín-Clara Campoamor"
    assert red.estacion("15211").nombre == "Oviedo"
    assert red.lineas["20T0006C3"].nombre == "C3"
    assert red.lineas["20T0006C3"].color.startswith("#")
    assert red.viaje("2017S22358C3").linea.nombre == "C3"


def test_estacion_con_los_dos_servicios(red):
    chamartin = red.estacion("17000")
    assert chamartin.servicios == ["cercanias", "ld"]


def test_buscar_sin_tildes(red):
    assert red.buscar("chamartin")[0].codigo == "17000"
    assert red.buscar("SAN SEBASTIAN")[0].nombre == "San Sebastián-Donostia"


def test_resolver_codigos_y_viajes(red):
    respuesta = red.resolver(["17000", "99999"], ["2017S22358C3", "inventado"])
    assert set(respuesta["estaciones"]) == {"17000"}
    assert respuesta["viajes"]["2017S22358C3"]["nombre"] == "C3"
    assert respuesta["viajes"]["2017S22358C3"]["nucleo"] == "20"


def test_api_pide_token(http, operador):
    assert http.get("/estaciones").status_code == 401
    assert http.get("/estado", headers=operador).json()["cargada"] is True
    assert len(http.get("/estaciones?servicio=ld", headers=operador).json()) > 50
    assert http.get("/estaciones/no-existe", headers=operador).status_code == 404


def test_recargar_solo_supervisor(http, operador):
    assert http.post("/recargar", headers=operador).status_code == 403


def test_lineas_agrupadas(http, operador):
    lineas = http.get("/lineas", headers=operador).json()
    assert {(l["nucleo"], l["nombre"]) for l in lineas} >= {("20", "C3"), ("10", "C1")}
