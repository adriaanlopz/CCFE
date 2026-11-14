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


def test_mapa_quita_atajos_y_usa_trazados_de_cercanias(red):
    lineas = red.mapa["lineas"]
    madrid, segovia, valladolid = "17000", red.buscar("Segovia-Guiomar")[0].codigo, red.buscar("Valladolid-Campo")[0].codigo
    seguidas = {frozenset(par) for l in lineas if "paradas" in l for par in zip(l["paradas"], l["paradas"][1:])}
    assert frozenset((madrid, valladolid)) not in seguidas
    assert frozenset((madrid, segovia)) in seguidas and frozenset((segovia, valladolid)) in seguidas
    cercanias = {l["id"]: l for l in lineas if l["categoria"] == "cercanias"}
    assert {"10_C1", "10_C5", "20_C1"} <= set(cercanias) and "10_C1_INV" not in cercanias
    assert cercanias["10_C1"]["nombre"] == "C1" and cercanias["10_C1"]["color"].startswith("#")
    assert {l["categoria"] for l in lineas} >= {"av", "ld", "md", "cercanias"}


def test_resolver_da_la_forma_del_viaje(red):
    assert red.resolver([], ["2017S22358C3"])["viajes"]["2017S22358C3"]["forma"]


def test_api_mapa(http, operador):
    assert http.get("/mapa").status_code == 401
    assert len(http.get("/mapa", headers=operador).json()["lineas"]) > 5
