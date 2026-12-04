# Centro de control ferroviario en España

Todos los trenes de Renfe sobre el mapa de España, en tiempo real.

![Portada de CCFE](docs/capturas/portada.png)

| Mapa | Trenes | Alertas |
|---|---|---|
| ![Mapa](docs/capturas/mapa.png) | ![Trenes](docs/capturas/trenes.png) | ![Alertas](docs/capturas/alertas.png) |

## Qué hace

- Muestra AVE, Alvia, Media Distancia y Cercanías moviéndose sobre la red ferroviaria.
- Permite seguir un tren y ver su recorrido, su retraso y su próxima parada.
- Registra incidencias (averías, obras, vía única, meteorología): calcula los trenes afectados y su retraso previsto, las dibuja en el mapa y avisa.
- Asigna la vía de llegada de cada tren en su próxima estación y detecta si choca con otro.
- Avisa de retrasos graves, trenes parados en vía y fuentes caídas.
- Lee los datos abiertos de Renfe cada 15 segundos.

## Arrancar

```bash
git clone https://github.com/adriaanlopz/CCFE.git
cd CCFE
docker compose up -d --build
```

Abre http://localhost:8090 y entra con una cuenta personal: `<nombre>.<perfil>@ccfe.es` / `ccfe123` (por ejemplo `adrian.supervisor@ccfe.es`). Cada miembro (adrian, carlos, jorge, david, eduardo) tiene los cuatro perfiles:

| Perfil | Qué puede hacer |
|---|---|
| `supervisor` | Todo: registrar, editar, resolver y eliminar incidencias, asignar vías y gestionar usuarios |
| `operador` | Registrar, editar y resolver incidencias y asignar vías de llegada |
| `mantenimiento` | Atender incidencias (editar, marcar en curso y resolver); no las registra ni asigna vías |
| `consulta` | Solo lectura: mapa, trenes, alertas e incidencias |

También puedes pulsar **Entrar como invitado** para entrar sin credenciales con el perfil `consulta` (solo lectura). Se desactiva con `INVITADO=0` en el `.env`.

Sin internet o de madrugada: `TRENES_FUENTES=grabado docker compose up -d`.

Para publicarlo en internet con HTTPS (DigitalOcean) seguimos estos pasos [guía de despliegue](docs/despliegue.md).

Se puede acceder a él a través de https://ccfe-tren.duckdns.org/

## Arquitectura

```mermaid
flowchart LR
    U[Navegador] --> P[panel<br>nginx :8090]
    P -->|/api/usuarios| US[usuarios]
    P -->|/api/red| R[red]
    P -->|/api/trenes| T[trenes]
    P -->|/api/alertas| A[alertas]
    P -->|/api/incidencias| I[incidencias]
    P -->|/api/asignaciones| V[asignaciones]
    T -->|cada 15 s| RENFE[(Renfe<br>tiempo real)]
    R -->|al arrancar| GTFS[(Renfe<br>horarios)]
    T --> R
    T --> A
    T --> I
    I --> R
    I --> A
```

Seis APIs FastAPI con JWT, un Dockerfile común y `docker-compose.yml`. Más detalle en [arquitectura](docs/arquitectura.md), [diagramas](docs/modelado.md) y [guía de uso](docs/guia-de-uso.md).
