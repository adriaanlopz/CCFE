# Modelado de CCFE

Diagramas de la Entrega 1: casos de uso, clases y tres diagramas de secuencia. Están sacados del código, así que cada nombre se puede buscar en `servicios/`.

## Problema

Un centro de control ferroviario necesita ver dónde está cada tren, saber cuáles van con retraso o parados y reaccionar cuando pasa algo en la vía. CCFE lee los datos abiertos de Renfe en tiempo real y añade lo que Renfe no publica: el registro de incidencias con los trenes a los que afectan y la asignación de vías de llegada en las estaciones, con detección de conflictos. Cada persona del centro entra con un perfil que decide qué puede hacer.

## Casos de uso

```mermaid
flowchart LR
    CON(("Consulta"))
    MAN(("Mantenimiento"))
    OPE(("Operador"))
    SUP(("Supervisor"))
    REL(("Reloj<br>cada 15 s"))
    subgraph CCFE
        UC1(["Iniciar sesión"])
        UC2(["Ver los trenes en el mapa"])
        UC3(["Consultar la ficha de un tren"])
        UC4(["Revisar alertas y avisos de Renfe"])
        UC5(["Ver incidencias y trenes afectados"])
        UC6(["Editar, poner en curso<br>o resolver una incidencia"])
        UC7(["Registrar una incidencia"])
        UC8(["Asignar la vía de llegada"])
        UC9(["Asignar igualmente<br>una vía ocupada"])
        UC10(["Eliminar una incidencia"])
        UC11(["Gestionar usuarios"])
        UC12(["Leer Renfe y detectar<br>retrasos y trenes parados"])
    end
    CON --- UC1 & UC2 & UC3 & UC4 & UC5
    MAN --- UC6
    OPE --- UC7 & UC8
    SUP --- UC10 & UC11
    MAN -. "hereda de" .-> CON
    OPE -. "hereda de" .-> MAN
    SUP -. "hereda de" .-> OPE
    REL --- UC12
    UC7 -. "include" .-> UC5
    UC9 -. "extend: vía ocupada" .-> UC8
```

| Actor | Casos de uso propios | Hereda |
|---|---|---|
| Consulta | Iniciar sesión, mapa, ficha de un tren, alertas y avisos, incidencias y trenes afectados | Nada |
| Mantenimiento | Editar, poner en curso y resolver incidencias | Todo lo de Consulta |
| Operador | Registrar incidencias y asignar vías de llegada | Todo lo de Mantenimiento |
| Supervisor | Eliminar incidencias y gestionar usuarios | Todo lo de Operador |
| Reloj | Cada 15 s el servicio de trenes lee Renfe, cruza los trenes con las incidencias activas y crea alertas | |

## Clases

### Incidencias

