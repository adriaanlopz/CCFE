"""Pruebas del servicio de trenes con la muestra grabada y fuentes simuladas."""

from datetime import datetime, timedelta

import httpx
import pytest
from fastapi.testclient import TestClient

from comun.clientes import ServicioNoDisponible
from conftest import FIXTURES
from red.services.red_service import RedService
from trenes.main import app, get_servicio
from trenes.models.tren import EstadoTren, TrenCercanias, TrenVisor
from trenes.services.fuentes import LectorFuentes, URLS
from trenes.services.trenes_service import TrenesService, corregir_medianoche

AHORA = datetime(2030, 3, 1, 12, 0)


class ClientesFalsos:

    """Sustituye a los otros servicios: usa una red de muestra y guarda lo que se le envía."""
    def __init__(self) -> None:
        """Carga la red de muestra y prepara las listas de alertas, avisos e incidencias."""
        self.red = RedService()
        self.red.cargar(FIXTURES / "gtfs_ld_muestra.zip", FIXTURES / "gtfs_cercanias_muestra.zip")
        self.alertas = []
        self.avisos = []
        self.incidencias = []

    def incidencias_activas(self):
        """Devuelve las incidencias activas preparadas por la prueba."""
        return self.incidencias

    def resolver(self, estaciones, viajes):
        """Resuelve estaciones y viajes con la red de muestra."""
        return self.red.resolver(estaciones, viajes)

    def crear_alerta(self, alerta):
        """Guarda la alerta que se habría enviado."""
        self.alertas.append(alerta)
        return alerta

    def sincronizar_avisos(self, avisos):
        """Guarda los avisos que se habrían enviado."""
        self.avisos = avisos
        return {}


@pytest.fixture
def entorno():
    """Servicio de trenes con la muestra grabada, ya actualizado una vez."""
    clientes = ClientesFalsos()
    servicio = TrenesService(LectorFuentes("grabado", FIXTURES), clientes)
    servicio.actualizar(AHORA)
    return servicio, clientes


def test_lee_todas_las_fuentes(entorno):
    """Se leen todas las fuentes y aparecen trenes de larga, media distancia y Cercanías."""
    servicio, _ = entorno
    assert len(servicio.trenes) == 17
    assert all(e.disponible for e in servicio.lector.estados.values())
    categorias = {t.categoria.value for t in servicio.trenes.values()}
    assert categorias == {"ld", "md", "cercanias"}


def test_productos_y_nombres(entorno):
    """Un Alvia sale con su producto, su origen, su destino y su retraso."""
    servicio, _ = entorno
    alvia = servicio.a_dict(servicio.trenes["ld-04167"])
    assert (alvia["producto"], alvia["categoria"]) == ("Alvia", "ld")
    assert alvia["origen"] == "Madrid-Chamartín-Clara Campoamor"
    assert alvia["destino"] == "Irun"
    assert alvia["retraso_min"] == 73


def test_cercanias_linea_via_y_estado(entorno):
    """Un Cercanías sale con su línea, su vía, su estado y su color."""
    servicio, _ = entorno
    tren = servicio.a_dict(servicio.trenes["cer-22358"])
    assert (tren["linea"], tren["via"], tren["estado"]) == ("C3", "1", "parado_estacion")
    assert tren["estacion_siguiente"] == "Oviedo"
    assert tren["color"].startswith("#")


def test_retraso_corregido_en_la_medianoche():
    """Los retrasos que cruzan la medianoche se corrigen."""
    assert corregir_medianoche(-85740) == 660
    assert corregir_medianoche(86000) == -400
    assert corregir_medianoche(120) == 120


def test_primera_lectura_no_inunda_de_alertas(entorno):
    """La primera lectura solo genera la alerta de inicio."""
    _, clientes = entorno
    assert [a["titulo"] for a in clientes.alertas] == ["Monitorización iniciada"]


def test_avisos_renfe_con_lineas(entorno):
    """Los avisos de Renfe llegan con sus líneas afectadas."""
    servicio, clientes = entorno
    assert len(servicio.avisos) == 6
    assert clientes.avisos[0]["lineas"] and "C5 (10)" in clientes.avisos[0]["lineas"]


