# Arquitectura de TrenOps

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
        VOL[(volumen datos_red<br>caché de los GTFS)]
    end
    subgraph Renfe
        VISOR[Visor LD<br>flotaLD.json<br>trenesConEstacionesLD.json]
        RT[GTFS-RT Cercanías<br>posiciones, retrasos, avisos]
        ZIP[GTFS estáticos<br>AV/LD/MD y Cercanías]
    end
    WEB --> NGINX
    NGINX --> US & RED & TR & AL
    TR -->|cada 20 s| VISOR & RT
    RED -->|al arrancar, con caché de 24 h| ZIP
    RED --- VOL
    TR -->|POST /resolver| RED
    TR -->|POST /alertas, PUT /avisos-renfe| AL
    WEB -.->|teselas| OSM[OpenStreetMap<br>OpenRailwayMap]
```

| Decisión | Por qué |
|---|---|
| Los datos de Renfe se leen en el servidor | Renfe no permite CORS y así solo hay un cliente consultando, no uno por cada navegador |
| Un servicio de red separado | Los horarios pesan 16 MB y cambian una vez al día; trenes solo pregunta los nombres que necesita |
| Llamadas internas con un token de rol `servicio` | trenes puede crear alertas sin ser supervisor, y nadie de fuera puede hacerlo sin token |
| Todo en memoria | Es la primera versión; el siguiente paso natural es una base de datos con el histórico |
| Un único Dockerfile con `ARG SERVICIO` | Las cuatro APIs comparten imagen base, dependencias y código común |
| nginx con `resolver` de Docker | Si un contenedor se reinicia y cambia de IP, la pasarela lo sigue encontrando |

## Ciclo de actualización

```mermaid
sequenceDiagram
    participant B as bucle (cada 20 s)
    participant T as TrenesService
    participant F as LectorFuentes
    participant R as red
    participant A as alertas
    B->>T: actualizar()
    T->>F: leer flota, recorridos, posiciones, retrasos, avisos
    F-->>T: JSON de Renfe (o error)
    T->>T: crear o actualizar cada tren y su historial de posiciones
    T->>T: olvidar trenes que no aparecen desde hace 15 min
    T->>R: resolver códigos de estación y viajes nuevos
    R-->>T: nombres, coordenadas, línea y color
    T->>T: comparar umbrales (retraso, parado en vía, fuentes)
    T->>A: POST /alertas (una por tren y umbral)
    T->>A: PUT /avisos-renfe (solo si han cambiado)
```

Si una fuente falla, el ciclo sigue con las demás y los trenes conservan su última posición hasta que pasan 5 minutos y se marcan como sin señal.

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

Todas las rutas necesitan `Authorization: Bearer <token>` salvo el login y `/health`. Desde el panel se llega a cada servicio por `/api/<servicio>/...`.

| Servicio | Método y ruta | Rol | Qué hace |
|---|---|---|---|
| usuarios | `POST /auth/login` | público | Devuelve el token JWT |
| usuarios | `GET /usuarios/me` | cualquiera | Perfil del usuario |
| usuarios | `GET /usuarios`, `POST /usuarios` | supervisor | Listar y crear usuarios |
| red | `GET /estado` | cualquiera | Si los horarios están cargados y cuántos datos hay |
| red | `GET /estaciones?servicio=ld` | cualquiera | Estaciones, filtrables por servicio |
| red | `GET /estaciones/buscar?q=` | cualquiera | Búsqueda sin tildes |
| red | `GET /estaciones/{codigo}`, `GET /lineas` | cualquiera | Una estación y las líneas de Cercanías |
| red | `POST /resolver` | cualquiera | Nombres de varias estaciones y viajes de una vez |
| red | `POST /recargar` | supervisor | Vuelve a descargar los horarios |
| trenes | `GET /trenes?categoria=&estado=&q=&retraso_min=` | cualquiera | Lista filtrada |
| trenes | `GET /trenes/{id}` | cualquiera | Ficha con recorrido y trazado |
| trenes | `GET /estadisticas`, `GET /fuentes`, `GET /avisos` | cualquiera | Indicadores, estado de las fuentes y avisos |
| trenes | `GET /estaciones/{codigo}/paso` | cualquiera | Próximos trenes por una estación |
| trenes | `POST /actualizar` | supervisor | Fuerza una lectura |
| alertas | `GET /alertas`, `GET /alertas/resumen` | cualquiera | Alertas y contador de no leídas |
| alertas | `PATCH /alertas/{id}/leida`, `PATCH /alertas/leidas` | cualquiera | Marcar como leídas |
| alertas | `POST /alertas`, `PUT /avisos-renfe` | supervisor o servicio | Crear alertas y sincronizar avisos |
| alertas | `GET /avisos-renfe?linea=` | cualquiera | Avisos oficiales de Renfe |
