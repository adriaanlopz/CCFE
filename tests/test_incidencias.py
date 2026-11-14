import pytest
from fastapi.testclient import TestClient

from conftest import FIXTURES
from incidencias.main import app, get_servicio
from incidencias.models.incidencia import TIPOS, Averia, EstadoIncidencia, Gravedad, Meteorologia, Obras, Punto, ViaUnica
from incidencias.services.incidencias_service import IncidenciasService
from red.services.red_service import RedService

MADRID, SEGOVIA = "17000", "08004"


class ClientesFalsos:

    def __init__(self) -> None:
        self.red = RedService()
        self.red.cargar(FIXTURES / "gtfs_ld_muestra.zip", FIXTURES / "gtfs_cercanias_muestra.zip")
        self.alertas = []
        self.geometrias = []

    def estaciones(self, codigos):
        return self.red.resolver(codigos, [])["estaciones"]

    def afectados(self, geometria):
        self.geometrias.append(geometria)
        return [{"id": "ld-04167", "titulo": "Alvia 04167", "motivo": "Su recorrido pasa por el tramo"}]

    def avisar(self, alerta):
        self.alertas.append(alerta)


@pytest.fixture
def clientes():
    return ClientesFalsos()


@pytest.fixture
def http(clientes):
    servicio = IncidenciasService(clientes)
    app.dependency_overrides[get_servicio] = lambda: servicio
    with TestClient(app) as cliente:
        yield cliente
    app.dependency_overrides.clear()


def nueva(http, cabeceras, **cambios):
    datos = {"tipo": "averia", "gravedad": "grave", "titulo": "Avería de catenaria", "desde": MADRID, "hasta": SEGOVIA,
             "descripcion": "Sin tensión en la catenaria", "aviso_viajeros": "Retrasos de hasta 40 min"}
    datos.update(cambios)
    return http.post("/incidencias", json=datos, headers=cabeceras)


def test_cada_tipo_calcula_su_retraso():
    punto = Punto("1", "A", 40.0, -3.0)
    retrasos = {clase.tipo: clase("t", "", Gravedad.MODERADA, punto, None, "Ana").retraso_estimado() for clase in TIPOS.values()}
    assert retrasos == {"averia": 15, "obras": 9, "via_unica": 25, "meteorologia": 12, "otra": 15}
    assert Averia("t", "", Gravedad.GRAVE, punto, None, "Ana").corta_la_via()
    assert not Obras("t", "", Gravedad.GRAVE, punto, None, "Ana").corta_la_via()
    assert Meteorologia("t", "", Gravedad.LEVE, punto, None, "Ana").radio_m() > ViaUnica("t", "", Gravedad.LEVE, punto, None, "Ana").radio_m()


def test_crear_situa_el_tramo_y_avisa(http, operador, clientes):
    respuesta = nueva(http, operador)
    assert respuesta.status_code == 201
    datos = respuesta.json()
    assert datos["tramo"] == "Madrid-Chamartín-Clara Campoamor - Segovia-Guiomar"
    assert datos["retraso_estimado"] == 40 and datos["estado"] == "abierta" and datos["creada_por"] == "Operador de prueba"
    assert clientes.alertas[0]["nivel"] == "critica" and "Avería de catenaria" in clientes.alertas[0]["titulo"]


def test_validaciones(http, operador):
    assert http.post("/incidencias", json={"tipo": "averia", "titulo": "x", "desde": MADRID}).status_code == 401
    assert nueva(http, operador, tipo="volcan").status_code == 422
    assert nueva(http, operador, desde="99999").status_code == 422
    assert nueva(http, operador, titulo="ab").status_code == 422


def test_ciclo_completo(http, operador, supervisor):
    id_incidencia = nueva(http, operador).json()["id"]
    assert len(http.get("/incidencias?activas=true", headers=operador).json()) == 1
    cambiada = http.patch(f"/incidencias/{id_incidencia}", json={"gravedad": "leve", "titulo": "Avería leve de catenaria"}, headers=operador).json()
    assert cambiada["retraso_estimado"] == 5 and cambiada["historial"][-1]["accion"].startswith("modificada")
    assert http.patch(f"/incidencias/{id_incidencia}/estado", json={"estado": "en_curso"}, headers=operador).json()["estado"] == "en_curso"
    resuelta = http.patch(f"/incidencias/{id_incidencia}/estado", json={"estado": "resuelta"}, headers=operador).json()
    assert resuelta["activa"] is False and resuelta["resuelta_en"]
    assert http.patch(f"/incidencias/{id_incidencia}", json={"titulo": "Otro título"}, headers=operador).status_code == 409
    assert http.get("/incidencias?activas=true", headers=operador).json() == []
    assert http.delete(f"/incidencias/{id_incidencia}", headers=operador).status_code == 403
    assert http.delete(f"/incidencias/{id_incidencia}", headers=supervisor).status_code == 200
    assert http.get(f"/incidencias/{id_incidencia}", headers=operador).status_code == 404


def test_permisos_por_perfil(http, operador, supervisor):
    from conftest import cabeceras
    mantenimiento, consulta = cabeceras("mantenimiento"), cabeceras("consulta")
    assert nueva(http, consulta).status_code == 403
    assert nueva(http, mantenimiento).status_code == 403
    id_incidencia = nueva(http, operador).json()["id"]
    assert http.get("/incidencias", headers=consulta).status_code == 200
    assert http.patch(f"/incidencias/{id_incidencia}/estado", json={"estado": "en_curso"}, headers=consulta).status_code == 403
    assert http.patch(f"/incidencias/{id_incidencia}/estado", json={"estado": "en_curso"}, headers=mantenimiento).status_code == 200
    assert http.delete(f"/incidencias/{id_incidencia}", headers=mantenimiento).status_code == 403
    assert http.delete(f"/incidencias/{id_incidencia}", headers=supervisor).status_code == 200


def test_afectados_pide_los_trenes_con_la_geometria(http, operador, clientes):
    id_incidencia = nueva(http, operador).json()["id"]
    afectados = http.get(f"/incidencias/{id_incidencia}/afectados", headers=operador).json()
    assert afectados[0]["id"] == "ld-04167"
    assert clientes.geometrias[0]["estaciones"] == [MADRID, SEGOVIA] and len(clientes.geometrias[0]["tramo"]) == 2


def test_resumen(http, operador):
    nueva(http, operador)
    nueva(http, operador, gravedad="leve", tipo="obras", hasta=None)
    resumen = http.get("/incidencias/resumen", headers=operador).json()
    assert resumen["activas"] == 2 and resumen["por_gravedad"] == {"leve": 1, "moderada": 0, "grave": 1}


def test_estado_no_vuelve_atras_tras_resolver():
    incidencia = Obras("t", "", Gravedad.LEVE, Punto("1", "A", 40.0, -3.0), None, "Ana")
    incidencia.cambiar_estado(EstadoIncidencia.RESUELTA, "Ana")
    with pytest.raises(ValueError):
        incidencia.cambiar_estado(EstadoIncidencia.ABIERTA, "Ana")