def test_retraso_grave_genera_una_alerta_por_umbral(entorno):
    """Se genera una alerta al pasar de 30 min y otra al pasar de 60, sin repetirlas."""
    servicio, _ = entorno
    servicio.trenes["ld-13910"].retraso_min = 35
    primera = servicio._eventos_trenes(AHORA, silencioso=False)
    assert [(e["tren_id"], e["nivel"]) for e in primera] == [("ld-13910", "aviso")]
    assert servicio._eventos_trenes(AHORA, silencioso=False) == []
    servicio.trenes["ld-13910"].retraso_min = 65
    segunda = servicio._eventos_trenes(AHORA, silencioso=False)
    assert [(e["tren_id"], e["nivel"]) for e in segunda] == [("ld-13910", "critica")]
    assert "Media Distancia 13910 con 65 min de retraso" == segunda[0]["titulo"]


def test_detalle_con_recorrido_y_paso_por_estacion(entorno):
    """La ficha trae el recorrido con paradas pasadas y pendientes, y el paso por estación."""
    servicio, _ = entorno
    detalle = servicio.detalle("ld-04167")
    nombres = [p["nombre"] for p in detalle["recorrido"]]
    assert nombres[0] == "Madrid-Chamartín-Clara Campoamor" and nombres[-1] == "Irun"
    assert detalle["recorrido"][0]["pasada"] is True and detalle["recorrido"][-1]["pasada"] is False
    assert detalle["recorrido"][-1]["lat"] and detalle["recorrido"][-1]["lon"]
    assert len(detalle["trazado"]) > 10
    paso = servicio.paso_por_estacion("11600")
    assert [p["tren"]["numero"] for p in paso] == ["04167"]


def test_estadisticas(entorno):
    """Las estadísticas cuentan todos los trenes y la puntualidad está entre 0 y 100."""
    servicio, _ = entorno
    datos = servicio.estadisticas()
    assert datos["total"] == 17 and datos["modo"] == "grabado"
    assert sum(datos["por_categoria"].values()) == 17
    assert 0 <= datos["puntualidad"] <= 100


class HttpFalso:

    """Simula las fuentes de Renfe con posiciones dadas y puede simular que no hay red."""
    def __init__(self, posiciones):
        """Guarda las posiciones que irá devolviendo."""
        self.posiciones = posiciones
        self.caido = False

    def get(self, url, headers=None, timeout=None):
        """Devuelve la siguiente posición o falla si se ha marcado como caído."""
        if self.caido:
            raise httpx.ConnectError("sin red")
        if url == URLS["flota"]:
            lat, lon = self.posiciones.pop(0) if len(self.posiciones) > 1 else self.posiciones[0]
            datos = {"trenes": [{"codComercial": "00001", "codProduct": 2, "codEstAnt": "X", "codEstSig": "Y", "codOrigen": "X", "codDestino": "Y",
                                 "ultRetraso": "0", "latitud": lat, "longitud": lon, "time": int(self.momento.timestamp())}]}
        else:
            datos = {"trenes": [], "entity": []}
        return httpx.Response(200, json=datos, request=httpx.Request("GET", url))


def test_parado_en_via_y_fuente_caida():
    """Un tren quieto fuera de estación da alerta de parado en vía, y una fuente caída da alerta."""
    http = HttpFalso([(40.0, -3.0), (40.01, -3.0), (40.01, -3.0), (40.01, -3.0)])
    clientes = ClientesFalsos()
    servicio = TrenesService(LectorFuentes("directo", http=http), clientes)
    momento = AHORA
    for _ in range(4):
        http.momento = momento
        servicio.actualizar(momento)
        momento += timedelta(minutes=3)
    tren = servicio.trenes["ld-00001"]
    assert isinstance(tren, TrenVisor) and tren.producto == "AVE"
    assert servicio.estado_de(tren, momento - timedelta(minutes=3)) == EstadoTren.PARADO_VIA
    assert any(a["tipo"] == "parado_via" for a in clientes.alertas)
    http.caido = True
    servicio.actualizar(momento)
    assert any(a["tipo"] == "fuente" and a["nivel"] == "critica" for a in clientes.alertas)
    assert "ld-00001" in servicio.trenes


