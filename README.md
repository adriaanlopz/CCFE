# Centro de control ferroviario en España

Todos los trenes de Renfe sobre el mapa de España, en tiempo real.

![Portada de TrenOps](docs/capturas/portada.png)

| Mapa | Mapa claro | Fuentes |
|---|---|---|
| ![Mapa](docs/capturas/mapa.png) | ![Mapa claro](docs/capturas/mapa-claro.png) | ![Fuentes](docs/capturas/fuentes.png) |

## Qué hace

- Muestra AVE, Alvia, Media Distancia y Cercanías moviéndose sobre la red ferroviaria.
- Permite seguir un tren y ver su recorrido, su retraso y su próxima parada.
- Avisa de retrasos graves, trenes parados en vía y fuentes caídas.
- Lee los datos abiertos de Renfe cada 15 segundos.

## Arrancar

```bash
git clone https://github.com/adriaanlopz/trenops.git
cd trenops
docker compose up -d --build
```

Abre http://localhost:8090 y entra con `adrian.supervisor@trenops.es` / `supervisor123`.

Sin internet o de madrugada: `TRENES_FUENTES=grabado docker compose up -d`.

## Arquitectura

```mermaid
flowchart LR
    U[Navegador] --> P[panel<br>nginx :8090]
    P -->|/api/usuarios| US[usuarios]
    P -->|/api/red| R[red]
    P -->|/api/trenes| T[trenes]
    P -->|/api/alertas| A[alertas]
    T -->|cada 15 s| RENFE[(Renfe<br>tiempo real)]
    R -->|al arrancar| GTFS[(Renfe<br>horarios)]
    T --> R
    T --> A
```

Python 3.12 · FastAPI · JWT · Docker Compose · nginx · Leaflet · pytest

## Más información

| Documento | Contenido |
|---|---|
| [Guía de uso](docs/guia-de-uso.md) | Cómo arrancarlo y qué probar |
| [Arquitectura](docs/arquitectura.md) | Servicios, API y cómo se mueven los trenes |
| [Fuentes de datos](docs/fuentes-de-datos.md) | Qué publica Renfe y cómo se usa |

Datos de Renfe (CC BY 4.0). Mapas de Esri, IGN (CC BY 4.0), OpenStreetMap y OpenRailwayMap. Proyecto educativo.
