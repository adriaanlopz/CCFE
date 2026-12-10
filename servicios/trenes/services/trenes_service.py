"""Lógica del servicio de trenes: seguimiento en tiempo real, estados, afectados y alertas."""

import logging
import re
from collections import deque
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Tuple

from comun.clientes import ServicioNoDisponible
from comun.geo import distancia_a_tramo_m, distancia_m, rumbo
from trenes.models.producto import Categoria
from trenes.models.tren import METROS_CERCA_ESTACION, EstadoTren, Tren, TrenCercanias, TrenVisor
from trenes.services.fuentes import LectorFuentes

log = logging.getLogger("ccfe.trenes")
UMBRALES_RETRASO = ((60, "critica"), (30, "aviso"))
SEGUNDOS_AVISO_PARADO_VIA = 300
MINUTOS_OLVIDO = 15
PUNTOS_ESTELA = 8
PUNTOS_SERIE_RED = 240
PATRON_RUTA = re.compile(r"^(?P<nucleo>\d{2})T\d{4}(?P<linea>.+)$")


def corregir_medianoche(segundos: int) -> int:
    """Corrige retrasos que cruzan la medianoche y saldrían de casi 24 horas."""
    if segundos > 43200:
        return segundos - 86400
    if segundos < -43200:
        return segundos + 86400
    return segundos


def entero(valor) -> Optional[int]:
    """Convierte un valor a entero, o None si no se puede."""
    try:
        return int(str(valor).strip())
    except (TypeError, ValueError):
        return None


