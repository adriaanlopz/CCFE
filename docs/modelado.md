# Modelado de CCFE

Diagramas de la Entrega 1: casos de uso, clases y tres diagramas de secuencia. Están sacados del código, así que cada nombre se puede buscar en `servicios/`.

## Problema

Un centro de control ferroviario necesita ver dónde está cada tren, saber cuáles van con retraso o parados y reaccionar cuando pasa algo en la vía. CCFE lee los datos abiertos de Renfe en tiempo real y añade lo que Renfe no publica: el registro de incidencias con los trenes a los que afectan y la asignación de vías de llegada en las estaciones, con detección de conflictos.

## Casos de uso

```mermaid
flowchart LR
    OP(("Operador"))
    SUP(("Supervisor"))
    REL(("Reloj<br>cada 15 s"))
    subgraph CCFE
        UC1(["Iniciar sesión"])
        UC2(["Ver los trenes en el mapa"])
        UC3(["Consultar la ficha de un tren"])
        UC4(["Registrar una incidencia"])
        UC5(["Modificar, poner en curso<br>o resolver una incidencia"])
        UC6(["Ver los trenes afectados"])
        UC7(["Asignar la vía de llegada"])
        UC8(["Asignar igualmente<br>una vía ocupada"])
        UC9(["Revisar alertas y avisos de Renfe"])
        UC10(["Eliminar una incidencia"])
        UC11(["Gestionar usuarios"])
        UC12(["Leer Renfe y detectar<br>retrasos y trenes parados"])
    end
    OP --- UC1 & UC2 & UC3 & UC4 & UC5 & UC6 & UC7 & UC9
    SUP --- UC10 & UC11
    SUP -. "es un" .-> OP
    REL --- UC12
    UC4 -. "include" .-> UC6
    UC8 -. "extend: vía ocupada" .-> UC7
```

| Actor | Qué puede hacer |
|---|---|
| Operador | Todo lo del día a día: mapa, fichas, incidencias, vías y alertas |
| Supervisor | Lo mismo que el operador, y además eliminar incidencias y dar de alta usuarios. Los cinco miembros del equipo entran como supervisores |
| Reloj | Cada 15 s el servicio de trenes lee Renfe, cruza los trenes con las incidencias activas y crea alertas |

## Clases

### Gestión: incidencias, vías, alertas y usuarios

```mermaid
classDiagram
    direction TB
    class Incidencia {
        <<abstract>>
        id
        titulo
        gravedad: Gravedad
        estado: EstadoIncidencia
        desde: Punto
        hasta: Punto
        historial: List~Cambio~
        retraso_estimado() int*
        radio_m() int
        corta_la_via() bool
        activa() bool
        actualizar(usuario, cambios)
        cambiar_estado(nuevo, usuario)
        geometria() dict
    }
    class Averia {
        retraso_estimado() int
        corta_la_via() bool
    }
    class Obras {
        retraso_estimado() int
    }
    class ViaUnica {
        retraso_estimado() int
    }
    class Meteorologia {
        retraso_estimado() int
        radio_m() int
    }
    class OtraIncidencia {
        retraso_estimado() int
    }
    class Punto {
        codigo
        nombre
        lat
        lon
    }
    class Cambio {
        momento
        usuario
        accion
    }
    class AsignacionVia {
        id
        estacion
        via
        tren_id
        llegada
        minutos
        salida() datetime
        solapa(otra) bool
        mover(usuario, via, minutos)
        caducada(ahora) bool
    }
    class ConflictoVia {
        <<exception>>
        conflictos: List~AsignacionVia~
    }
    class Alerta {
        id
        titulo
        mensaje
        nivel: NivelAlerta
        leida
        marcar_leida(usuario)
        urgente() bool
    }
    class AlertaTren {
        tren_id
        numero
    }
    class AvisoRenfe {
        id_renfe
        lineas
        urgente() bool
    }
    class Usuario {
        <<abstract>>
        nombre
        email
        activo
        rol() str*
        puede_gestionar() bool
        comprobar_password(password) bool
    }
    class Operador {
        turno
    }
    class Supervisor {
        area
    }
    class IncidenciasService {
        crear(tipo, titulo, gravedad, desde, hasta)
        listar(estado, solo_activas)
        modificar(id, usuario, cambios)
        cambiar_estado(id, estado, usuario)
        eliminar(id)
    }
    class AsignacionesService {
        crear(estacion, via, tren_id, llegada, minutos, forzar)
        conflictos(estacion, via, desde, hasta)
        mover(id, usuario, via, minutos, forzar)
        eliminar(id)
        vias_libres(estacion, llegada, minutos)
    }
    class AlertasService {
        crear(tipo, nivel, titulo, mensaje)
        listar(tipo, nivel, solo_sin_leer)
        marcar_leida(id, usuario)
        sincronizar_avisos(avisos)
    }
    class UsuariosService {
        autenticar(email, password)
        registrar(tipo, nombre, email, password)
        listar()
        desactivar(id)
    }
    class ClienteServicio {
        get(ruta, token)
        post(ruta, token)
        put(ruta, token)
        delete(ruta, token)
    }

    Incidencia <|-- Averia
    Incidencia <|-- Obras
    Incidencia <|-- ViaUnica
    Incidencia <|-- Meteorologia
    Incidencia <|-- OtraIncidencia
    Incidencia *-- "1..2" Punto
    Incidencia *-- "1..*" Cambio
    IncidenciasService o-- "*" Incidencia
    IncidenciasService --> ClienteServicio : red, trenes, alertas
    AsignacionesService o-- "*" AsignacionVia
    AsignacionesService ..> ConflictoVia : lanza
    Alerta <|-- AlertaTren
    Alerta <|-- AvisoRenfe
    AlertasService o-- "*" Alerta
    Usuario <|-- Operador
    Operador <|-- Supervisor
    UsuariosService o-- "*" Usuario
```

