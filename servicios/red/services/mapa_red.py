"""Construcción del mapa de la red: tramos entre estaciones, limpieza de atajos y líneas."""

import heapq
import math
from collections import defaultdict
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

from comun.geo import distancia_m

Punto = Tuple[float, float]
Tramo = Tuple[str, str]

CATEGORIA_PRODUCTO = {
    "AVE": "av", "AVLO": "av", "AVANT": "av", "AVANT EXP": "av", "EUROMED": "av",
    "INTERCITY": "ld", "ALVIA": "ld", "TRENCELTA": "ld", "TRENHOTEL": "ld", "TALGO": "ld",
    "REGIONAL": "md", "REGIONAL EXPRES": "md", "MD": "md",
}
PRIORIDAD = {"av": 0, "ld": 1, "md": 2}
RODEO_MAXIMO = 1.25
RODEO_MISMA_CATEGORIA = 1.6
TOLERANCIA_M = 12.0
DECIMALES = 5


def categoria_producto(nombre: str) -> str:
    """Devuelve la categoría (av, ld o md) de un producto de Renfe."""
    return CATEGORIA_PRODUCTO.get(" ".join(nombre.upper().split()), "md")


def tramos_ld(recorridos: Iterable[Tuple[Sequence[str], str]], coordenadas: Dict[str, Punto]) -> Dict[Tramo, str]:
    """Saca los tramos entre paradas consecutivas, quedándose con la categoría más rápida."""
    tramos: Dict[Tramo, str] = {}
    for paradas, categoria in recorridos:
        for a, b in zip(paradas, paradas[1:]):
            if a == b or a not in coordenadas or b not in coordenadas:
                continue
            clave = (a, b) if a < b else (b, a)
            previa = tramos.get(clave)
            if previa is None or PRIORIDAD[categoria] < PRIORIDAD[previa]:
                tramos[clave] = categoria
    return tramos


def _longitud(coordenadas: Dict[str, Punto], a: str, b: str) -> float:
    """Longitud en metros de un tramo entre dos estaciones."""
    return distancia_m(*coordenadas[a], *coordenadas[b])


def _hay_rodeo(grafo: Dict[str, Dict[str, Tuple[float, str]]], a: str, b: str, limite: float, peor_categoria: int) -> bool:
    """Indica si hay otro camino entre a y b más corto que el límite (Dijkstra)."""
    mejor = {a: 0.0}
    cola = [(0.0, a)]
    while cola:
        distancia, nodo = heapq.heappop(cola)
        if nodo == b:
            return True
        if distancia > mejor.get(nodo, math.inf):
            continue
        for vecino, (peso, categoria) in grafo[nodo].items():
            if (nodo == a and vecino == b) or PRIORIDAD[categoria] > peor_categoria:
                continue
            nueva = distancia + peso
            if nueva <= limite and nueva < mejor.get(vecino, math.inf):
                mejor[vecino] = nueva
                heapq.heappush(cola, (nueva, vecino))
    return False


def quitar_atajos(tramos: Dict[Tramo, str], coordenadas: Dict[str, Punto]) -> Dict[Tramo, str]:
    """Quita los tramos largos que en realidad son la suma de otros más cortos."""
    grafo: Dict[str, Dict[str, Tuple[float, str]]] = defaultdict(dict)
    for (a, b), categoria in tramos.items():
        longitud = _longitud(coordenadas, a, b)
        grafo[a][b] = (longitud, categoria)
        grafo[b][a] = (longitud, categoria)
    restantes = dict(tramos)
    for (a, b) in sorted(tramos, key=lambda t: -grafo[t[0]][t[1]][0]):
        longitud, categoria = grafo[a][b]
        if _hay_rodeo(grafo, a, b, longitud * RODEO_MAXIMO, PRIORIDAD["md"]) or \
                _hay_rodeo(grafo, a, b, longitud * RODEO_MISMA_CATEGORIA, PRIORIDAD[categoria]):
            del grafo[a][b], grafo[b][a], restantes[(a, b)]
    return restantes


