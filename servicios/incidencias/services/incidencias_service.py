"""Lógica del servicio de incidencias y sus llamadas a red, trenes y alertas."""

import logging
from typing import Dict, List, Optional

from comun.clientes import ClienteServicio, ServicioNoDisponible, url_de
from comun.seguridad import token_servicio
from incidencias.models.incidencia import TIPOS, EstadoIncidencia, Gravedad, Incidencia, Punto

log = logging.getLogger("ccfe.incidencias")
NIVEL_ALERTA = {Gravedad.LEVE: "info", Gravedad.MODERADA: "aviso", Gravedad.GRAVE: "critica"}


class ClientesIncidencias:
    """Llamadas del servicio de incidencias a red, trenes y alertas."""

    def __init__(self) -> None:
        """Prepara los clientes HTTP de los servicios de red, trenes y alertas."""
        self.red = ClienteServicio("red", url_de("red"))
        self.trenes = ClienteServicio("trenes", url_de("trenes"))
        self.alertas = ClienteServicio("alertas", url_de("alertas"))

    def estaciones(self, codigos: List[str]) -> Dict[str, dict]:
        """Pide al servicio de red las coordenadas de las estaciones indicadas."""
        return (self.red.post("/resolver", token_servicio("incidencias"), json={"estaciones": codigos, "viajes": []}) or {}).get("estaciones", {})

    def afectados(self, geometria: dict) -> List[dict]:
        """Pide al servicio de trenes los trenes que pasan por la zona dada."""
        return self.trenes.post("/afectados", token_servicio("incidencias"), json=geometria) or []

    def avisar(self, alerta: dict) -> None:
        """Crea una alerta en el servicio de alertas."""
        self.alertas.post("/alertas", token_servicio("incidencias"), json=alerta)


class IncidenciasService:
    """Registra las incidencias, gestiona su ciclo de vida y avisa a alertas."""

    def __init__(self, clientes=None) -> None:
        """Crea el almacén en memoria y guarda los clientes de otros servicios."""
        self.clientes = clientes
        self.incidencias: Dict[str, Incidencia] = {}

    def _punto(self, codigo: str, conocidas: Dict[str, dict]) -> Punto:
        """Convierte un código de estación en Punto; ValueError si no se conoce."""
        datos = conocidas.get(codigo)
        if not datos or datos.get("lat") is None:
            raise ValueError(f"No conozco la estación {codigo}")
        return Punto(datos["codigo"], datos["nombre"], datos["lat"], datos["lon"])

    def crear(self, tipo: str, titulo: str, descripcion: str, gravedad: Gravedad, desde: str, hasta: Optional[str],
              usuario: str, aviso_viajeros: str = "") -> Incidencia:
        """Registra una incidencia del tipo indicado, la sitúa en el mapa y crea su alerta."""
        clase = TIPOS.get(tipo)
        if clase is None:
            raise ValueError(f"Tipo de incidencia desconocido: {tipo}")
        if hasta == desde:
            hasta = None
        try:
            conocidas = self.clientes.estaciones([c for c in (desde, hasta) if c]) if self.clientes else {}
        except ServicioNoDisponible:
            raise ValueError("El servicio de red no responde: no puedo situar la incidencia")
        incidencia = clase(titulo, descripcion, Gravedad(gravedad), self._punto(desde, conocidas),
                           self._punto(hasta, conocidas) if hasta else None, usuario, aviso_viajeros)
        self.incidencias[incidencia.id] = incidencia
        self._avisar(incidencia, f"Nueva incidencia: {incidencia.titulo}",
                     f"{incidencia.nombre} en {incidencia.tramo()}. Retraso estimado +{incidencia.retraso_estimado()} min.")
        return incidencia

    def listar(self, estado: Optional[EstadoIncidencia] = None, solo_activas: bool = False) -> List[Incidencia]:
        """Lista las incidencias, primero las activas y las más recientes."""
        lista = [i for i in self.incidencias.values()
                 if (estado is None or i.estado == estado) and (not solo_activas or i.activa)]
        return sorted(lista, key=lambda i: (not i.activa, -i.creada_en.timestamp()))

    def obtener(self, id_incidencia: str) -> Incidencia:
        """Devuelve una incidencia por su id; KeyError si no existe."""
        incidencia = self.incidencias.get(id_incidencia)
        if incidencia is None:
            raise KeyError(id_incidencia)
        return incidencia

    def modificar(self, id_incidencia: str, usuario: str, **cambios) -> Incidencia:
        """Aplica cambios a una incidencia y la devuelve."""
        incidencia = self.obtener(id_incidencia)
        incidencia.actualizar(usuario, **cambios)
        return incidencia

    def cambiar_estado(self, id_incidencia: str, estado: EstadoIncidencia, usuario: str) -> Incidencia:
        """Cambia el estado y, si se resuelve, crea una alerta informativa."""
        incidencia = self.obtener(id_incidencia)
        incidencia.cambiar_estado(estado, usuario)
        if estado == EstadoIncidencia.RESUELTA:
            self._avisar(incidencia, f"Incidencia resuelta: {incidencia.titulo}", f"{incidencia.nombre} en {incidencia.tramo()} resuelta por {usuario}.", nivel="info")
        return incidencia

    def eliminar(self, id_incidencia: str) -> Incidencia:
        """Borra una incidencia y la devuelve."""
        incidencia = self.obtener(id_incidencia)
        del self.incidencias[id_incidencia]
        return incidencia

    def afectados(self, id_incidencia: str) -> List[dict]:
        """Devuelve los trenes afectados; lista vacía si el servicio de trenes no responde."""
        incidencia = self.obtener(id_incidencia)
        if self.clientes is None:
            return []
        try:
            return self.clientes.afectados(incidencia.geometria())
        except ServicioNoDisponible:
            return []

    def resumen(self) -> dict:
        """Devuelve el total, las activas y los recuentos por gravedad y por estado."""
        activas = [i for i in self.incidencias.values() if i.activa]
        return {
            "total": len(self.incidencias), "activas": len(activas),
            "por_gravedad": {g.value: sum(i.gravedad == g for i in activas) for g in Gravedad},
            "por_estado": {e.value: sum(i.estado == e for i in self.incidencias.values()) for e in EstadoIncidencia},
        }

    def _avisar(self, incidencia: Incidencia, titulo: str, mensaje: str, nivel: Optional[str] = None) -> None:
        """Envía una alerta sobre la incidencia sin romper la operación si falla."""
        if self.clientes is None:
            return
        try:
            self.clientes.avisar({"tipo": "incidencia", "nivel": nivel or NIVEL_ALERTA[incidencia.gravedad], "titulo": titulo, "mensaje": mensaje})
        except Exception as error:
            log.warning("No se pudo crear la alerta de la incidencia %s: %s", incidencia.id, error)
