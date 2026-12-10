"""Modelo de la red ferroviaria: estaciones, líneas de Cercanías y viajes."""

from typing import Optional, Set

from comun.geo import distancia_m


class Estacion:
    """Estación de Renfe con sus coordenadas y servicios."""

    def __init__(self, codigo: str, nombre: str, lat: float, lon: float) -> None:
        """Crea la estación con su código, nombre y coordenadas."""
        self.codigo: str = codigo
        self.nombre: str = nombre
        self.lat: float = lat
        self.lon: float = lon
        self._servicios: Set[str] = set()

    def anadir_servicio(self, servicio: str) -> None:
        """Apunta un tipo de servicio (ld o cercanias) que para en la estación."""
        self._servicios.add(servicio)

    @property
    def servicios(self) -> list[str]:
        """Servicios que paran en la estación, ordenados."""
        return sorted(self._servicios)

    def distancia_a(self, lat: float, lon: float) -> float:
        """Distancia en metros de la estación a un punto."""
        return distancia_m(self.lat, self.lon, lat, lon)

    def __str__(self) -> str:
        """Texto legible con nombre y código."""
        return f"{self.nombre} ({self.codigo})"


class LineaCercanias:
    """Línea de Cercanías con su color."""

    def __init__(self, id_ruta: str, nombre: str, descripcion: str, color: str, color_texto: str) -> None:
        """Crea la línea con su nombre, descripción y colores en formato #rrggbb."""
        self.id: str = id_ruta
        self.nombre: str = nombre
        self.descripcion: str = " ".join(descripcion.split())
        self.color: str = f"#{color}" if color else "#7ea6c9"
        self.color_texto: str = f"#{color_texto}" if color_texto else "#ffffff"

    @property
    def nucleo(self) -> str:
        """Código del núcleo de Cercanías: los dos primeros caracteres del id."""
        return self.id[:2]

    def __str__(self) -> str:
        """Texto legible con nombre y descripción."""
        return f"{self.nombre} {self.descripcion}"


class Viaje:
    """Viaje programado de Cercanías y su línea."""

    def __init__(self, id_viaje: str, linea: Optional[LineaCercanias]) -> None:
        """Crea el viaje con su id y su línea, si se conoce."""
        self.id: str = id_viaje
        self.linea: Optional[LineaCercanias] = linea
