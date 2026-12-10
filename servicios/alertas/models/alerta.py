"""Modelo de alertas: alerta general, alerta de un tren y aviso oficial de Renfe."""

import uuid
from datetime import datetime
from enum import Enum
from typing import List, Optional


class NivelAlerta(str, Enum):
    """Gravedad de una alerta."""
    INFO = "info"
    AVISO = "aviso"
    CRITICA = "critica"


class Alerta:
    """Aviso del centro de control con su nivel y si se ha leído."""

    def __init__(self, titulo: str, mensaje: str, nivel: NivelAlerta, tipo: str = "manual") -> None:
        """Crea la alerta sin leer, con su fecha y su nivel."""
        self.id: str = str(uuid.uuid4())
        self.tipo: str = tipo
        self.titulo: str = titulo
        self.mensaje: str = mensaje
        self.nivel: NivelAlerta = nivel
        self.fecha: datetime = datetime.now()
        self.leida: bool = False
        self.leida_por: Optional[str] = None
        self.activa: bool = True

    def marcar_leida(self, usuario: str) -> None:
        """Marca la alerta como leída y guarda quién la leyó."""
        self.leida = True
        self.leida_por = usuario

    def urgente(self) -> bool:
        """Una alerta es urgente si es crítica, sigue activa y nadie la ha leído."""
        return self.nivel == NivelAlerta.CRITICA and not self.leida and self.activa


class AlertaTren(Alerta):
    """Alerta ligada a un tren concreto."""

    def __init__(self, titulo: str, mensaje: str, nivel: NivelAlerta, tipo: str, tren_id: str, numero: str) -> None:
        """Crea una alerta asociada a un tren por su id y su número."""
        super().__init__(titulo, mensaje, nivel, tipo)
        self.tren_id: str = tren_id
        self.numero: str = numero


class AvisoRenfe(Alerta):
    """Aviso oficial de Renfe sobre una o varias líneas."""

    def __init__(self, id_renfe: str, texto: str, lineas: List[str], inicio: Optional[str], fin: Optional[str]) -> None:
        """Crea un aviso de Renfe; el título es la primera frase del texto."""
        primera = texto.split(". ")[0][:90]
        super().__init__(primera, texto, NivelAlerta.AVISO, "aviso_renfe")
        self.id_renfe: str = id_renfe
        self.lineas: List[str] = lineas
        self.inicio: Optional[str] = inicio
        self.fin: Optional[str] = fin

    def urgente(self) -> bool:
        """Los avisos de Renfe nunca se consideran urgentes."""
        return False