```mermaid
classDiagram
    direction LR
    class Incidencia {
        <<abstract>>
        +id: str
        +titulo: str
        +descripcion: str
        +gravedad: Gravedad
        +estado: EstadoIncidencia
        +aviso_viajeros: str
        +creada_por: str
        +creada_en: datetime
        +retraso_estimado() int*
        +radio_m() int
        +corta_la_via() bool
        +activa() bool
        +tramo() str
        +actualizar(usuario: str, cambios) None
        +cambiar_estado(nuevo: EstadoIncidencia, usuario: str) None
        +geometria() dict
    }
    class Averia {
        +retraso_estimado() int
        +corta_la_via() bool
    }
    class Obras {
        +retraso_estimado() int
    }
    class ViaUnica {
        +retraso_estimado() int
    }
    class Meteorologia {
        +retraso_estimado() int
        +radio_m() int
    }
    class OtraIncidencia {
        +retraso_estimado() int
    }
    class Punto {
        +codigo: str
        +nombre: str
        +lat: float
        +lon: float
        +a_dict() dict
    }
    class Cambio {
        +momento: datetime
        +usuario: str
        +accion: str
        +a_dict() dict
    }
    class Gravedad {
        <<enumeration>>
        LEVE
        MODERADA
        GRAVE
    }
    class EstadoIncidencia {
        <<enumeration>>
        ABIERTA
        EN_CURSO
        RESUELTA
    }
    class IncidenciasService {
        -incidencias: Dict~str, Incidencia~
        +crear(tipo, titulo, gravedad, desde, hasta, usuario) Incidencia
        +listar(estado, solo_activas) List~Incidencia~
        +modificar(id, usuario, cambios) Incidencia
        +cambiar_estado(id, estado, usuario) Incidencia
        +eliminar(id) Incidencia
        +afectados(id) List~dict~
    }
    class ClientesIncidencias {
        +estaciones(codigos) Dict
        +afectados(geometria) List
        +avisar(alerta) None
    }
    class ClienteServicio {
        +nombre: str
        +url_base: str
        +get(ruta, token)
        +post(ruta, token)
        +put(ruta, token)
        +delete(ruta, token)
    }

    Incidencia <|-- Averia
    Incidencia <|-- Obras
    Incidencia <|-- ViaUnica
    Incidencia <|-- Meteorologia
    Incidencia <|-- OtraIncidencia
    Incidencia "1" *-- "1..2" Punto : se sitúa en
    Incidencia "1" *-- "1..*" Cambio : historial
    Incidencia ..> Gravedad : usa
    Incidencia ..> EstadoIncidencia : usa
    IncidenciasService "1" o-- "0..*" Incidencia : gestiona
    IncidenciasService "1" --> "1" ClientesIncidencias : avisa con
    ClientesIncidencias "1" *-- "3" ClienteServicio : red, trenes, alertas
```

### Vías, alertas y usuarios

```mermaid
classDiagram
    direction TB
    class AsignacionVia {
        +id: str
        +estacion: str
        +via: str
        +tren_id: str
        +llegada: datetime
        +minutos: int
        +asignada_por: str
        +cambios: List~str~
        +salida() datetime
        +ocupa(estacion, via, desde, hasta) bool
        +solapa(otra: AsignacionVia) bool
        +mover(usuario: str, via: str, minutos: int) None
        +caducada(ahora: datetime) bool
    }
    class ConflictoVia {
        <<exception>>
        +conflictos: List~AsignacionVia~
    }
    class AsignacionesService {
        -asignaciones: Dict~str, AsignacionVia~
        +crear(estacion, via, tren_id, llegada, minutos, forzar) AsignacionVia
        +conflictos(estacion, via, desde, hasta) List~AsignacionVia~
        +mover(id, usuario, via, minutos, forzar) AsignacionVia
        +eliminar(id) AsignacionVia
        +vias_libres(estacion, llegada, minutos) List~str~
    }
    class Alerta {
        +id: str
        +tipo: str
        +titulo: str
        +mensaje: str
        +nivel: NivelAlerta
        +fecha: datetime
        +leida: bool
        +marcar_leida(usuario: str) None
        +urgente() bool
    }
    class AlertaTren {
        +tren_id: str
        +numero: str
    }
    class AvisoRenfe {
        +id_renfe: str
        +lineas: List~str~
        +urgente() bool
    }
    class NivelAlerta {
        <<enumeration>>
        INFO
        AVISO
        CRITICA
    }
    class AlertasService {
        -alertas: Dict~str, Alerta~
        -avisos: Dict~str, AvisoRenfe~
        +crear(tipo, nivel, titulo, mensaje) Alerta
        +listar(tipo, nivel, solo_sin_leer) List~Alerta~
        +marcar_leida(id, usuario) Alerta
        +sincronizar_avisos(avisos) dict
    }
    class Usuario {
        <<abstract>>
        +id: str
        +nombre: str
        +email: str
        -_password_hash: str
        +activo: bool
        +rol() str*
        +puede_gestionar() bool*
        +comprobar_password(password: str) bool
        +cambiar_password(nueva: str) None
    }
    class Operador {
        +turno: str
        +rol() str
    }
    class Mantenimiento {
        +especialidad: str
        +rol() str
    }
    class Consulta {
        +rol() str
    }
    class Supervisor {
        +area: str
        +rol() str
        +puede_gestionar() bool
    }
    class UsuariosService {
        -usuarios: Dict~str, Usuario~
        +registrar(tipo, nombre, email, password) Usuario
        +autenticar(email, password) Usuario
        +listar() List~Usuario~
        +desactivar(id) Usuario
    }

    AsignacionesService "1" o-- "0..*" AsignacionVia : gestiona
    AsignacionesService ..> ConflictoVia : lanza
    ConflictoVia "1" --> "1..*" AsignacionVia : choca con
    Alerta <|-- AlertaTren
    Alerta <|-- AvisoRenfe
    Alerta ..> NivelAlerta : usa
    AlertasService "1" o-- "0..*" Alerta : guarda
    Usuario <|-- Operador
    Operador <|-- Mantenimiento
    Operador <|-- Consulta
    Operador <|-- Supervisor
    UsuariosService "1" o-- "0..*" Usuario : registra
```

