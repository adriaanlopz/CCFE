"""Pruebas de la construcción del mapa de la red."""

from red.services.mapa_red import categoria_producto, encadenar, forma_base, quitar_atajos, simplificar

COORDENADAS = {"A": (40.0, -4.0), "B": (40.0, -3.0), "C": (39.7, -3.5), "D": (40.0, -2.0)}


def test_categorias_de_producto():
    """Cada producto de Renfe se clasifica en av, ld o md."""
    assert [categoria_producto(n) for n in ("AVE", "Avlo", "AVANT EXP", "Intercity", "Regional", "otro")] == ["av", "av", "av", "ld", "md", "md"]


def test_atajo_largo_por_la_misma_red_se_quita():
    """Un tramo que es la suma de otros de la misma red se quita."""
    tramos = {("A", "B"): "av", ("A", "C"): "av", ("B", "C"): "av"}
    assert ("A", "B") not in quitar_atajos(tramos, COORDENADAS)


def test_atajo_no_se_quita_si_el_rodeo_es_de_otra_red():
    """Un tramo no se quita si el rodeo es por una red más lenta."""
    tramos = {("A", "B"): "av", ("A", "C"): "md", ("B", "C"): "md"}
    assert ("A", "B") in quitar_atajos(tramos, COORDENADAS)


def test_encadena_tramos_seguidos():
    """Los tramos seguidos de una categoría se unen en una sola cadena."""
    cadenas = encadenar({("A", "B"): "av", ("B", "D"): "av", ("A", "C"): "md"})
    av = [c for cat, c in cadenas if cat == "av"]
    assert len(av) == 1 and set(av[0]) == {"A", "B", "D"} and av[0][1] == "B"


def test_simplificar_conserva_extremos_y_curvas():
    """Simplificar una recta deja sus extremos y una curva conserva el codo."""
    recta = [(40.0, -3.0 + i * 0.001) for i in range(100)]
    assert simplificar(recta) == [recta[0], recta[-1]]
    codo = recta + [(40.0 + i * 0.001, -2.901) for i in range(1, 50)]
    assert len(simplificar(codo)) == 3


def test_forma_invertida():
    """Se reconoce el sufijo _INV de las formas invertidas."""
    assert forma_base("10_C1_INV") == ("10_C1", True) and forma_base("10_C1") == ("10_C1", False)
