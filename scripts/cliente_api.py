"""Cliente de ejemplo que recorre la API de CCFE con requests (práctica 2)."""

import os
import sys
from datetime import datetime, timedelta

import requests

BASE_URL = os.getenv("CCFE_URL", "http://localhost:8090/api").rstrip("/")
EMAIL = os.getenv("CCFE_EMAIL", "adrian.supervisor@ccfe.es")
PASSWORD = os.getenv("CCFE_PASSWORD", "ccfe123")


def comprobar(respuesta: requests.Response, esperado: int, paso: str):
    """Muestra el resultado de una petición y para si el código HTTP no es el esperado."""
    print(f"{respuesta.request.method:6} {respuesta.url} -> {respuesta.status_code} ({paso})")
    if respuesta.status_code != esperado:
        print(f"Se esperaba {esperado}: {respuesta.text}")
        sys.exit(1)
    return respuesta.json() if respuesta.content else None


def main() -> None:
    """Recorre el flujo principal de CCFE solo con peticiones HTTP a la API."""
    sesion = requests.Session()
    token = comprobar(sesion.post(f"{BASE_URL}/usuarios/auth/login", json={"email": EMAIL, "password": PASSWORD}), 200, "login")
    sesion.headers["Authorization"] = f"Bearer {token['access_token']}"
    print(f"Sesión iniciada como {token['nombre']} ({token['rol']})")

    trenes = comprobar(sesion.get(f"{BASE_URL}/trenes/trenes"), 200, "trenes en circulación")
    print(f"{len(trenes)} trenes en circulación")

    incidencia = comprobar(sesion.post(f"{BASE_URL}/incidencias/incidencias", json={
        "tipo": "averia", "gravedad": "grave", "titulo": "Prueba del cliente Python",
        "descripcion": "Creada desde scripts/cliente_api.py", "desde": "18000", "hasta": "17000"}), 201, "crear incidencia")
    print(f"Incidencia {incidencia['id']}: {incidencia['tramo']}, +{incidencia['retraso_estimado']} min")
    activas = comprobar(sesion.get(f"{BASE_URL}/incidencias/incidencias", params={"activas": "true"}), 200, "incidencias activas")
    print(f"{len(activas)} incidencias activas")

    llegada = (datetime.now() + timedelta(minutes=30)).replace(second=0, microsecond=0).isoformat()
    base = {"estacion": "18000", "estacion_nombre": "Madrid-Atocha Cercanías", "via": "2", "llegada": llegada, "minutos": 10}
    primera = comprobar(sesion.post(f"{BASE_URL}/asignaciones/asignaciones", json={**base, "tren_id": "cliente-1", "tren": "Tren de prueba 1"}), 201, "asignar vía")
    choque = comprobar(sesion.post(f"{BASE_URL}/asignaciones/asignaciones", json={**base, "tren_id": "cliente-2", "tren": "Tren de prueba 2"}), 409, "vía ocupada")
    print(f"Conflicto: {choque['detail']['mensaje']} con {choque['detail']['conflictos'][0]['tren']}")
    segunda = comprobar(sesion.post(f"{BASE_URL}/asignaciones/asignaciones", json={**base, "tren_id": "cliente-2", "tren": "Tren de prueba 2", "forzar": True}), 201, "asignar igualmente")

    for asignacion in (primera, segunda):
        comprobar(sesion.delete(f"{BASE_URL}/asignaciones/asignaciones/{asignacion['id']}"), 200, "quitar vía")
    comprobar(sesion.patch(f"{BASE_URL}/incidencias/incidencias/{incidencia['id']}/estado", json={"estado": "resuelta"}), 200, "resolver incidencia")
    comprobar(sesion.delete(f"{BASE_URL}/incidencias/incidencias/{incidencia['id']}"), 200, "eliminar incidencia")
    print("Flujo completo sin errores")


if __name__ == "__main__":
    main()