@pytest.fixture
def http_api(entorno):
    """Cliente de pruebas de la API de trenes con el entorno de muestra."""
    servicio, _ = entorno
    app.dependency_overrides[get_servicio] = lambda: servicio
    with TestClient(app) as cliente:
        yield cliente
    app.dependency_overrides.clear()


def test_api_trenes(http_api, operador, supervisor):
    """La API exige token, filtra por categoría, da 404 si el tren no existe y solo el supervisor fuerza lecturas."""
    assert http_api.get("/trenes").status_code == 401
    assert len(http_api.get("/trenes", headers=operador).json()) == 17
    assert len(http_api.get("/trenes?categoria=cercanias", headers=operador).json()) == 9
    assert http_api.get("/trenes/ld-04167", headers=operador).json()["producto"] == "Alvia"
    assert http_api.get("/trenes/no-existe", headers=operador).status_code == 404
    assert http_api.get("/fuentes", headers=operador).json()["modo"] == "grabado"
    assert http_api.post("/actualizar", headers=operador).status_code == 403


def test_velocidad_descarta_saltos_imposibles():
    """Los saltos de posición que darían velocidades imposibles se descartan."""
    tren = TrenVisor("00002", 2)
    tren.registrar_posicion(40.0, -3.0, AHORA)
    tren.registrar_posicion(40.0, -2.99, AHORA + timedelta(seconds=1))
    assert tren.velocidad_kmh is None
    tren.registrar_posicion(40.0, -2.98, AHORA + timedelta(seconds=31))
    assert 95 < tren.velocidad_kmh < 110
    tren.registrar_posicion(40.0, -2.88, AHORA + timedelta(seconds=51))
    assert tren.velocidad_kmh is None


def test_cercanias_no_pasa_de_160_kmh():
    """En Cercanías no se aceptan velocidades de más de 160 km/h."""
    tren = TrenCercanias("1", "C5-27969-PLATF.(2)", "viaje")
    tren.registrar_posicion(40.0, -3.0, AHORA)
    tren.registrar_posicion(40.0, -2.99, AHORA + timedelta(seconds=30))
    assert 100 < tren.velocidad_kmh < 160
    tren.registrar_posicion(40.0, -2.965, AHORA + timedelta(seconds=60))
    assert tren.velocidad_kmh is None


def test_una_sola_lectura_junto_a_estacion_cuenta_como_parado():
    """Con una sola lectura, cerca de una estación cuenta como parado; tras 5 min, sin señal."""
    tren = TrenVisor("00003", 2)
    tren.registrar_posicion(40.0, -3.0, AHORA)
    assert tren.estado(AHORA + timedelta(seconds=90), True) == EstadoTren.PARADO_ESTACION
    assert tren.estado(AHORA + timedelta(seconds=90), False) == EstadoTren.EN_MARCHA
    assert tren.estado(AHORA + timedelta(minutes=6), True) == EstadoTren.SIN_SENAL


def test_fuentes_guardan_historial_y_latencia(entorno):
    """Cada fuente guarda su historial de lecturas y el tiempo de respuesta."""
    servicio, _ = entorno
    servicio.actualizar(AHORA + timedelta(seconds=20))
    flota = next(f for f in servicio.lector.resumen() if f["nombre"] == "flota")
    assert len(flota["historial"]) == 2 and all(h["ok"] for h in flota["historial"])
    assert flota["ultimo_ms"] is not None and flota["historial"][-1]["elementos"] == flota["elementos"]


def test_cercanias_llevan_su_trazado(entorno):
    """Los Cercanías llevan su trazado y los de larga distancia no."""
    servicio, _ = entorno
    assert servicio.a_dict(servicio.trenes["cer-22358"])["forma"].startswith("20_C3")
    assert servicio.a_dict(servicio.trenes["ld-04167"])["forma"] is None


