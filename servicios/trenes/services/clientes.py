"""Llamadas del servicio de trenes a los servicios de red, alertas e incidencias."""

from typing import List

from comun.clientes import ClienteServicio, url_de
from comun.seguridad import token_servicio


class ClientesTrenes:
    """Llamadas del servicio de trenes a red, alertas e incidencias."""

    def __init__(self) -> None:
        """Prepara los clientes HTTP de red, alertas e incidencias."""
        self.red = ClienteServicio("red", url_de("red"))
        self.alertas = ClienteServicio("alertas", url_de("alertas"))
        self.incidencias = ClienteServicio("incidencias", url_de("incidencias"))

    def incidencias_activas(self) -> List[dict]:
        """Pide al servicio de incidencias las que siguen activas."""
        return self.incidencias.get("/incidencias?activas=true", token_servicio("trenes")) or []

    def resolver(self, estaciones: List[str], viajes: List[str]) -> dict:
        """Pide al servicio de red los nombres de estaciones y las líneas de los viajes."""
        return self.red.post("/resolver", token_servicio("trenes"), json={"estaciones": estaciones, "viajes": viajes})

    def crear_alerta(self, alerta: dict) -> dict:
        """Crea una alerta en el servicio de alertas."""
        return self.alertas.post("/alertas", token_servicio("trenes"), json=alerta)

    def sincronizar_avisos(self, avisos: List[dict]) -> dict:
        """Envía al servicio de alertas los avisos de Renfe actuales."""
        return self.alertas.put("/avisos-renfe", token_servicio("trenes"), json=avisos)
