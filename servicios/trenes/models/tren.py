import re
from abc import ABC, abstractmethod
from collections import deque
from datetime import datetime
from enum import Enum
from typing import Deque, List, Optional, Tuple

from comun.geo import distancia_m, rumbo
from trenes.models.producto import Categoria, producto

METROS_MOVIMIENTO = 40
SEGUNDOS_PARADO = 60
SEGUNDOS_SIN_SENAL = 300
METROS_CERCA_ESTACION = 600
VELOCIDAD_MAXIMA_KMH = 350
VELOCIDAD_MAXIMA_CERCANIAS_KMH = 160
SEGUNDOS_MINIMOS_VELOCIDAD = 15
SEGUNDOS_MAXIMOS_VELOCIDAD = 600
PUNTOS_SERIE = 120
SALTO_RETRASO_MIN = 20
TOLERANCIA_CONFIRMACION_MIN = 5
MINUTOS_PUNTUAL = 5


class EstadoTren(str, Enum):
    """Estado de un tren según su movimiento y su última posición."""
    EN_MARCHA = "en_marcha"
    PARADO_ESTACION = "parado_estacion"
    PARADO_VIA = "parado_via"
    SIN_SENAL = "sin_senal"


class Posicion:
    """Posición GPS de un tren en un momento."""

    def __init__(self, lat: float, lon: float, momento: datetime) -> None:
        self.lat: float = lat
        self.lon: float = lon
        self.momento: datetime = momento

    def distancia_a(self, otra: "Posicion") -> float:
        return distancia_m(self.lat, self.lon, otra.lat, otra.lon)


class Tren(ABC):
    """Tren en circulación con su historial de posiciones y su retraso."""

    velocidad_maxima_kmh: float = VELOCIDAD_MAXIMA_KMH

    def __init__(self, id_tren: str, numero: str) -> None:
        self.id: str = id_tren
        self.numero: str = numero
        self.historial: Deque[Posicion] = deque(maxlen=40)
        self.ultimo_movimiento: Optional[datetime] = None
        self.retraso_min: Optional[int] = None
        self.estacion_anterior: Optional[str] = None
        self.estacion_siguiente: Optional[str] = None
        self.hora_llegada_siguiente: Optional[datetime] = None
        self.material: List[str] = []
        self.accesible: Optional[bool] = None
        self.visto_en: Optional[datetime] = None
        self.serie_retraso: Deque[Tuple[datetime, int]] = deque(maxlen=PUNTOS_SERIE)
        self.retraso_pendiente: Optional[int] = None

    def actualizar_retraso(self, nuevo: Optional[int]) -> None:
        if nuevo is None or self.retraso_min is None or abs(nuevo - self.retraso_min) < SALTO_RETRASO_MIN:
            self.retraso_min = nuevo if nuevo is not None else self.retraso_min
            self.retraso_pendiente = None
            return
        if self.retraso_pendiente is not None and abs(nuevo - self.retraso_pendiente) <= TOLERANCIA_CONFIRMACION_MIN:
            self.retraso_min = nuevo
            self.retraso_pendiente = None
        else:
            self.retraso_pendiente = nuevo

    def anotar_retraso(self, momento: datetime) -> None:
        if self.retraso_min is None:
            return
        if self.serie_retraso and self.serie_retraso[-1][0] >= momento:
            return
        self.serie_retraso.append((momento, self.retraso_min))

    def serie_velocidad(self) -> List[Tuple[datetime, float]]:
        puntos = list(self.historial)
        serie = []
        for anterior, actual in zip(puntos, puntos[1:]):
            segundos = (actual.momento - anterior.momento).total_seconds()
            if segundos < SEGUNDOS_MINIMOS_VELOCIDAD:
                continue
            velocidad = actual.distancia_a(anterior) / segundos * 3.6
            if velocidad <= self.velocidad_maxima_kmh:
                serie.append((actual.momento, round(velocidad)))
        return serie

    @property
    @abstractmethod
    def categoria(self) -> Categoria:
        ...

    @property
    @abstractmethod
    def producto(self) -> str:
        ...

    @property
    def posicion(self) -> Optional[Posicion]:
        return self.historial[-1] if self.historial else None

    def registrar_posicion(self, lat: float, lon: float, momento: datetime) -> None:
        nueva = Posicion(lat, lon, momento)
        actual = self.posicion
        if actual is not None and momento <= actual.momento:
            return
        if actual is None or nueva.distancia_a(actual) >= METROS_MOVIMIENTO or self.ultimo_movimiento is None:
            self.ultimo_movimiento = momento
        self.historial.append(nueva)

    @property
    def velocidad_kmh(self) -> Optional[float]:
        ultima = self.posicion
        if ultima is None:
            return None
        for anterior in reversed(list(self.historial)[:-1]):
            segundos = (ultima.momento - anterior.momento).total_seconds()
            if segundos > SEGUNDOS_MAXIMOS_VELOCIDAD:
                return None
            if segundos >= SEGUNDOS_MINIMOS_VELOCIDAD:
                velocidad = ultima.distancia_a(anterior) / segundos * 3.6
                return round(velocidad, 1) if velocidad <= self.velocidad_maxima_kmh else None
        return None

    @property
    def rumbo(self) -> Optional[float]:
        actual = self.posicion
        if actual is None:
            return None
        for anterior in reversed(list(self.historial)[:-1]):
            if actual.distancia_a(anterior) >= METROS_MOVIMIENTO:
                return round(rumbo(anterior.lat, anterior.lon, actual.lat, actual.lon))
        return None

    def segundos_parado(self, ahora: datetime) -> float:
        if self.ultimo_movimiento is None:
            return 0.0
        return max(0.0, (ahora - self.ultimo_movimiento).total_seconds())

    def sin_senal(self, ahora: datetime) -> bool:
        actual = self.posicion
        return actual is None or (ahora - actual.momento).total_seconds() > SEGUNDOS_SIN_SENAL

    @abstractmethod
    def estado(self, ahora: datetime, cerca_de_estacion: bool) -> EstadoTren:
        ...

    def puntual(self) -> Optional[bool]:
        return None if self.retraso_min is None else self.retraso_min <= MINUTOS_PUNTUAL


