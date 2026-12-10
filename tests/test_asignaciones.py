"""Pruebas del servicio de asignación de vías de llegada."""

from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from asignaciones.main import app, get_servicio
from asignaciones.services.asignaciones_service import AsignacionesService

LLEGADA = (datetime.now() + timedelta(minutes=30)).replace(second=0, microsecond=0)


@pytest.fixture
def http():
    """Cliente de pruebas de la API de asignaciones con un servicio vacío."""
    servicio = AsignacionesService()
    app.dependency_overrides[get_servicio] = lambda: servicio
    with TestClient(app) as cliente:
        yield cliente
    app.dependency_overrides.clear()


def asignar(http, cabeceras, tren="ld-1", via="3", minutos=10, desplazamiento=0, **extra):
    """Pide una vía en Madrid-Puerta de Atocha para un tren de ejemplo."""
    datos = {"estacion": "18000", "estacion_nombre": "Madrid-Puerta de Atocha", "via": via, "tren_id": tren, "tren": f"AVE {tren}",
             "llegada": (LLEGADA + timedelta(minutes=desplazamiento)).isoformat(), "minutos": minutos}
    datos.update(extra)
    return http.post("/asignaciones", json=datos, headers=cabeceras)


def test_asignar_y_listar(http, operador):
    """Asignar exige token y la asignación aparece al listar por estación y por tren."""
    assert asignar(http, {}).status_code == 401
    respuesta = asignar(http, operador)
    assert respuesta.status_code == 201 and respuesta.json()["via"] == "3" and respuesta.json()["asignada_por"] == "Operador de prueba"
    assert len(http.get("/asignaciones?estacion=18000", headers=operador).json()) == 1
    assert http.get("/asignaciones?tren_id=ld-1", headers=operador).json()[0]["tren"] == "AVE ld-1"


def test_conflicto_de_via(http, operador):
    """Dos trenes en la misma vía a la vez dan 409, salvo si se fuerza o no se solapan."""
    asignar(http, operador)
    choque = asignar(http, operador, tren="ld-2", desplazamiento=5)
    assert choque.status_code == 409
    assert choque.json()["detail"]["conflictos"][0]["tren_id"] == "ld-1"
    assert asignar(http, operador, tren="ld-2", desplazamiento=10).status_code == 201
    assert asignar(http, operador, tren="ld-3", desplazamiento=2, forzar=True).status_code == 201


def test_un_tren_no_puede_tener_dos_vias_en_la_misma_estacion(http, operador):
    """Un tren no puede tener dos vías en la misma estación."""
    asignar(http, operador)
    assert asignar(http, operador, via="5").status_code == 409


def test_vias_libres_y_cambio_de_via(http, operador):
    """Las vías ocupadas no salen como libres y mover a una ocupada da 409."""
    primera = asignar(http, operador).json()
    asignar(http, operador, tren="ld-2", via="4")
    libres = http.get(f"/estaciones/18000/vias-libres?llegada={LLEGADA.isoformat()}&minutos=10&total=6", headers=operador).json()["libres"]
    assert libres == ["1", "2", "5", "6"]
    assert http.patch(f"/asignaciones/{primera['id']}", json={"via": "4"}, headers=operador).status_code == 409
    movida = http.patch(f"/asignaciones/{primera['id']}", json={"via": "5"}, headers=operador).json()
    assert movida["via"] == "5" and movida["cambios"]


def test_borrar_y_validar(http, operador):
    """Se puede borrar una asignación y una duración fuera de rango da 422."""
    primera = asignar(http, operador).json()
    assert http.delete(f"/asignaciones/{primera['id']}", headers=operador).status_code == 200
    assert http.get(f"/asignaciones/{primera['id']}", headers=operador).status_code == 404
    assert asignar(http, operador, minutos=500).status_code == 422
