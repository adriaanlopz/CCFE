# Arquitectura de CCFE

Los diagramas de casos de uso, clases y secuencia de la Entrega 1 están en [modelado.md](modelado.md).

## Componentes

```mermaid
flowchart TB
    subgraph Navegador
        WEB[Panel web<br>HTML + CSS + JS + Leaflet]
    end
    subgraph Docker
        NGINX[panel · nginx<br>pasarela /api/...]
        US[usuarios<br>login y JWT]
        RED[red<br>horarios GTFS]
        TR[trenes<br>tiempo real]
        AL[alertas<br>alertas y avisos]
        INC[incidencias<br>averías, obras, vía única]
        ASG[asignaciones<br>vías de llegada]
        VOL[(volumen datos_red<br>caché de los GTFS)]
    end
    subgraph Renfe
        VISOR[Visor LD<br>flotaLD.json<br>trenesConEstacionesLD.json]
        RT[GTFS-RT Cercanías<br>posiciones, retrasos, avisos]
        ZIP[GTFS estáticos<br>AV/LD/MD y Cercanías]
    end
    WEB --> NGINX
    NGINX --> US & RED & TR & AL & INC & ASG
    TR -->|cada 15 s| VISOR & RT
    RED -->|al arrancar, con caché de 24 h| ZIP
    RED --- VOL
    TR -->|POST /resolver| RED
    TR -->|POST /alertas, PUT /avisos-renfe| AL
    TR -->|GET /incidencias activas| INC
    INC -->|POST /resolver| RED
    INC -->|POST /alertas| AL
    WEB -.->|teselas| OSM[Esri, IGN<br>OpenStreetMap, OpenRailwayMap]
```

| Decisión | Por qué |
|---|---|
| Los datos de Renfe se leen en el servidor | Renfe no permite CORS y así solo hay un cliente consultando, no uno por cada navegador |
| Un servicio de red separado | Los horarios pesan 16 MB y cambian una vez al día; trenes solo pregunta los nombres que necesita |
| Llamadas internas con un token de rol `servicio` | trenes puede crear alertas sin ser supervisor, y nadie de fuera puede hacerlo sin token |
| Todo en memoria | Es la primera versión; el siguiente paso natural es una base de datos con el histórico |
| Incidencias y vías en servicios propios | Son los recursos que gestiona el centro de control (alta, consulta, cambio y baja); trenes solo los lee para marcar los trenes afectados |
| Un único Dockerfile con `ARG SERVICIO` | Las seis APIs comparten imagen base, dependencias y código común |
| nginx con `resolver` de Docker | Si un contenedor se reinicia y cambia de IP, la pasarela lo sigue encontrando |

## Ciclo de actualización

```mermaid
sequenceDiagram
    participant B as bucle (cada 15 s)
    participant T as TrenesService
    participant F as LectorFuentes
    participant R as red
    participant A as alertas
    participant I as incidencias
    B->>T: actualizar()
    T->>F: leer flota, recorridos, posiciones, retrasos, avisos
    F-->>T: JSON de Renfe (o error)
    T->>T: crear o actualizar cada tren y su historial de posiciones
    T->>T: olvidar trenes que no aparecen desde hace 15 min
    T->>R: resolver códigos de estación y viajes nuevos
    R-->>T: nombres, coordenadas, línea y color
    T->>I: GET /incidencias?activas=true
    I-->>T: tramos y radios de las incidencias abiertas
    T->>T: marcar los trenes afectados y su retraso previsto
    T->>T: comparar umbrales (retraso, parado en vía, fuentes)
    T->>A: POST /alertas (una por tren y umbral)
    T->>A: PUT /avisos-renfe (solo si han cambiado)
```

Si una fuente falla, el ciclo sigue con las demás y los trenes conservan su última posición hasta que pasan 5 minutos y se marcan como sin señal.

## Red de líneas del mapa

