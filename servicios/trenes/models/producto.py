"""Productos comerciales de Renfe y su categoría (AV, LD, MD o Cercanías)."""

from enum import Enum


class Categoria(str, Enum):
    """Tipo de tren: alta velocidad, larga y media distancia o cercanías."""
    ALTA_VELOCIDAD = "av"
    LARGA_DISTANCIA = "ld"
    MEDIA_DISTANCIA = "md"
    CERCANIAS = "cercanias"

    @property
    def texto(self) -> str:
        """Nombre legible de la categoría."""
        return {"av": "Alta Velocidad", "ld": "Larga Distancia", "md": "Media Distancia", "cercanias": "Cercanías"}[self.value]


PRODUCTOS = {
    0: ("Servicio", Categoria.MEDIA_DISTANCIA),
    2: ("AVE", Categoria.ALTA_VELOCIDAD),
    3: ("Avant", Categoria.MEDIA_DISTANCIA),
    4: ("Talgo", Categoria.LARGA_DISTANCIA),
    5: ("Altaria", Categoria.LARGA_DISTANCIA),
    7: ("Diurno", Categoria.LARGA_DISTANCIA),
    8: ("Estrella", Categoria.LARGA_DISTANCIA),
    9: ("Trenhotel", Categoria.LARGA_DISTANCIA),
    10: ("Euromed", Categoria.LARGA_DISTANCIA),
    11: ("Alvia", Categoria.LARGA_DISTANCIA),
    13: ("Intercity", Categoria.LARGA_DISTANCIA),
    14: ("Andalucía Exprés", Categoria.MEDIA_DISTANCIA),
    15: ("Catalunya Exprés", Categoria.MEDIA_DISTANCIA),
    16: ("Media Distancia", Categoria.MEDIA_DISTANCIA),
    18: ("Regional", Categoria.MEDIA_DISTANCIA),
    19: ("Regional Exprés", Categoria.MEDIA_DISTANCIA),
    20: ("TRD", Categoria.MEDIA_DISTANCIA),
    21: ("Cercanías", Categoria.CERCANIAS),
    22: ("Histórico", Categoria.MEDIA_DISTANCIA),
    23: ("Turístico", Categoria.MEDIA_DISTANCIA),
    24: ("AV City", Categoria.LARGA_DISTANCIA),
    25: ("AVE TGV", Categoria.ALTA_VELOCIDAD),
    27: ("Euskotren", Categoria.MEDIA_DISTANCIA),
    28: ("AVLO", Categoria.ALTA_VELOCIDAD),
    29: ("Temático", Categoria.MEDIA_DISTANCIA),
}


def producto(codigo: int) -> tuple[str, Categoria]:
    """Devuelve el nombre y la categoría de un código de producto de Renfe."""
    return PRODUCTOS.get(codigo, (f"Producto {codigo}", Categoria.MEDIA_DISTANCIA))