### Tiempo real: trenes y red

```mermaid
classDiagram
    direction TB
    class Tren {
        <<abstract>>
        id
        numero
        retraso_min
        historial: List~Posicion~
        categoria() Categoria*
        actualizar_retraso(nuevo)
        registrar_posicion(lat, lon, momento)
        velocidad_kmh() float
        rumbo() float
        estado(ahora, cerca_de_estacion) EstadoTren
    }
    class TrenVisor {
        codigo_producto
        origen
        destino
    }
    class TrenCercanias {
        id_viaje
        via
        linea
    }
    class Posicion {
        lat
        lon
        momento
        distancia_a(otra) float
    }
    class TrenesService {
        trenes
        incidencias
        actualizar()
        afectados(estaciones, tramo, radio_m)
        listar()
        detalle(id)
        estadisticas()
    }
    class LectorFuentes {
        modo
        leer(nombre)
    }
    class RedService {
        estaciones
        cargar()
        buscar(texto)
        resolver(codigos, viajes)
    }
    class Estacion {
        codigo
        nombre
        lat
        lon
        distancia_a(lat, lon) float
    }
    class LineaCercanias {
        id_ruta
        nombre
        color
    }
    class Viaje {
        id
        linea
    }

    Tren <|-- TrenVisor
    Tren <|-- TrenCercanias
    Tren *-- "*" Posicion
    TrenesService o-- "*" Tren
    TrenesService --> LectorFuentes : Renfe
    TrenesService ..> RedService : POST /resolver
    RedService o-- "*" Estacion
    RedService o-- "*" LineaCercanias
    RedService o-- "*" Viaje
    Viaje --> LineaCercanias
```

| Concepto de POO | Dónde se ve |
|---|---|
| Abstracción | `Tren`, `Incidencia` y `Usuario` son abstractas: no se pueden crear directamente |
| Herencia | Cinco tipos de incidencia, dos tipos de tren, dos tipos de alerta y `Supervisor`, que hereda de `Operador` |
| Polimorfismo | Cada incidencia calcula su `retraso_estimado()`: una obra programada estima el 60 %, una vía única suma 10 min y la meteorología multiplica por 10 el `radio_m()` |
| Encapsulación | `AsignacionVia.mover()` valida el cambio y lo guarda en su historial; nadie toca la vía directamente |
| Excepciones propias | `ConflictoVia` lleva los trenes con los que choca y la API la convierte en un 409 |

## Secuencia 1: registrar una incidencia y ver los trenes afectados

```mermaid
sequenceDiagram
    actor O as Operador
    participant P as Panel
    participant I as incidencias
    participant R as red
    participant A as alertas
    participant T as trenes
    O->>P: tipo, gravedad, desde, hasta y descripción
    P->>I: POST /incidencias (JWT)
    I->>I: validar token y datos
    I->>R: POST /resolver (códigos de estación)
    R-->>I: nombres y coordenadas
    I->>I: TIPOS[tipo](...) crea Averia, Obras, ViaUnica...
    I->>A: POST /alertas «Nueva incidencia» (token de servicio)
    I-->>P: 201 con retraso estimado y tramo
    loop cada 15 s
        T->>I: GET /incidencias?activas=true
        I-->>T: incidencias con su geometría
        T->>T: afectados(): trenes cerca del tramo o con parada en él
    end
    P->>T: GET /trenes (cada 5 s)
    T-->>P: trenes con incidencias y retraso previsto
    P-->>O: tramo rojo en el mapa, triángulo en cada tren y lista de afectados
```

## Secuencia 2: asignar una vía que ya está ocupada

```mermaid
sequenceDiagram
    actor O as Operador
    participant P as Ficha del tren
    participant S as asignaciones
    participant AS as AsignacionesService
    O->>P: abre la ficha
    P->>S: GET /estaciones/{codigo}/vias-libres
    S-->>P: vías libres a esa hora
    O->>P: vía 2, 12:58, 5 min
    P->>S: POST /asignaciones
    S->>AS: crear(forzar=false)
    AS->>AS: conflictos(): ¿alguna asignación se solapa?
    alt vía ocupada
        AS-->>S: lanza ConflictoVia
        S-->>P: 409 con los trenes que la ocupan
        P-->>O: «La vía está ocupada» y botón «Asignar igualmente»
        O->>P: Asignar igualmente
        P->>S: POST /asignaciones (forzar=true)
        S->>AS: crear(forzar=true)
    end
    AS-->>S: AsignacionVia
    S-->>P: 201
    P-->>O: «Vía 2 asignada» con la hora de llegada y de salida
```

## Secuencia 3: detección automática de un retraso

```mermaid
sequenceDiagram
    participant B as Bucle (cada 15 s)
    participant T as TrenesService
    participant F as LectorFuentes
    participant TR as Tren
    participant A as alertas
    participant P as Panel
    B->>T: actualizar()
    T->>F: leer posiciones y retrasos
    F-->>T: GTFS-RT y visor de Renfe
    T->>TR: actualizar_retraso(nuevo)
    alt salto de 20 min o más
        TR->>TR: lo guarda como pendiente hasta la siguiente lectura
    else lectura confirmada
        TR->>TR: retraso_min = nuevo
    end
    T->>T: _eventos_trenes(): 30 min aviso, 60 min crítica, 5 min parado en vía crítica
    T->>A: POST /alertas (una por tren y umbral)
    P->>A: GET /alertas/resumen (cada 5 s)
    A-->>P: alertas sin leer
    P-->>P: aviso flotante y contador en la campana
```