def test_rumbo_hacia_la_siguiente_estacion_y_estela(entorno):
    """Sin moverse, el rumbo apunta a la siguiente estación; al moverse, aparece la estela."""
    servicio, _ = entorno
    alvia = servicio.trenes["ld-04167"]
    datos = servicio.a_dict(alvia)
    assert alvia.rumbo is None and datos["rumbo"] is not None and 0 <= datos["rumbo"] < 360
    assert datos["estela"] == []
    for i in range(1, 4):
        alvia.registrar_posicion(43.32 + i * 0.002, -1.97, AHORA + timedelta(seconds=20 * i))
    assert len(servicio.a_dict(alvia)["estela"]) == 4


def test_resumen_publico_sin_token(http_api):
    """Los datos públicos se dan sin token y sin datos internos."""
    datos = http_api.get("/publico").json()
    assert datos["total"] == 17 and len(datos["trenes"]) == 17
    assert {"lat", "lon", "rumbo", "categoria", "estado"} <= set(datos["trenes"][0])
    assert "titulo" not in datos["trenes"][0]


def test_series_de_indicadores_y_de_cada_tren(entorno):
    """Se guardan las series de la red y las de retraso y velocidad de cada tren."""
    servicio, _ = entorno
    servicio.trenes["ld-04167"].retraso_min = 80
    servicio.actualizar(AHORA + timedelta(seconds=15))
    serie = servicio.estadisticas()["serie"]
    assert len(serie) == 2 and {"t", "total", "en_marcha", "puntualidad", "retraso_medio"} <= set(serie[0])
    detalle = servicio.detalle("ld-04167")
    assert [r for _, r in detalle["serie_retraso"]] == [73, 73]
    alvia = servicio.trenes["ld-04167"]
    alvia.registrar_posicion(43.33, -1.97, AHORA + timedelta(seconds=60))
    assert all(0 <= v <= 350 for _, v in servicio.detalle("ld-04167")["serie_velocidad"])


def test_un_salto_de_retraso_sin_confirmar_no_se_acepta():
    """Un salto de retraso de 20 min o más solo se acepta si se confirma."""
    tren = TrenVisor("00004", 2)
    tren.actualizar_retraso(0)
    tren.actualizar_retraso(91)
    assert tren.retraso_min == 0
    tren.actualizar_retraso(0)
    assert tren.retraso_min == 0
    tren.actualizar_retraso(45)
    tren.actualizar_retraso(47)
    assert tren.retraso_min == 47
    tren.actualizar_retraso(52)
    assert tren.retraso_min == 52


def test_afectados_por_zona_y_por_recorrido(entorno):
    """Un tren es afectado si está en la zona o si su recorrido pasa por el tramo."""
    servicio, _ = entorno
    alvia = servicio.trenes["ld-04167"]
    zona = servicio.afectados([], [[alvia.posicion.lat, alvia.posicion.lon]], 500)
    assert "ld-04167" in {a["id"] for a in zona}
    por_recorrido = servicio.afectados(["11600"], [[0.0, 0.0]], 100)
    assert "ld-04167" in {a["id"] for a in por_recorrido}
    assert servicio.afectados(["99999"], [[0.0, 0.0]], 100) == []


def test_las_incidencias_marcan_los_trenes_y_su_retraso_previsto(entorno):
    """Una incidencia activa marca al tren afectado y suma su retraso previsto."""
    servicio, clientes = entorno
    clientes.incidencias = [{"id": "i1", "titulo": "Avería", "tipo_texto": "Avería", "gravedad": "grave", "tramo": "Irun",
                             "retraso_estimado": 40, "desde": {"codigo": "11600", "lat": 43.339, "lon": -1.79}, "hasta": None, "radio_m": 1500}]
    servicio.actualizar(AHORA + timedelta(seconds=15))
    datos = servicio.a_dict(servicio.trenes["ld-04167"])
    assert datos["incidencias"][0]["id"] == "i1"
    assert datos["retraso_previsto"] == datos["retraso_min"] + 40
    assert servicio.a_dict(servicio.trenes["cer-22358"])["incidencias"] == []
