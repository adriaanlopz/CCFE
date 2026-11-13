from typing import List

from comun.clientes import ClienteServicio, url_de
from comun.seguridad import token_servicio


class ClientesTrenes:

    def __init__(self) -> None:
        self.red = ClienteServicio("red", url_de("red"))
        self.alertas = ClienteServicio("alertas", url_de("alertas"))

    def resolver(self, estaciones: List[str], viajes: List[str]) -> dict:
        return self.red.post("/resolver", token_servicio("trenes"), json={"estaciones": estaciones, "viajes": viajes})

    def crear_alerta(self, alerta: dict) -> dict:
        return self.alertas.post("/alertas", token_servicio("trenes"), json=alerta)

    def sincronizar_avisos(self, avisos: List[dict]) -> dict:
        return self.alertas.put("/avisos-renfe", token_servicio("trenes"), json=avisos)
