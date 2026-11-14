# Fuentes de datos de TrenOps

Investigación del 14 de noviembre de 2026. Todas las direcciones se han probado y responden.

## Tiempo real

| Fuente | Dirección | Qué da | Cada cuánto |
|---|---|---|---|
| Visor de Renfe (AV, LD y MD) | `https://tiempo-real.largorecorrido.renfe.com/renfe-visor/flotaLD.json` | Por tren: número comercial, producto (`codProduct`), estación anterior y siguiente, hora de llegada a la siguiente, origen y destino, retraso en minutos (`ultRetraso`), posición GPS, material (`mat`, una o varias unidades) y accesibilidad | Unos 15 a 30 s |
| Visor de Renfe: recorridos | `https://tiempo-real.largorecorrido.renfe.com/renfe-visor/trenesConEstacionesLD.json` | Por tren: paradas con hora de llegada y salida, y la secuencia de coordenadas de todo el trayecto | Igual |
| GTFS-RT de Cercanías: posiciones | `https://gtfsrt.renfe.com/vehicle_positions.json` (también `.pb`) | Por tren: viaje (`tripId`), posición, estado (`STOPPED_AT`, `INCOMING_AT`, `IN_TRANSIT_TO`), parada y etiqueta con la vía (`C3-22358-PLATF.(1)`) | Unos 20 s |
| GTFS-RT de Cercanías: retrasos | `https://gtfsrt.renfe.com/trip_updates.json` | Retraso por viaje y parada, en segundos | Igual |
| GTFS-RT de Cercanías: avisos | `https://gtfsrt.renfe.com/alerts.json` | Avisos oficiales (obras, incidencias) con las líneas afectadas | Igual |

## Datos fijos (horarios GTFS)

| Fuente | Dirección | Uso en TrenOps |
|---|---|---|
| GTFS de Alta Velocidad, Larga y Media Distancia | `https://ssl.renfe.com/gtransit/Fichero_AV_LD/google_transit.zip` (unos 0,7 MB) | Nombre y coordenadas de unas 1.000 estaciones; los códigos coinciden con los del visor (17000 = Madrid-Chamartín) |
| GTFS de Cercanías | `https://ssl.renfe.com/ftransit/Fichero_CER_FOMENTO/fomento_transit.zip` (unos 15 MB) | Estaciones de Cercanías, 277 líneas con su color oficial y 130.000 viajes para saber a qué línea pertenece cada `tripId` |

## Detalles que hay que tratar

| Detalle | Qué pasa | Cómo lo resuelve TrenOps |
|---|---|---|
| Sin CORS | Los ficheros de Renfe no se pueden leer desde el navegador de otra web | Los lee un microservicio en el servidor y el panel solo habla con nuestras APIs |
| Retrasos al pasar la medianoche | El GTFS-RT puede dar retrasos de casi −24 h (por ejemplo −85.740 s) | Se corrigen sumando o restando un día si superan 12 h |
| Cabeceras con espacios en los GTFS | Las columnas y valores vienen rellenos de espacios | Se limpian al leer |
| Campo `p` del visor | Toma valores 0, 1, 2 y 4 sin significado documentado | No se usa: si un tren está parado se calcula comparando posiciones |
| Productos (`codProduct`) | Números sin nombre | Tabla propia: 2 AVE, 28 AVLO, 3 Avant, 11 Alvia, 16 MD, 19 Regional Exprés... (ver `servicios/trenes/models/producto.py`) |
| Mercancías | No hay datos públicos | No se muestran |

## Mapa

| Capa | Dirección | Nota |
|---|---|---|
| Oscuro y claro | `server.arcgisonline.com/.../Canvas/World_Dark_Gray_Base` y `World_Light_Gray_Base` (más sus etiquetas) | Fondos sobrios de Esri pensados para dibujar datos encima. Las teselas oscuras de CARTO ya piden clave de API (noviembre de 2026), por eso no se usan |
| Mapa | `https://www.ign.es/wmts/ign-base` (capa `IGNBaseTodo`) | Mapa gráfico del Instituto Geográfico Nacional, en español y con licencia CC BY 4.0 |
| Satélite | `server.arcgisonline.com/.../World_Imagery` y `Reference/World_Boundaries_and_Places` | Imagen de Esri con nombres de lugares encima |
| Reserva | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` | Se usa sola si un proveedor deja de responder, oscurecida con un filtro CSS |
| Vías reales | `https://{a,b,c}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png` | Trazado detallado de la red; se activa en Capas |
| Red de líneas | `GET /api/red/mapa` (propia) | Construida con los GTFS de Renfe: ver `docs/arquitectura.md` |

## Licencia y uso responsable

- Los GTFS y GTFS-RT de Renfe se publican como datos abiertos en [data.renfe.com](https://data.renfe.com) con licencia CC BY 4.0: hay que citar a Renfe como fuente.
- Los ficheros del visor de Larga Distancia son los que usa la web pública de Renfe; no son un servicio documentado y pueden cambiar sin aviso. TrenOps los consulta desde un único servicio cada 15 s (configurable con `TRENES_INTERVALO`), nunca desde el navegador.
- Proyecto educativo y sin ánimo de lucro.

## Proyectos de referencia

Tras el accidente de Adamuz (18 de enero de 2026) aparecieron varios mapas de trenes en directo hechos por particulares. Se han consultado como referencia, sin copiar código:

- [TrainViewer](https://github.com/OtazuaMiguel/TrainViewer): mapa de AV, LD y MD con el visor de Renfe y avisos de Adif.
- [trenestado](https://github.com/adolfo-enterria/trenestado): mapa, retrasos, incidencias y paneles de salidas.
- [Radar España](https://github.com/FlorinTodor/radar-es): trenes, metros y autobuses con datos abiertos.
- [Andén](https://github.com/santiatienza-collab/anden-datos): publica los GTFS y GTFS-RT de Renfe como API estática.
- Noticias sobre el visor oficial: [Xataka](https://www.xataka.com/basics/como-saber-donde-esta-cualquier-tren-renfe-espana-tiempo-real-saber-tiene-algun-retraso), [Infobae](https://www.infobae.com/america/agencias/2026/03/08/renfe-estrena-web-para-saber-en-tiempo-real-la-ubicacion-de-trenes-de-alta-velocidad-larga-y-media-distancia/).
- Catálogo de feeds: [MobilityData, Renfe Cercanías GTFS-RT](https://mobilitydatabase.org/feeds/gtfs_rt/mdb-2833).