class TrenesService:
    """Sigue los trenes en tiempo real, calcula su estado y genera las alertas."""

    def __init__(self, lector: LectorFuentes, clientes=None) -> None:
        """Crea el servicio vacío con el lector de fuentes y los clientes de otros servicios."""
        self.lector: LectorFuentes = lector
        self.clientes = clientes
        self.trenes: Dict[str, Tren] = {}
        self.recorridos: Dict[str, dict] = {}
        self.estaciones: Dict[str, dict] = {}
        self.lineas: Dict[str, dict] = {}
        self.avisos: List[dict] = []
        self.actualizado_en: Optional[datetime] = None
        self.ciclos: int = 0
        self._retraso_avisado: Dict[str, int] = {}
        self._parado_avisado: set = set()
        self._fuentes_caidas: set = set()
        self.serie: deque = deque(maxlen=PUNTOS_SERIE_RED)
        self.incidencias: List[dict] = []
        self.afectacion: Dict[str, List[dict]] = {}

    def actualizar(self, ahora: Optional[datetime] = None) -> List[dict]:
        """Hace un ciclo completo: lee las fuentes, actualiza los trenes y envía las alertas."""
        ahora = ahora or datetime.now()
        eventos: List[dict] = []
        vistos_ld = self._leer_visor(ahora)
        vistos_cer = self._leer_cercanias(ahora)
        self._leer_avisos()
        self._olvidar(ahora, vistos_ld, vistos_cer)
        self._resolver_nombres()
        self._leer_incidencias()
        eventos += self._eventos_fuentes()
        eventos += self._eventos_trenes(ahora, silencioso=self.ciclos == 0)
        if self.ciclos == 0 and self.trenes:
            eventos.append({"tipo": "sistema", "nivel": "info", "titulo": "Monitorización iniciada",
                            "mensaje": f"{len(self.trenes)} trenes en circulación al arrancar"})
        self.ciclos += 1
        self.actualizado_en = ahora
        for tren in list(self.trenes.values()):
            if tren.visto_en == ahora:
                tren.anotar_retraso(ahora)
        self._anotar_serie(ahora)
        self._enviar(eventos)
        return eventos

    def _anotar_serie(self, ahora: datetime) -> None:
        """Guarda los totales del ciclo para la gráfica de evolución."""
        resumen = self._resumen()
        self.serie.append({
            "t": ahora.isoformat(timespec="seconds"), "total": resumen["total"],
            "en_marcha": resumen["por_estado"]["en_marcha"], "parado_estacion": resumen["por_estado"]["parado_estacion"],
            "parado_via": resumen["por_estado"]["parado_via"],
            "puntualidad": resumen["puntualidad"], "retraso_medio": resumen["retraso_medio"],
        })

    def _leer_visor(self, ahora: datetime) -> Optional[set]:
        """Lee la flota de AV, LD y MD y actualiza esos trenes; devuelve los vistos."""
        try:
            flota = self.lector.leer("flota")
        except Exception:
            return None
        try:
            recorridos = self.lector.leer("recorridos")
            self.recorridos = {str(r.get("idTren")): r for r in recorridos.get("trenes", [])}
        except Exception:
            pass
        vistos = set()
        for dato in flota.get("trenes", []):
            numero = str(dato.get("codComercial", "")).strip()
            if not numero or dato.get("latitud") is None:
                continue
            tren = self.trenes.get(f"ld-{numero}")
            if not isinstance(tren, TrenVisor):
                tren = TrenVisor(numero, entero(dato.get("codProduct")) or 0)
                self.trenes[tren.id] = tren
            tren.codigo_producto = entero(dato.get("codProduct")) or tren.codigo_producto
            momento = datetime.fromtimestamp(dato["time"]) if dato.get("time") else ahora
            if self.lector.modo == "grabado":
                momento = ahora
            tren.registrar_posicion(float(dato["latitud"]), float(dato["longitud"]), momento)
            if self.lector.modo == "grabado":
                tren.ultimo_movimiento = ahora
            tren.actualizar_retraso(entero(dato.get("ultRetraso")))
            tren.estacion_anterior = dato.get("codEstAnt")
            tren.estacion_siguiente = dato.get("codEstSig")
            tren.origen = dato.get("codOrigen")
            tren.destino = dato.get("codDestino")
            tren.material = [m.strip() for m in str(dato.get("mat") or "").split(",") if m.strip()]
            tren.accesible = dato.get("accesible")
            try:
                tren.hora_llegada_siguiente = datetime.fromisoformat(dato["horaLlegadaSigEst"]) if dato.get("horaLlegadaSigEst") else None
            except ValueError:
                tren.hora_llegada_siguiente = None
            tren.visto_en = ahora
            vistos.add(tren.id)
        return vistos

    def _leer_cercanias(self, ahora: datetime) -> Optional[set]:
        """Lee posiciones y retrasos de Cercanías y actualiza esos trenes; devuelve los vistos."""
        try:
            posiciones = self.lector.leer("posiciones")
        except Exception:
            return None
        retrasos: Dict[str, int] = {}
        try:
            for entidad in self.lector.leer("retrasos").get("entity", []):
                actualizacion = entidad.get("tripUpdate", {})
                id_viaje = actualizacion.get("trip", {}).get("tripId")
                segundos = actualizacion.get("delay")
                if segundos is None:
                    paradas = actualizacion.get("stopTimeUpdate") or [{}]
                    segundos = (paradas[0].get("arrival") or paradas[0].get("departure") or {}).get("delay")
                if id_viaje and segundos is not None:
                    retrasos[id_viaje] = round(corregir_medianoche(int(segundos)) / 60)
        except Exception:
            pass
        vistos = set()
        for entidad in posiciones.get("entity", []):
            vehiculo = entidad.get("vehicle", {})
            posicion = vehiculo.get("position") or {}
            if posicion.get("latitude") is None:
                continue
            info = vehiculo.get("vehicle") or {}
            id_viaje = (vehiculo.get("trip") or {}).get("tripId", "")
            id_vehiculo = info.get("id") or entidad.get("id", id_viaje)
            tren = self.trenes.get(f"cer-{id_vehiculo}")
            if not isinstance(tren, TrenCercanias):
                tren = TrenCercanias(id_vehiculo, info.get("label", ""), id_viaje)
                self.trenes[tren.id] = tren
            tren.id_viaje = id_viaje
            tren.actualizar_etiqueta(info.get("label", ""))
            momento = datetime.fromtimestamp(int(vehiculo["timestamp"])) if vehiculo.get("timestamp") and self.lector.modo == "directo" else ahora
            tren.registrar_posicion(float(posicion["latitude"]), float(posicion["longitude"]), momento)
            if self.lector.modo == "grabado":
                tren.ultimo_movimiento = ahora
            tren.estado_gtfs = vehiculo.get("currentStatus")
            tren.estacion_siguiente = vehiculo.get("stopId")
            tren.actualizar_retraso(retrasos.get(id_viaje))
            tren.visto_en = ahora
            vistos.add(tren.id)
        return vistos

    def _leer_avisos(self) -> None:
        """Lee los avisos de Renfe y, si cambian, los envía al servicio de alertas."""
        try:
            datos = self.lector.leer("avisos")
        except Exception:
            return
        avisos = []
        for entidad in datos.get("entity", []):
            alerta = entidad.get("alert", {})
            textos = (alerta.get("descriptionText") or alerta.get("headerText") or {}).get("translation", [])
            texto = next((t.get("text", "") for t in textos if t.get("language") in ("es", None)), textos[0].get("text", "") if textos else "")
            lineas = set()
            for afectada in alerta.get("informedEntity", []):
                coincidencia = PATRON_RUTA.match(afectada.get("routeId", ""))
                if coincidencia:
                    lineas.add(f"{coincidencia.group('linea')} ({coincidencia.group('nucleo')})")
            periodo = (alerta.get("activePeriod") or [{}])[0]
            avisos.append({
                "id": entidad.get("id"), "texto": texto.strip(), "lineas": sorted(lineas),
                "inicio": datetime.fromtimestamp(int(periodo["start"])).isoformat() if periodo.get("start") else None,
                "fin": datetime.fromtimestamp(int(periodo["end"])).isoformat() if periodo.get("end") else None,
            })
        cambiados = {a["id"] for a in avisos} != {a["id"] for a in self.avisos}
        self.avisos = avisos
        if self.clientes is not None and cambiados:
            try:
                self.clientes.sincronizar_avisos(avisos)
            except ServicioNoDisponible:
                pass

    def _olvidar(self, ahora: datetime, vistos_ld: Optional[set], vistos_cer: Optional[set]) -> None:
        """Quita los trenes que llevan 15 minutos sin aparecer en su fuente."""
        limite = ahora - timedelta(minutes=MINUTOS_OLVIDO)
        for id_tren in list(self.trenes):
            tren = self.trenes[id_tren]
            vistos = vistos_ld if isinstance(tren, TrenVisor) else vistos_cer
            if vistos is not None and id_tren not in vistos and (tren.visto_en is None or tren.visto_en < limite):
                del self.trenes[id_tren]
                self._retraso_avisado.pop(id_tren, None)
                self._parado_avisado.discard(id_tren)

    def _leer_incidencias(self) -> None:
        """Lee las incidencias activas y calcula a qué trenes afecta cada una."""
        leer = getattr(self.clientes, "incidencias_activas", None)
        if leer is None:
            return
        try:
            self.incidencias = leer()
        except Exception as error:
            log.warning("No se pudieron leer las incidencias: %s", error)
            return
        afectacion: Dict[str, List[dict]] = {}
        for incidencia in self.incidencias:
            resumen = {"id": incidencia["id"], "titulo": incidencia["titulo"], "tipo_texto": incidencia.get("tipo_texto"),
                       "gravedad": incidencia["gravedad"], "tramo": incidencia.get("tramo"), "retraso_estimado": incidencia.get("retraso_estimado", 0)}
            geometria = {"estaciones": [incidencia["desde"]["codigo"]] + ([incidencia["hasta"]["codigo"]] if incidencia.get("hasta") else []),
                         "tramo": [[incidencia["desde"]["lat"], incidencia["desde"]["lon"]]] + ([[incidencia["hasta"]["lat"], incidencia["hasta"]["lon"]]] if incidencia.get("hasta") else []),
                         "radio_m": incidencia.get("radio_m", 1500)}
            for afectado in self.afectados(**geometria):
                afectacion.setdefault(afectado["id"], []).append({**resumen, "motivo": afectado["motivo"]})
        self.afectacion = afectacion

    def afectados(self, estaciones: List[str], tramo: List[List[float]], radio_m: int = 1500) -> List[dict]:
        """Devuelve los trenes en la zona, con próxima parada en ella o con recorrido por el tramo."""
        codigos = {c.lstrip("0") for c in estaciones if c}
        resultado = []
        for tren in list(self.trenes.values()):
            motivo = None
            posicion = tren.posicion
            if posicion is not None and distancia_a_tramo_m(posicion.lat, posicion.lon, tramo) <= radio_m:
                motivo = "Está ahora en la zona de la incidencia"
            elif (tren.estacion_siguiente or "").lstrip("0") in codigos:
                motivo = f"Su próxima parada es {self.nombre_estacion(tren.estacion_siguiente)}"
            elif isinstance(tren, TrenVisor):
                pendientes = {(p["codigo"] or "").lstrip("0") for p in self.recorrido(tren)[0] if not p["pasada"]}
                if codigos and (codigos <= pendientes if len(codigos) > 1 else codigos & pendientes):
                    motivo = "Su recorrido pasa por el tramo"
            if motivo:
                resultado.append({"id": tren.id, "titulo": self.titulo(tren), "categoria": tren.categoria.value,
                                  "estado": self.estado_de(tren).value, "retraso_min": tren.retraso_min, "motivo": motivo})
        return resultado

    def _resolver_nombres(self) -> None:
        """Pide al servicio de red los nombres de estaciones y líneas que faltan."""
        if self.clientes is None:
            return
        codigos, viajes = set(), set()
        for tren in self.trenes.values():
            for codigo in (tren.estacion_anterior, tren.estacion_siguiente, getattr(tren, "origen", None), getattr(tren, "destino", None)):
                if codigo and codigo not in self.estaciones:
                    codigos.add(codigo)
            if isinstance(tren, TrenVisor):
                for parada in self.recorridos.get(tren.numero, {}).get("estaciones", []):
                    if parada.get("p") and parada["p"] not in self.estaciones:
                        codigos.add(parada["p"])
            if isinstance(tren, TrenCercanias) and tren.id_viaje and tren.id_viaje not in self.lineas:
                viajes.add(tren.id_viaje)
        if not codigos and not viajes:
            return
        try:
            respuesta = self.clientes.resolver(sorted(codigos), sorted(viajes))
        except ServicioNoDisponible:
            return
        self.estaciones.update(respuesta.get("estaciones", {}))
        self.lineas.update(respuesta.get("viajes", {}))
        for tren in self.trenes.values():
            if isinstance(tren, TrenCercanias):
                tren.linea = self.lineas.get(tren.id_viaje)

    def cerca_de_estacion(self, tren: Tren) -> bool:
        """Indica si el tren está a menos de 600 m de su estación anterior o siguiente."""
        posicion = tren.posicion
        if posicion is None:
            return False
        for codigo in (tren.estacion_anterior, tren.estacion_siguiente):
            estacion = self.estaciones.get(codigo or "")
            if estacion and distancia_m(posicion.lat, posicion.lon, estacion["lat"], estacion["lon"]) <= METROS_CERCA_ESTACION:
                return True
        return False

    def estado_de(self, tren: Tren, ahora: Optional[datetime] = None) -> EstadoTren:
        """Calcula el estado actual de un tren."""
        return tren.estado(ahora or self.actualizado_en or datetime.now(), self.cerca_de_estacion(tren))

    def _eventos_fuentes(self) -> List[dict]:
        """Genera alertas cuando una fuente de Renfe cae o se recupera."""
        eventos = []
        for nombre, estado in self.lector.estados.items():
            if nombre == "recorridos":
                continue
            if not estado.disponible and estado.ultimo_error and nombre not in self._fuentes_caidas:
                self._fuentes_caidas.add(nombre)
                eventos.append({"tipo": "fuente", "nivel": "critica", "titulo": f"Fuente {nombre} sin datos",
                                "mensaje": f"No se pueden leer los datos de Renfe ({nombre}): {estado.ultimo_error}"})
            elif estado.disponible and nombre in self._fuentes_caidas:
                self._fuentes_caidas.discard(nombre)
                eventos.append({"tipo": "fuente", "nivel": "info", "titulo": f"Fuente {nombre} recuperada",
                                "mensaje": f"Vuelven a llegar datos de {nombre}"})
        return eventos

    def _eventos_trenes(self, ahora: datetime, silencioso: bool) -> List[dict]:
        """Genera alertas de retraso (30 y 60 min) y de tren parado en vía más de 5 min."""
        eventos = []
        for tren in self.trenes.values():
            retraso = tren.retraso_min or 0
            for umbral, nivel in UMBRALES_RETRASO:
                if retraso >= umbral:
                    if self._retraso_avisado.get(tren.id, 0) < umbral:
                        self._retraso_avisado[tren.id] = umbral
                        if not silencioso:
                            eventos.append(self._evento(tren, "retraso", nivel, f"{self.titulo(tren)} con {retraso} min de retraso",
                                                        f"Retraso de {retraso} min {self.tramo(tren)}"))
                    break
            estado = self.estado_de(tren, ahora)
            if estado == EstadoTren.PARADO_VIA and tren.segundos_parado(ahora) >= SEGUNDOS_AVISO_PARADO_VIA:
                if tren.id not in self._parado_avisado:
                    self._parado_avisado.add(tren.id)
                    minutos = round(tren.segundos_parado(ahora) / 60)
                    eventos.append(self._evento(tren, "parado_via", "critica", f"{self.titulo(tren)} parado en vía",
                                                f"Lleva {minutos} min detenido fuera de estación {self.tramo(tren)}"))
            elif estado == EstadoTren.EN_MARCHA:
                self._parado_avisado.discard(tren.id)
        return eventos

    def _evento(self, tren: Tren, tipo: str, nivel: str, titulo: str, mensaje: str) -> dict:
        """Construye el diccionario de una alerta ligada a un tren."""
        return {"tipo": tipo, "nivel": nivel, "titulo": titulo, "mensaje": mensaje, "tren_id": tren.id, "numero": tren.numero}

    def _enviar(self, eventos: List[dict]) -> None:
        """Envía las alertas al servicio de alertas; si no responde, las descarta."""
        if self.clientes is None:
            return
        for evento in eventos:
            try:
                self.clientes.crear_alerta(evento)
            except ServicioNoDisponible:
                log.warning("Alertas no disponible: se pierde el evento %s", evento.get("titulo"))
                return

    def nombre_estacion(self, codigo: Optional[str]) -> Optional[str]:
        """Devuelve el nombre de una estación, o su código si no se conoce."""
        if not codigo:
            return None
        return self.estaciones.get(codigo, {}).get("nombre", codigo)

    def titulo(self, tren: Tren) -> str:
        """Texto corto del tren: producto y número, o línea y número en Cercanías."""
        if isinstance(tren, TrenCercanias):
            return f"Cercanías {tren.nombre_linea or ''} {tren.numero}".replace("  ", " ")
        return f"{tren.producto} {tren.numero}"

    def tramo(self, tren: Tren) -> str:
        """Texto del tramo en el que está el tren: entre dos estaciones o cerca de una."""
        anterior, siguiente = self.nombre_estacion(tren.estacion_anterior), self.nombre_estacion(tren.estacion_siguiente)
        if anterior and siguiente and anterior != siguiente:
            return f"entre {anterior} y {siguiente}"
        if siguiente:
            return f"cerca de {siguiente}"
        return ""

    def rumbo_de(self, tren: Tren) -> Optional[float]:
        """Rumbo del tren; si no se ha movido, hacia su próxima estación."""
        if tren.rumbo is not None:
            return tren.rumbo
        posicion, estacion = tren.posicion, self.estaciones.get(tren.estacion_siguiente or "")
        if posicion is None or not estacion or estacion.get("lat") is None:
            return None
        if distancia_m(posicion.lat, posicion.lon, estacion["lat"], estacion["lon"]) < 80:
            return None
        return round(rumbo(posicion.lat, posicion.lon, estacion["lat"], estacion["lon"]))

    @staticmethod
    def estela(tren: Tren) -> List[List[float]]:
        """Últimas posiciones del tren para dibujar su estela en el mapa."""
        puntos = list(tren.historial)[-PUNTOS_ESTELA:]
        if len(puntos) < 2 or puntos[0].distancia_a(puntos[-1]) < 40:
            return []
        return [[round(p.lat, 5), round(p.lon, 5)] for p in puntos]

    def publico(self) -> dict:
        """Datos mínimos de todos los trenes y estadísticas para la portada pública."""
        estadisticas = self._resumen()
        trenes = []
        for tren in list(self.trenes.values()):
            posicion = tren.posicion
            if posicion is None:
                continue
            trenes.append({
                "id": tren.id, "categoria": tren.categoria.value,
                "color": (tren.linea or {}).get("color") if isinstance(tren, TrenCercanias) else None,
                "lat": posicion.lat, "lon": posicion.lon, "rumbo": self.rumbo_de(tren), "velocidad_kmh": tren.velocidad_kmh,
                "estado": self.estado_de(tren).value, "actualizado": posicion.momento.isoformat(timespec="seconds"),
                "estela": self.estela(tren), "numero": tren.numero, "material": tren.material,
            })
        claves = ("total", "por_categoria", "por_estado", "puntualidad", "retraso_medio", "actualizado", "modo")
        return {**{c: estadisticas[c] for c in claves}, "trenes": trenes}

    def a_dict(self, tren: Tren) -> dict:
        """Convierte un tren en diccionario con todos los datos que muestra la web."""
        posicion = tren.posicion
        datos = {
            "id": tren.id, "numero": tren.numero, "titulo": self.titulo(tren),
            "categoria": tren.categoria.value, "categoria_texto": tren.categoria.texto, "producto": tren.producto,
            "lat": posicion.lat if posicion else None, "lon": posicion.lon if posicion else None,
            "rumbo": self.rumbo_de(tren), "velocidad_kmh": tren.velocidad_kmh, "estado": self.estado_de(tren).value,
            "estela": self.estela(tren),
            "segundos_parado": round(tren.segundos_parado(self.actualizado_en or datetime.now())),
            "retraso_min": tren.retraso_min,
            "estacion_anterior": self.nombre_estacion(tren.estacion_anterior),
            "estacion_siguiente": self.nombre_estacion(tren.estacion_siguiente),
            "hora_llegada_siguiente": tren.hora_llegada_siguiente.isoformat() if tren.hora_llegada_siguiente else None,
            "material": tren.material, "accesible": tren.accesible,
            "actualizado": posicion.momento.isoformat(timespec="seconds") if posicion else None,
            "codigo_siguiente": tren.estacion_siguiente,
            "incidencias": self.afectacion.get(tren.id, []),
            "retraso_previsto": (tren.retraso_min or 0) + max((i["retraso_estimado"] for i in self.afectacion.get(tren.id, [])), default=0)
            if self.afectacion.get(tren.id) else tren.retraso_min,
        }
        if isinstance(tren, TrenVisor):
            datos.update({"origen": self.nombre_estacion(tren.origen), "destino": self.nombre_estacion(tren.destino),
                          "linea": None, "color": None, "via": None, "forma": None})
        else:
            linea = tren.linea or {}
            datos.update({"origen": None, "destino": linea.get("descripcion"), "linea": tren.nombre_linea,
                          "color": linea.get("color"), "nucleo": linea.get("nucleo"), "via": tren.via,
                          "estado_gtfs": tren.estado_gtfs, "forma": linea.get("forma")})
        return datos

    def listar(self, categoria: Optional[str] = None, estado: Optional[str] = None, texto: Optional[str] = None,
               retraso_min: Optional[int] = None) -> List[dict]:
        """Lista los trenes filtrados, del más retrasado al menos."""
        lista = []
        buscado = (texto or "").lower()
        for tren in list(self.trenes.values()):
            datos = self.a_dict(tren)
            if categoria and datos["categoria"] != categoria:
                continue
            if estado and datos["estado"] != estado:
                continue
            if retraso_min is not None and (datos["retraso_min"] or 0) < retraso_min:
                continue
            if buscado and not any(buscado in str(datos.get(c) or "").lower() for c in ("numero", "titulo", "origen", "destino", "estacion_siguiente", "linea")):
                continue
            lista.append(datos)
        return sorted(lista, key=lambda d: (-(d["retraso_min"] or 0), d["numero"]))

    def recorrido(self, tren: Tren) -> Tuple[List[dict], List[List[float]]]:
        """Devuelve las paradas del tren con su hora estimada y el trazado de su recorrido."""
        if not isinstance(tren, TrenVisor):
            return [], []
        datos = self.recorridos.get(tren.numero, {})
        paradas = datos.get("estaciones", [])
        codigos = [p.get("p") for p in paradas]
        indice_siguiente = codigos.index(tren.estacion_siguiente) if tren.estacion_siguiente in codigos else len(codigos)
        retraso = tren.retraso_min or 0
        lista = []
        for i, parada in enumerate(paradas):
            pasada = i < indice_siguiente
            estacion = self.estaciones.get(parada.get("p") or "", {})
            lista.append({
                "codigo": parada.get("p"), "nombre": self.nombre_estacion(parada.get("p")),
                "lat": estacion.get("lat"), "lon": estacion.get("lon"),
                "llegada": parada.get("h"), "salida": parada.get("hs"),
                "estimada": None if pasada else self.sumar(parada.get("h") or parada.get("hs"), retraso),
                "pasada": pasada,
            })
        secuencia = [[p["lat"], p["lon"]] for p in datos.get("secuencia", []) if p.get("lat") is not None]
        return lista, secuencia

    @staticmethod
    def sumar(hora: Optional[str], minutos: int) -> Optional[str]:
        """Suma minutos a una hora HH:MM."""
        if not hora:
            return None
        base = datetime.strptime(hora, "%H:%M") + timedelta(minutes=minutos)
        return base.strftime("%H:%M")

    def detalle(self, id_tren: str) -> Optional[dict]:
        """Ficha completa de un tren: recorrido, historial y series de retraso y velocidad."""
        tren = self.trenes.get(id_tren)
        if tren is None:
            return None
        datos = self.a_dict(tren)
        paradas, secuencia = self.recorrido(tren)
        datos.update({
            "recorrido": paradas, "trazado": secuencia,
            "historial": [[p.lat, p.lon] for p in list(tren.historial)],
            "serie_retraso": [[m.isoformat(timespec="seconds"), r] for m, r in tren.serie_retraso],
            "serie_velocidad": [[m.isoformat(timespec="seconds"), v] for m, v in tren.serie_velocidad()],
        })
        return datos

    def paso_por_estacion(self, codigo: str) -> List[dict]:
        """Lista los trenes que aún no han pasado por una estación, por hora estimada."""
        resultado = []
        for tren in list(self.trenes.values()):
            if not isinstance(tren, TrenVisor):
                continue
            paradas, _ = self.recorrido(tren)
            for parada in paradas:
                if parada["codigo"] == codigo and not parada["pasada"]:
                    resultado.append({"tren": self.a_dict(tren), "programada": parada["llegada"] or parada["salida"], "estimada": parada["estimada"]})
        return sorted(resultado, key=lambda r: r["estimada"] or "99:99")

    def estadisticas(self) -> dict:
        """Devuelve los totales actuales y la serie de evolución."""
        return {**self._resumen(), "serie": list(self.serie)}

    def _resumen(self) -> dict:
        """Calcula totales por categoría y estado, retraso medio y puntualidad."""
        datos = [self.a_dict(t) for t in list(self.trenes.values())]
        con_retraso = [max(0, d["retraso_min"]) for d in datos if d["retraso_min"] is not None]
        por_categoria = {c.value: sum(d["categoria"] == c.value for d in datos) for c in Categoria}
        por_estado = {e.value: sum(d["estado"] == e.value for d in datos) for e in EstadoTren}
        return {
            "total": len(datos), "por_categoria": por_categoria, "por_estado": por_estado,
            "retraso_medio": round(sum(con_retraso) / len(con_retraso), 1) if con_retraso else 0.0,
            "puntualidad": round(100 * sum(r <= 5 for r in con_retraso) / len(con_retraso), 1) if con_retraso else 100.0,
            "retraso_grave": sum(r >= 30 for r in con_retraso),
            "avisos_renfe": len(self.avisos),
            "actualizado": self.actualizado_en.isoformat(timespec="seconds") if self.actualizado_en else None,
            "modo": self.lector.modo,
        }