```mermaid
flowchart LR
    ST[stop_times de AV/LD/MD] --> PAT[recorridos distintos<br>por producto]
    PAT --> TR[tramos entre paradas seguidas<br>categoría más rápida]
    TR --> QA[quitar atajos<br>si hay un rodeo hasta 1,25 veces<br>o 1,6 por la misma red]
    QA --> CAD[encadenar tramos<br>en líneas]
    SH[shapes de Cercanías] --> SIM[simplificar a 12 m<br>y quitar sentidos repetidos]
    CAD --> MAPA[GET /red/mapa]
    SIM --> MAPA
```

Así un AVE Madrid-Barcelona sin paradas no dibuja una recta que cruce media España: la red ya tiene el camino por Guadalajara, Calatayud, Zaragoza y Lleida. El resultado son unas 230 líneas y 12.000 puntos (unos 90 KB comprimidos), que el panel descarga una vez.

## Movimiento de los trenes en el panel

| Paso | Qué hace |
|---|---|
| Lectura | Cada 5 s el panel pide la lista de trenes con su posición, la hora de esa posición, la velocidad y el rumbo |
| Encarrilado | Cada posición se coloca sobre la línea dibujada más cercana de su tipo (o sobre su propia línea de Cercanías) |
| Predicción | En cada fotograma calcula dónde debería estar ya el tren: avanza `velocidad × tiempo desde la posición` (como mucho 45 s) a lo largo de esa línea |
| Sin retrocesos | Si llega una posición por detrás de la que se está mostrando, el tren espera en lugar de dar marcha atrás; si llega por delante, acelera hasta alcanzarla |
| Dibujo | Un único lienzo para todos los trenes. De lejos, siluetas que crecen con el zoom; de cerca, trenes a escala que se curvan siguiendo la vía, con sus coches y su estela |

## Estados del tren

```mermaid
stateDiagram-v2
    [*] --> EnMarcha: primera posición
    EnMarcha --> ParadoEstacion: quieto 60 s (120 s Cercanías)<br>a menos de 600 m de una estación
    EnMarcha --> ParadoVia: quieto 60 s (120 s Cercanías)<br>lejos de una estación
    ParadoEstacion --> EnMarcha: se mueve 40 m o más
    ParadoVia --> EnMarcha: se mueve 40 m o más
    EnMarcha --> SinSenal: 5 min sin posición
    ParadoEstacion --> SinSenal: 5 min sin posición
    ParadoVia --> SinSenal: 5 min sin posición
    SinSenal --> EnMarcha: vuelve a llegar posición
    SinSenal --> [*]: 15 min sin aparecer
```

En Cercanías, si Renfe marca el tren como `STOPPED_AT`, cuenta directamente como parado en estación.

## Modelo de clases del servicio de trenes

El modelo completo, con incidencias, vías, alertas y usuarios, está en [modelado.md](modelado.md).

```mermaid
classDiagram
    class Tren {
        <<abstract>>
        id
        numero
        historial
        retraso_min
        estacion_siguiente
        velocidad_kmh()
        rumbo()
        estado(ahora, cerca_de_estacion)
    }
    class TrenVisor {
        codigo_producto
        origen
        destino
    }
    class TrenCercanias {
        id_viaje
        via
        estado_gtfs
        linea
    }
    class TrenesService {
        trenes
        actualizar()
        listar()
        detalle()
        estadisticas()
    }
    class LectorFuentes {
        modo
        leer(nombre)
    }
    Tren <|-- TrenVisor
    Tren <|-- TrenCercanias
    TrenesService o-- Tren
    TrenesService --> LectorFuentes
```

## API

Todas las rutas necesitan `Authorization: Bearer <token>` salvo el login, `/health` y las dos públicas de la portada (`/red/mapa` y `/trenes/publico`), que solo dan datos abiertos de Renfe. Desde el panel se llega a cada servicio por `/api/<servicio>/...`.