class TrenVisor(Tren):
    """Tren de AV, LD o MD leído del visor de Renfe."""

    def __init__(self, numero: str, codigo_producto: int) -> None:
        super().__init__(f"ld-{numero}", numero)
        self.codigo_producto: int = codigo_producto
        self.origen: Optional[str] = None
        self.destino: Optional[str] = None

    @property
    def categoria(self) -> Categoria:
        return producto(self.codigo_producto)[1]

    @property
    def producto(self) -> str:
        return producto(self.codigo_producto)[0]

    def estado(self, ahora: datetime, cerca_de_estacion: bool) -> EstadoTren:
        if self.sin_senal(ahora):
            return EstadoTren.SIN_SENAL
        if len(self.historial) < 2:
            return EstadoTren.PARADO_ESTACION if cerca_de_estacion else EstadoTren.EN_MARCHA
        if self.segundos_parado(ahora) >= SEGUNDOS_PARADO:
            return EstadoTren.PARADO_ESTACION if cerca_de_estacion else EstadoTren.PARADO_VIA
        return EstadoTren.EN_MARCHA


class TrenCercanias(Tren):
    """Tren de Cercanías leído del GTFS en tiempo real."""

    velocidad_maxima_kmh: float = VELOCIDAD_MAXIMA_CERCANIAS_KMH
    PATRON_ETIQUETA = re.compile(r"^(?P<linea>[^-]+)-(?P<numero>[^-]+)(?:-PLATF\.\((?P<via>[^)]+)\))?")

    def __init__(self, id_vehiculo: str, etiqueta: str, id_viaje: str) -> None:
        coincidencia = self.PATRON_ETIQUETA.match(etiqueta or "")
        numero = coincidencia.group("numero") if coincidencia else id_vehiculo
        super().__init__(f"cer-{id_vehiculo}", numero)
        self.id_viaje: str = id_viaje
        self.linea_etiqueta: Optional[str] = coincidencia.group("linea") if coincidencia else None
        self.via: Optional[str] = coincidencia.group("via") if coincidencia else None
        self.estado_gtfs: Optional[str] = None
        self.linea: Optional[dict] = None

    @property
    def categoria(self) -> Categoria:
        return Categoria.CERCANIAS

    @property
    def producto(self) -> str:
        return "Cercanías"

    @property
    def nombre_linea(self) -> Optional[str]:
        return (self.linea or {}).get("nombre") or self.linea_etiqueta

    def actualizar_etiqueta(self, etiqueta: str) -> None:
        coincidencia = self.PATRON_ETIQUETA.match(etiqueta or "")
        if coincidencia:
            self.linea_etiqueta = coincidencia.group("linea")
            self.via = coincidencia.group("via")

    def estado(self, ahora: datetime, cerca_de_estacion: bool) -> EstadoTren:
        if self.sin_senal(ahora):
            return EstadoTren.SIN_SENAL
        if self.estado_gtfs == "STOPPED_AT":
            return EstadoTren.PARADO_ESTACION
        if len(self.historial) < 2:
            return EstadoTren.PARADO_ESTACION if cerca_de_estacion else EstadoTren.EN_MARCHA
        if self.segundos_parado(ahora) >= 2 * SEGUNDOS_PARADO:
            return EstadoTren.PARADO_ESTACION if cerca_de_estacion else EstadoTren.PARADO_VIA
        return EstadoTren.EN_MARCHA
