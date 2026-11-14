# TrenOps

Centro de control de la red ferroviaria española en tiempo real. Un mapa con todos los trenes de Renfe que están circulando o parados ahora mismo (Alta Velocidad, Larga Distancia, Media Distancia y Cercanías), con su retraso, su próxima parada, su recorrido y alertas automáticas.

Es la versión ferroviaria de FlightOps: la misma arquitectura de microservicios en Python y el mismo panel, pero con datos reales que se leen cada 15 segundos y trenes que se mueven de forma continua en el mapa.

![Mapa de TrenOps](docs/capturas/mapa.png)

## Qué hace

| Pantalla | Qué se ve |
|---|---|
| Mapa | Todos los trenes sobre la red ferroviaria dibujada como un plano de metro (Alta Velocidad, Larga y Media Distancia y cada línea de Cercanías con su color oficial). Los trenes en marcha son flechas que apuntan hacia donde van y avanzan de forma continua entre lecturas; los parados son puntos. Cuatro tipos de mapa (oscuro, claro, mapa del IGN y satélite), buscador de trenes y estaciones, filtros por tipo y estado y modo **Seguir** para que la cámara acompañe a un tren. |
| Trenes | Tabla con todos los trenes: número, producto (AVE, Alvia, Avant, MD, Cercanías C1...), recorrido, siguiente parada, estado, velocidad estimada y retraso. |
| Ficha del tren | Recorrido completo con horas programadas y estimadas, paradas ya pasadas, material, accesibilidad y trazado sobre el mapa. Botón para seguir al tren. |
| Estaciones | Buscador de las 1.505 estaciones y los trenes que van a pasar por cada una con su hora estimada. |
| Alertas | Alertas propias (retrasos graves, trenes parados en vía, fuentes caídas) y avisos oficiales de Renfe Cercanías. |
| Fuentes | Estado de cada fuente de Renfe con su latencia, su porcentaje de éxito y el historial de las últimas 40 lecturas, salud de los cuatro servicios y datos de los horarios cargados. El supervisor puede forzar una lectura o recargar los horarios. |

| Mapa claro | Mapa del IGN | Fuentes |
|---|---|---|
| ![Mapa claro](docs/capturas/mapa-claro.png) | ![Mapa del IGN](docs/capturas/mapa-ign.png) | ![Fuentes](docs/capturas/fuentes.png) |

## El mapa

| Elemento | Cómo funciona |
|---|---|
| Red de líneas | El servicio de red la construye al arrancar: para AV, LD y MD une las estaciones consecutivas de todos los viajes del GTFS y quita los atajos de los trenes que no paran; para Cercanías usa los trazados reales (shapes) de cada línea |
| Trenes | Se dibujan en un lienzo propio (canvas), así que caben miles sin que el navegador se resienta |
| Movimiento continuo | Entre dos lecturas de Renfe cada tren avanza con su velocidad y su rumbo; si es el tren elegido, avanza por su propia vía. Cuando llega la posición real, se corrige con suavidad |
| Seguir un tren | La cámara se centra en el tren en cada fotograma y el resto se atenúa; arrastrar el mapa deja de seguirlo |
| Tipos de mapa | Oscuro y claro (Esri), mapa gráfico del Instituto Geográfico Nacional y satélite (Esri). Si un proveedor falla, cambia solo a OpenStreetMap |
| Atajos | `/` abre el buscador; `Esc` cierra la ficha; doble clic en un tipo o estado deja solo ese |

La guía paso a paso para arrancarlo y probarlo está en [docs/guia-de-uso.md](docs/guia-de-uso.md).

## Arrancarlo

Necesitas Docker Desktop.

```bash
git clone https://github.com/adriaanlopz/trenops.git
cd trenops
docker compose up -d --build
```

Abre http://localhost:8090 y entra con uno de los usuarios de prueba. La primera vez el servicio de red tarda medio minuto en descargar los horarios de Renfe (unos 16 MB).

| Usuario | Contraseña | Rol |
|---|---|---|
| adrian.supervisor@trenops.es | supervisor123 | Supervisor |
| adrian.operador@trenops.es | operador123 | Operador |
| supervisor@trenops.es | supervisor123 | Supervisor |
| operador@trenops.es | operador123 | Operador |

Para pararlo: `docker compose down`.

### Sin conexión (modo grabado)

Si no hay internet o quieres una demo estable, el servicio de trenes puede leer una muestra grabada en `muestras/ultima` en lugar de los datos en directo:

```bash
TRENES_FUENTES=grabado docker compose up -d
```

En PowerShell: `$env:TRENES_FUENTES="grabado"; docker compose up -d`. También se puede poner en un fichero `.env` (ver `.env.example`). Para grabar una muestra nueva: `python scripts/grabar_muestra.py`.

## Arquitectura