def encadenar(tramos: Dict[Tramo, str]) -> List[Tuple[str, List[str]]]:
    """Une los tramos en cadenas largas para dibujar menos líneas."""
    cadenas: List[Tuple[str, List[str]]] = []
    for categoria in PRIORIDAD:
        vecinos: Dict[str, List[str]] = defaultdict(list)
        for (a, b), c in tramos.items():
            if c == categoria:
                vecinos[a].append(b)
                vecinos[b].append(a)
        usados = set()

        def recorrer(inicio: str, siguiente: str) -> List[str]:
            """Sigue la cadena desde un tramo mientras las estaciones tengan solo dos vecinos."""
            camino = [inicio, siguiente]
            usados.add(frozenset((inicio, siguiente)))
            while len(vecinos[camino[-1]]) == 2:
                proximo = next((v for v in vecinos[camino[-1]] if frozenset((camino[-1], v)) not in usados), None)
                if proximo is None:
                    break
                usados.add(frozenset((camino[-1], proximo)))
                camino.append(proximo)
            return camino

        for nodo in sorted(vecinos, key=lambda n: len(vecinos[n]) == 2):
            for vecino in vecinos[nodo]:
                if frozenset((nodo, vecino)) not in usados:
                    cadenas.append((categoria, recorrer(nodo, vecino)))
    return cadenas


def simplificar(puntos: List[Punto], tolerancia_m: float = TOLERANCIA_M) -> List[Punto]:
    """Simplifica una línea con el algoritmo de Douglas-Peucker."""
    if len(puntos) < 3:
        return list(puntos)
    lat0 = math.radians(sum(p[0] for p in puntos) / len(puntos))
    escala = (111320.0 * math.cos(lat0), 110540.0)
    planos = [(p[1] * escala[0], p[0] * escala[1]) for p in puntos]
    conservar = [False] * len(puntos)
    conservar[0] = conservar[-1] = True
    pila = [(0, len(puntos) - 1)]
    while pila:
        inicio, fin = pila.pop()
        (x1, y1), (x2, y2) = planos[inicio], planos[fin]
        dx, dy = x2 - x1, y2 - y1
        largo = math.hypot(dx, dy)
        peor, indice = 0.0, None
        for i in range(inicio + 1, fin):
            x, y = planos[i]
            distancia = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / largo if largo else math.hypot(x - x1, y - y1)
            if distancia > peor:
                peor, indice = distancia, i
        if indice is not None and peor > tolerancia_m:
            conservar[indice] = True
            pila.extend(((inicio, indice), (indice, fin)))
    return [p for p, c in zip(puntos, conservar) if c]


def redondear(puntos: Iterable[Punto]) -> List[List[float]]:
    """Redondea las coordenadas a 5 decimales para aligerar el mapa."""
    return [[round(lat, DECIMALES), round(lon, DECIMALES)] for lat, lon in puntos]


def forma_base(id_forma: str) -> Tuple[str, bool]:
    """Quita el sufijo _INV de una forma e indica si lo tenía."""
    return (id_forma[:-4], True) if id_forma.endswith("_INV") else (id_forma, False)


def lineas_cercanias(puntos_por_forma: Dict[str, List[Punto]], linea_por_forma: Dict[str, dict]) -> List[dict]:
    """Construye las líneas de Cercanías del mapa a partir de sus formas."""
    lineas = []
    bases = {forma_base(f)[0] for f in puntos_por_forma}
    for base in sorted(bases):
        invertida = base not in puntos_por_forma
        id_forma = f"{base}_INV" if invertida else base
        puntos = puntos_por_forma[id_forma]
        if invertida:
            puntos = list(reversed(puntos))
        linea = linea_por_forma.get(id_forma) or linea_por_forma.get(f"{base}_INV") or {}
        if linea.get("nombre", "").upper() == "BUS" or len(puntos) < 2:
            continue
        lineas.append({
            "id": base, "categoria": "cercanias", "nombre": linea.get("nombre") or base.split("_", 1)[-1],
            "color": linea.get("color"), "nucleo": base.split("_", 1)[0], "coords": redondear(simplificar(puntos)),
        })
    return lineas


def lineas_ld(tramos: Dict[Tramo, str], coordenadas: Dict[str, Punto]) -> List[dict]:
    """Construye las líneas de larga y media distancia del mapa."""
    return [{"id": f"{categoria}-{i}", "categoria": categoria, "paradas": camino,
             "coords": redondear(coordenadas[c] for c in camino)}
            for i, (categoria, camino) in enumerate(encadenar(tramos))]


def construir_mapa(recorridos_ld: Iterable[Tuple[Sequence[str], str]], coordenadas_ld: Dict[str, Punto],
                   puntos_por_forma: Optional[Dict[str, List[Punto]]] = None,
                   linea_por_forma: Optional[Dict[str, dict]] = None) -> dict:
    """Construye el mapa completo con las líneas de todas las categorías."""
    tramos = quitar_atajos(tramos_ld(recorridos_ld, coordenadas_ld), coordenadas_ld)
    lineas = lineas_ld(tramos, coordenadas_ld)
    lineas += lineas_cercanias(puntos_por_forma or {}, linea_por_forma or {})
    return {"tramos_ld": len(tramos), "lineas": lineas}
