"""Cálculos geográficos: distancias, distancia a un tramo de vía y rumbo."""

import math

RADIO_TIERRA_M = 6_371_000


def distancia_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Distancia en metros entre dos puntos con la fórmula del haversine."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * RADIO_TIERRA_M * math.asin(math.sqrt(a))


def distancia_a_tramo_m(lat: float, lon: float, tramo: list) -> float:
    """Distancia mínima en metros de un punto a una polilínea de vía."""
    if not tramo:
        return math.inf
    if len(tramo) == 1:
        return distancia_m(lat, lon, tramo[0][0], tramo[0][1])
    escala = 111_320 * math.cos(math.radians(lat))
    mejor = math.inf
    for (lat_a, lon_a), (lat_b, lon_b) in zip(tramo, tramo[1:]):
        ax, ay = (lon_a - lon) * escala, (lat_a - lat) * 111_320
        bx, by = (lon_b - lon) * escala, (lat_b - lat) * 111_320
        dx, dy = bx - ax, by - ay
        largo2 = dx * dx + dy * dy
        t = max(0.0, min(1.0, -(ax * dx + ay * dy) / largo2)) if largo2 else 0.0
        mejor = min(mejor, math.hypot(ax + dx * t, ay + dy * t))
    return mejor


def rumbo(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Rumbo en grados (0 a 360) para ir del primer punto al segundo."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    x = math.sin(dl) * math.cos(p2)
    y = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(x, y)) + 360) % 360