### Tiempo real: trenes y red

```mermaid
classDiagram
    direction LR
    class Tren {
        <<abstract>>
        +id: str
        +numero: str
        +retraso_min: int
        +estacion_siguiente: str
        +hora_llegada_siguiente: datetime
        -retraso_pendiente: int
        +categoria() Categoria*
        +actualizar_retraso(nuevo: int) None
        +registrar_posicion(lat: float, lon: float, momento: datetime) None
        +velocidad_kmh() float
        +rumbo() float
        +estado(ahora: datetime, cerca_de_estacion: bool) EstadoTren
        +puntual() bool
    }
    class TrenVisor {
        +codigo_producto: int
        +origen: str
        +destino: str
        +categoria() Categoria
    }
    class TrenCercanias {
        +id_viaje: str
        +via: str
        +estado_gtfs: str
        +categoria() Categoria
    }
    class Posicion {
        +lat: float
        +lon: float
        +momento: datetime
        +distancia_a(otra: Posicion) float
    }
    class Categoria {
        <<enumeration>>
        ALTA_VELOCIDAD
        LARGA_DISTANCIA
        MEDIA_DISTANCIA
        CERCANIAS
    }
    class EstadoTren {
        <<enumeration>>
        EN_MARCHA
        PARADO_ESTACION
        PARADO_VIA
        SIN_SENAL
    }
    class TrenesService {
        -trenes: Dict~str, Tren~
        -incidencias: List~dict~
        +actualizar() None
        +afectados(estaciones, tramo, radio_m) List~dict~
        +listar() List~dict~
        +detalle(id) dict
        +estadisticas() dict
    }
    class LectorFuentes {
        +modo: str
        +leer(nombre: str) dict
    }
    class EstadoFuente {
        +nombre: str
        +ultimo_ok: datetime
        +ultimo_error: str
    }
    class RedService {
        -estaciones: Dict~str, Estacion~
        +cargar(gtfs_ld, gtfs_cercanias) None
        +buscar(texto: str) List~Estacion~
        +resolver(codigos, viajes) dict
    }
    class Estacion {
        +codigo: str
        +nombre: str
        +lat: float
        +lon: float
        -_servicios: Set~str~
        +distancia_a(lat, lon) float
    }
    class LineaCercanias {
        +id: str
        +nombre: str
        +color: str
    }
    class Viaje {
        +id: str
    }

    Tren <|-- TrenVisor
    Tren <|-- TrenCercanias
    Tren "1" *-- "0..40" Posicion : historial
    Tren ..> Categoria : usa
    Tren ..> EstadoTren : calcula
    TrenesService "1" o-- "0..*" Tren : sigue
    TrenesService "1" --> "1" LectorFuentes : lee Renfe con
    LectorFuentes "1" *-- "5" EstadoFuente : vigila
    TrenesService ..> RedService : POST /resolver
    RedService "1" o-- "0..*" Estacion : conoce
    RedService "1" o-- "0..*" LineaCercanias : conoce
    Viaje "0..*" --> "0..1" LineaCercanias : pertenece a
```

