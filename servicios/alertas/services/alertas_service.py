"""Lógica del servicio de alertas: alta, lectura y sincronización de avisos de Renfe."""

from typing import Dict, List, Optional

from alertas.models.alerta import Alerta, AlertaTren, AvisoRenfe, NivelAlerta

MAXIMO_ALERTAS = 500


class AlertasService:
    """Guarda las alertas y sincroniza los avisos oficiales de Renfe."""

    def __init__(self) -> None:
        """Crea los almacenes en memoria de alertas y avisos."""
        self.alertas: Dict[str, Alerta] = {}
        self.avisos: Dict[str, AvisoRenfe] = {}

    def crear(self, tipo: str, nivel: NivelAlerta, titulo: str, mensaje: str, tren_id: Optional[str] = None, numero: Optional[str] = None) -> Alerta:
        """Crea una alerta (de tren si llega tren_id) y conserva solo las 500 más recientes."""
        if tren_id:
            alerta: Alerta = AlertaTren(titulo, mensaje, nivel, tipo, tren_id, numero or "")
        else:
            alerta = Alerta(titulo, mensaje, nivel, tipo)
        self.alertas[alerta.id] = alerta
        while len(self.alertas) > MAXIMO_ALERTAS:
            del self.alertas[next(iter(self.alertas))]
        return alerta

    def listar(self, tipo: Optional[str] = None, nivel: Optional[NivelAlerta] = None, solo_sin_leer: bool = False, limite: int = 100) -> List[Alerta]:
        """Devuelve las alertas de la más reciente a la más antigua, con los filtros indicados."""
        lista = [a for a in reversed(list(self.alertas.values()))
                 if (tipo is None or a.tipo == tipo) and (nivel is None or a.nivel == nivel) and (not solo_sin_leer or not a.leida)]
        return lista[:limite]

    def marcar_leida(self, id_alerta: str, usuario: str) -> Alerta:
        """Marca una alerta como leída; KeyError si no existe."""
        alerta = self.alertas.get(id_alerta)
        if alerta is None:
            raise KeyError(id_alerta)
        alerta.marcar_leida(usuario)
        return alerta

    def marcar_todas(self, usuario: str) -> int:
        """Marca como leídas todas las pendientes y devuelve cuántas eran."""
        pendientes = [a for a in self.alertas.values() if not a.leida]
        for alerta in pendientes:
            alerta.marcar_leida(usuario)
        return len(pendientes)

    def sincronizar_avisos(self, avisos: List[dict]) -> dict:
        """Añade los avisos nuevos, quita los retirados y devuelve el recuento."""
        recibidos = {a["id"]: a for a in avisos if a.get("id")}
        nuevos = [i for i in recibidos if i not in self.avisos]
        retirados = [i for i in self.avisos if i not in recibidos]
        for id_renfe in nuevos:
            datos = recibidos[id_renfe]
            self.avisos[id_renfe] = AvisoRenfe(id_renfe, datos.get("texto", ""), datos.get("lineas", []), datos.get("inicio"), datos.get("fin"))
        for id_renfe in retirados:
            del self.avisos[id_renfe]
        return {"nuevos": len(nuevos), "retirados": len(retirados), "activos": len(self.avisos)}

    def listar_avisos(self, linea: Optional[str] = None) -> List[AvisoRenfe]:
        """Lista los avisos, filtrados por línea, del más reciente al más antiguo."""
        lista = [a for a in self.avisos.values() if linea is None or any(l.startswith(linea) for l in a.lineas)]
        return sorted(lista, key=lambda a: a.inicio or "", reverse=True)

    def resumen(self) -> dict:
        """Devuelve los contadores de alertas y de avisos activos."""
        todas = list(self.alertas.values())
        return {
            "total": len(todas),
            "sin_leer": sum(not a.leida for a in todas),
            "urgentes": sum(a.urgente() for a in todas),
            "por_nivel": {n.value: sum(a.nivel == n for a in todas) for n in NivelAlerta},
            "avisos_renfe": len(self.avisos),
        }