```mermaid
flowchart LR
    U[Navegador] --> P[panel<br>nginx :8090]
    P -->|/api/usuarios| US[usuarios :8091]
    P -->|/api/red| R[red :8092]
    P -->|/api/trenes| T[trenes :8093]
    P -->|/api/alertas| A[alertas :8094]
    T -->|cada 15 s| RENFE[(Renfe<br>visor LD + GTFS-RT)]
    R -->|al arrancar| GTFS[(Renfe<br>horarios GTFS)]
    T -->|nombres de estaciones y líneas| R
    T -->|alertas y avisos| A
```

| Servicio | Puerto | Qué hace |
|---|---|---|
| panel | 8090 | Sirve la web y hace de pasarela hacia las APIs |
| usuarios | 8091 | Login y tokens JWT con roles operador y supervisor |
| red | 8092 | Carga los horarios GTFS de Renfe: estaciones, líneas de Cercanías con su color, viajes y la red de líneas que se dibuja en el mapa |
| trenes | 8093 | Lee las fuentes en directo, calcula el estado de cada tren y detecta incidencias |
| alertas | 8094 | Guarda las alertas detectadas y los avisos oficiales de Renfe |

Más detalle, con los diagramas del ciclo de actualización y de los estados del tren, en [docs/arquitectura.md](docs/arquitectura.md). Cada servicio publica su documentación interactiva en `http://localhost:8090/api/<servicio>/docs`.

## Estados de un tren

| Estado | Cuándo |
|---|---|
| En marcha | Se ha movido en el último minuto (dos en Cercanías) |
| Parado en estación | Lleva quieto ese tiempo a menos de 600 m de una estación, o Renfe lo marca como detenido en andén |
| Parado en vía | Lleva quieto ese tiempo lejos de cualquier estación |
| Sin señal | Más de 5 minutos sin posición nueva |

Renfe no publica si un tren está parado, así que TrenOps lo deduce comparando las posiciones que va recibiendo.

## Alertas automáticas

| Alerta | Nivel |
|---|---|
| Retraso de 30 min o más | Aviso |
| Retraso de 60 min o más | Crítica |
| Parado en vía 5 min o más | Crítica |
| Una fuente de Renfe deja de responder | Crítica |
| La fuente vuelve a responder | Información |

Cada alerta se lanza una sola vez por tren y umbral. La primera lectura tras arrancar no genera alertas para no inundar el panel.

## Datos

Todos los datos son de Renfe. Los detalles de cada fuente, sus rarezas y cómo se resuelven están en [docs/fuentes-de-datos.md](docs/fuentes-de-datos.md).

| Fuente | Para qué |
|---|---|
| Visor de Larga Distancia de Renfe | Posición, retraso y paradas de AVE, Alvia, Avant, Intercity, MD, Regionales... |
| GTFS-RT de Cercanías | Posición, vía y retraso de los trenes de Cercanías, y avisos oficiales |
| Horarios GTFS de Renfe | Nombres y coordenadas de estaciones, líneas y colores |
| Esri, Instituto Geográfico Nacional, OpenStreetMap y OpenRailwayMap | Mapas base, satélite y vías reales |

## Pruebas

```bash
python -m venv .venv
.venv/Scripts/pip install -r requirements-dev.txt
.venv/Scripts/python -m pytest
```

Las 37 pruebas usan datos grabados en `tests/fixtures`, así que no necesitan internet. GitHub Actions las pasa en cada push junto con la comprobación de sintaxis del panel y la construcción de las imágenes.

## Estructura

```
comun/          código compartido: arranque de FastAPI, JWT, cliente HTTP y geometría
servicios/      un microservicio por carpeta: models, services y main.py
frontend/       panel web (HTML, CSS y JavaScript sin framework) y nginx
muestras/       datos grabados para el modo sin conexión
scripts/        utilidades (grabar una muestra nueva)
tests/          pruebas con pytest y sus datos
docs/           fuentes de datos, arquitectura, guía de uso y capturas
```

## Limitaciones

| Limitación | Motivo |
|---|---|
| Solo trenes de Renfe | Iryo y Ouigo no publican posiciones en abierto |
| Sin mercancías | No hay datos públicos |
| Los datos se guardan en memoria | Al reiniciar se pierden las alertas y el historial de posiciones |
| La velocidad es una estimación | Se calcula con las últimas posiciones GPS y se descarta si sale imposible |
| El visor de Larga Distancia no es una API oficial | Puede cambiar sin aviso; si falla, el panel lo indica en Fuentes |

## Licencia de los datos

Datos de Renfe con licencia [CC BY 4.0](https://data.renfe.com). Mapas © Esri, © [Instituto Geográfico Nacional](https://www.ign.es) (CC BY 4.0) y © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright); vías de [OpenRailwayMap](https://www.openrailwaymap.org/) (CC BY-SA). Proyecto educativo sin ánimo de lucro.
