import uuid
from datetime import datetime
from enum import Enum
from typing import List, Optional


class NivelAlerta(str, Enum):
    INFO = "info"
    AVISO = "aviso"
    CRITICA = "critica"


class Alerta:

    def __init__(self, titulo: str, mensaje: str, nivel: NivelAlerta, tipo: str = "manual") -> None:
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
        self.leida = True
        self.leida_por = usuario

    def urgente(self) -> bool:
        return self.nivel == NivelAlerta.CRITICA and not self.leida and self.activa


class AlertaTren(Alerta):

    def __init__(self, titulo: str, mensaje: str, nivel: NivelAlerta, tipo: str, tren_id: str, numero: str) -> None:
        super().__init__(titulo, mensaje, nivel, tipo)
        self.tren_id: str = tren_id
        self.numero: str = numero


class AvisoRenfe(Alerta):

    def __init__(self, id_renfe: str, texto: str, lineas: List[str], inicio: Optional[str], fin: Optional[str]) -> None:
        primera = texto.split(". ")[0][:90]
        super().__init__(primera, texto, NivelAlerta.AVISO, "aviso_renfe")
        self.id_renfe: str = id_renfe
        self.lineas: List[str] = lineas
        self.inicio: Optional[str] = inicio
        self.fin: Optional[str] = fin

    def urgente(self) -> bool:
        return False
