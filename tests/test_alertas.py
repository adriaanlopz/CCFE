"""Pruebas del servicio de alertas y de los avisos de Renfe."""

import pytest
from fastapi.testclient import TestClient

from alertas.main import app, get_servicio
from alertas.services.alertas_service import AlertasService


@pytest.fixture
def http():
    """Cliente de pruebas de la API de alertas con un servicio vacío."""
    servicio = AlertasService()
    app.dependency_overrides[get_servicio] = lambda: servicio
    with TestClient(app) as cliente:
        yield cliente
    app.dependency_overrides.clear()


def alerta(http, cabeceras, **extra):
    """Crea una alerta de retraso de ejemplo con las cabeceras dadas."""
    datos = {"tipo": "retraso", "nivel": "critica", "titulo": "AVE 03100 con 65 min", "mensaje": "Retraso", "tren_id": "ld-03100", "numero": "03100", **extra}
    return http.post("/alertas", json=datos, headers=cabeceras)


def test_solo_servicios_o_supervisores_crean_alertas(http, operador, servicio_interno, supervisor):
    """Un operador no puede crear alertas; un servicio interno y un supervisor sí."""
    assert alerta(http, operador).status_code == 403
    assert alerta(http, servicio_interno).status_code == 201
    assert alerta(http, supervisor).status_code == 201


def test_listar_resumen_y_leer(http, operador, servicio_interno):
    """Una alerta crítica cuenta como urgente hasta que alguien la lee."""
    creada = alerta(http, servicio_interno).json()
    assert creada["tren_id"] == "ld-03100"
    assert http.get("/alertas/resumen", headers=operador).json()["urgentes"] == 1
    assert http.patch(f"/alertas/{creada['id']}/leida", headers=operador).json()["leida_por"] == "Operador de prueba"
    assert http.get("/alertas/resumen", headers=operador).json()["urgentes"] == 0
    assert http.patch("/alertas/no-existe/leida", headers=operador).status_code == 404


def test_sincronizar_avisos_de_renfe(http, operador, servicio_interno):
    """Los avisos se añaden y se retiran al sincronizar, y se filtran por línea."""
    avisos = [{"id": "A1", "texto": "Obras en la C5. Frecuencias modificadas", "lineas": ["C5 (10)"]}, {"id": "A2", "texto": "Incidencia", "lineas": ["R2 (51)"]}]
    assert http.put("/avisos-renfe", json=avisos, headers=servicio_interno).json() == {"nuevos": 2, "retirados": 0, "activos": 2}
    assert http.put("/avisos-renfe", json=avisos[:1], headers=servicio_interno).json() == {"nuevos": 0, "retirados": 1, "activos": 1}
    lista = http.get("/avisos-renfe?linea=C5", headers=operador).json()
    assert lista[0]["titulo"] == "Obras en la C5" and lista[0]["lineas"] == ["C5 (10)"]
    assert http.put("/avisos-renfe", json=avisos, headers=operador).status_code == 403