| Servicio | Método y ruta | Rol | Qué hace |
|---|---|---|---|
| usuarios | `POST /auth/login` | público | Devuelve el token JWT |
| usuarios | `GET /usuarios/me` | cualquiera | Perfil del usuario |
| usuarios | `GET /usuarios`, `POST /usuarios` | supervisor | Listar y crear usuarios |
| red | `GET /estado` | cualquiera | Si los horarios están cargados y cuántos datos hay |
| red | `GET /estaciones?servicio=ld` | cualquiera | Estaciones, filtrables por servicio |
| red | `GET /estaciones/buscar?q=` | cualquiera | Búsqueda sin tildes |
| red | `GET /estaciones/{codigo}`, `GET /lineas` | cualquiera | Una estación y las líneas de Cercanías |
| red | `GET /mapa` | público | Red de líneas para el mapa: tramos de AV, LD y MD y trazados de Cercanías (también la usa la portada) |
| red | `POST /resolver` | cualquiera | Nombres de varias estaciones y viajes de una vez (con el trazado de cada viaje de Cercanías) |
| red | `POST /recargar` | supervisor | Vuelve a descargar los horarios |
| trenes | `GET /trenes?categoria=&estado=&q=&retraso_min=` | cualquiera | Lista filtrada |
| trenes | `GET /trenes/{id}` | cualquiera | Ficha con recorrido, trazado y la evolución de su retraso y de su velocidad |
| trenes | `GET /estadisticas`, `GET /fuentes`, `GET /avisos` | cualquiera | Indicadores con su serie de la última hora, estado de las fuentes (con latencia e historial de lecturas) y avisos |
| trenes | `GET /estaciones/{codigo}/paso` | cualquiera | Próximos trenes por una estación (la ficha que se abre al pulsarla en el mapa) |
| trenes | `GET /publico` | público | Cifras y posiciones de los trenes para la portada, sin nombres ni recorridos |
| trenes | `POST /actualizar` | supervisor | Fuerza una lectura |
| trenes | `POST /afectados` | cualquiera | Trenes dentro de un tramo o radio, o con parada en él |
| alertas | `GET /alertas`, `GET /alertas/resumen` | cualquiera | Alertas y contador de no leídas |
| alertas | `PATCH /alertas/{id}/leida`, `PATCH /alertas/leidas` | cualquiera | Marcar como leídas |
| alertas | `POST /alertas`, `PUT /avisos-renfe` | supervisor o servicio | Crear alertas y sincronizar avisos |
| alertas | `GET /avisos-renfe?linea=` | cualquiera | Avisos oficiales de Renfe |
| incidencias | `GET /tipos` | cualquiera | Tipos de incidencia y gravedades |
| incidencias | `POST /incidencias` | operador o supervisor | Registrar una incidencia (avisa a alertas) |
| incidencias | `GET /incidencias?estado=&activas=`, `GET /incidencias/{id}` | cualquiera | Consultar |
| incidencias | `PATCH /incidencias/{id}`, `PATCH /incidencias/{id}/estado` | operador, mantenimiento o supervisor | Modificar o cambiar a en curso o resuelta (409 si ya está resuelta) |
| incidencias | `DELETE /incidencias/{id}` | supervisor | Eliminar |
| incidencias | `GET /incidencias/{id}/afectados`, `GET /incidencias/resumen` | cualquiera | Trenes afectados y recuento por estado |
| asignaciones | `POST /asignaciones` | operador o supervisor | Asignar vía de llegada (409 con los conflictos si está ocupada, salvo `forzar`) |
| asignaciones | `GET /asignaciones?estacion=&tren_id=`, `GET /asignaciones/{id}` | cualquiera | Consultar |
| asignaciones | `PATCH /asignaciones/{id}`, `DELETE /asignaciones/{id}` | operador o supervisor | Cambiar de vía o duración, o quitarla |
| asignaciones | `GET /estaciones/{codigo}/vias-libres?llegada=&minutos=` | cualquiera | Vías libres en ese horario |