| Concepto de POO o de UML | Dónde se ve |
|---|---|
| Clase abstracta | `Tren`, `Incidencia` y `Usuario`: no se pueden crear directamente |
| Generalización | Cinco tipos de incidencia, dos de tren, dos de alerta y cuatro perfiles de usuario (`Operador`, del que heredan `Mantenimiento`, `Consulta` y `Supervisor`) |
| Polimorfismo | Cada incidencia calcula su `retraso_estimado()`: una obra programada estima el 60 %, una vía única suma 10 min y la meteorología multiplica por 10 el `radio_m()`. Cada perfil responde a `rol()` |
| Encapsulación | `-_password_hash` solo se toca con `comprobar_password()` y `cambiar_password()`; `AsignacionVia.mover()` valida y guarda el cambio en su historial |
| Composición (rombo negro) | Una incidencia crea sus `Punto` y su historial de `Cambio`; un tren, sus `Posicion` |
| Agregación (rombo blanco) | Los servicios guardan objetos que tienen identidad propia (`IncidenciasService` agrega `Incidencia`) |
| Asociación con multiplicidad | `Incidencia "1" *-- "1..2" Punto`, `ConflictoVia "1" --> "1..*" AsignacionVia` |
| Dependencia (discontinua) | `AsignacionesService ..> ConflictoVia : lanza`, `TrenesService ..> RedService` |
| Enumeración | `Gravedad`, `EstadoIncidencia`, `NivelAlerta`, `Categoria`, `EstadoTren` |
| Excepción propia | `ConflictoVia` lleva los trenes con los que choca y la API la convierte en un 409 |

## Secuencia 1: registrar una incidencia y ver los trenes afectados

```mermaid
sequenceDiagram
    actor O as Operador
    participant P as Panel
    participant I as incidencias
    participant R as red
    participant A as alertas
    participant T as trenes
    O->>P: tipo, gravedad, tramo<br/>y descripción
    P->>I: POST /incidencias (JWT)
    I->>I: comprobar token<br/>y perfil
    alt perfil sin permiso
        I-->>P: 403: perfil sin permiso
    end
    I->>R: POST /resolver
    R-->>I: nombres y coordenadas
    I->>I: TIPOS[tipo]() crea<br/>Averia, Obras...
    I->>A: POST /alertas<br/>(token de servicio)
    I-->>P: 201 con tramo<br/>y retraso estimado
    loop cada 15 s
        T->>I: GET /incidencias?activas=true
        I-->>T: incidencias con su geometría
        T->>T: afectados(): trenes<br/>en el tramo o con<br/>parada en él
    end
    P->>T: GET /trenes (cada 5 s)
    T-->>P: trenes con incidencia<br/>y retraso previsto
    P-->>O: tramo rojo, triángulos<br/>y lista de afectados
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
    AS->>AS: conflictos():<br/>¿se solapa?
    alt vía ocupada
        AS-->>S: lanza ConflictoVia
        S-->>P: 409 con los trenes<br/>que la ocupan
        P-->>O: «Vía ocupada» y<br/>«Asignar igualmente»
        O->>P: Asignar igualmente
        P->>S: POST /asignaciones (forzar=true)
        S->>AS: crear(forzar=true)
    end
    AS-->>S: AsignacionVia
    S-->>P: 201
    P-->>O: «Vía 2 asignada»<br/>con llegada y salida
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
        TR->>TR: pendiente hasta<br/>la siguiente lectura
    else lectura confirmada
        TR->>TR: retraso_min = nuevo
    end
    T->>T: _eventos_trenes():<br/>30 y 60 min de retraso,<br/>5 min parado en vía
    T->>A: POST /alertas<br/>(una por tren y umbral)
    P->>A: GET /alertas/resumen (cada 5 s)
    A-->>P: alertas sin leer
    P-->>P: aviso flotante<br/>y campana
```
