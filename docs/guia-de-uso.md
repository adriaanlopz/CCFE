# Guía de uso de TrenOps

Pasos para arrancar TrenOps en tu ordenador, qué mirar en cada pantalla y qué cosas probar.

## 1. Lo que necesitas

| Programa | Para qué |
|---|---|
| Docker Desktop (abierto y con la ballena en verde) | Levanta los cinco contenedores |
| Git | Descargar el repositorio |
| Python 3.12 (opcional) | Solo para pasar las pruebas fuera de Docker |

## 2. Arrancar

Abre una terminal en la carpeta `2. Desarrollo\trenops` y ejecuta:

```bash
docker compose up -d --build
```

Cuando termine, comprueba que los cinco contenedores están `healthy`:

```bash
docker compose ps
```

| Dirección | Qué es |
|---|---|
| http://localhost:8090 | El panel |
| http://localhost:8090/api/trenes/docs | API de trenes (Swagger) |
| http://localhost:8090/api/red/docs | API de red |
| http://localhost:8090/api/alertas/docs | API de alertas |
| http://localhost:8090/api/usuarios/docs | API de usuarios |

La primera vez, el servicio de red descarga los horarios de Renfe (unos 16 MB). Mientras tanto los trenes aparecen sin nombres de estación; en medio minuto se completan solos.

## 3. Entrar

En la portada pulsa **Entrar** (arriba a la derecha) o **Entrar al centro de control**. En la ventana que se abre, pulsa **Adrián · supervisor** o **Adrián · operador**.

| Rol | Qué puede hacer |
|---|---|
| Operador | Ver todo y marcar alertas como leídas |
| Supervisor | Lo mismo, y además forzar una lectura de Renfe y recargar los horarios |

## 4. Qué mirar en cada pantalla

| Pantalla | Qué probar |
|---|---|
| Portada | Antes de entrar verás el mapa de España con los trenes moviéndose y las cifras del momento. **Cómo funciona** explica el sistema en tres pasos (útil para presentarlo). Pulsa **Entrar al centro de control**. |
| Mapa | Las vías son de colores y los trenes blancos (negros en el mapa claro), con una franja del color de su tipo o línea. Cada tren apunta hacia donde va, va pegado a su línea y crece o mengua al hacer zoom. Si está en marcha deja una estela por la que corren destellos; si está parado, no. Un aro rojo que late es un tren parado en vía y un punto naranja, retraso de 15 min o más. Acércate a una ciudad para ver los trenes a escala, con sus coches. Pulsa el botón de **capas** (arriba a la derecha) para cambiar entre mapa oscuro, claro, mapa del IGN y satélite, y para activar las vías reales o las estaciones. Escribe en el buscador (o pulsa `/`) un número de tren, una línea (C4) o una estación. Haz doble clic en un tipo de tren o estado para dejar solo ese. |
| Seguir un tren | Pulsa un tren y luego **Seguir en el mapa**: la cámara lo acompaña y el resto se atenúa. Entre lecturas de Renfe el tren sigue avanzando con su velocidad, así que se mueve de forma continua. Si arrastras el mapa, deja de seguirlo; la barra de abajo permite volver a seguirlo. |
| Ficha del tren | Mira la barra de progreso del viaje y la línea de tiempo: paradas ya pasadas en gris, la siguiente con un pulso y la hora estimada en naranja (con la programada tachada) si va con retraso. |
| Trenes | Ordena por retraso, filtra por tipo o estado y pulsa una fila para abrir la ficha. |
| Estaciones | Busca una estación en el buscador del mapa (por ejemplo "Irun") o activa la capa **Estaciones** y pulsa una: se abre su ficha con los próximos trenes y su retraso. |
| Alertas | Pestaña **Detectadas por TrenOps** para las alertas propias y **Avisos oficiales de Renfe** para las incidencias de Cercanías. La campana de arriba cuenta las no leídas. |
| Fuentes | Cada tarjeta explica qué es la fuente y para qué se usa. Comprueba que las cinco están en **Funcionando**; el historial tiene una barra por lectura (más alta = Renfe tardó más; roja = falló). Abajo hay un glosario. Como supervisor, pulsa **Leer ahora**. |

## 5. Qué esperar según la hora

| Momento | Trenes en el mapa |
|---|---|
| De 6:00 a 23:00 | Cientos de trenes: AVE, Alvia, Avant, MD y Cercanías de todos los núcleos |
| De madrugada | Muy pocos (unos 10), casi todos con retraso o llegando a destino |

Si quieres enseñarlo de madrugada o sin internet, usa el modo grabado.

## 6. Modo grabado (sin internet)

```bash
docker compose down
```

En PowerShell:

```powershell
$env:TRENES_FUENTES="grabado"; docker compose up -d
```

El panel muestra **modo grabado** abajo a la izquierda del mapa. Para volver al directo, cierra la terminal (o borra la variable) y repite `docker compose up -d`. Para grabar una muestra nueva de un momento con mucho tráfico:

```bash
.venv/Scripts/python scripts/grabar_muestra.py
```

## 7. Pasar las pruebas

```bash
python -m venv .venv
.venv/Scripts/pip install -r requirements-dev.txt
.venv/Scripts/python -m pytest
```

Deben salir 26 pruebas en verde. No necesitan internet ni Docker.

## 8. Parar

```bash
docker compose down
```

Los horarios descargados se guardan en el volumen `datos_red`, así que el siguiente arranque es más rápido. Para borrarlos también: `docker compose down -v`.

## 9. Problemas habituales

| Problema | Solución |
|---|---|
| El puerto 8090 está ocupado | Cambia `8090:80` en `docker-compose.yml` por otro, por ejemplo `8190:80` |
| El mapa sale gris | No hay internet para las teselas del mapa; los trenes siguen funcionando |
| Fuentes en rojo | Renfe no responde; TrenOps lo reintenta cada 15 s y avisa en Alertas cuando vuelve |
| El mapa cambia solo a OpenStreetMap | El proveedor del mapa elegido no responde; elige otro en Capas cuando vuelva |
| Los trenes no tienen nombre de estación | El servicio de red aún está cargando los horarios; mira **Fuentes** |
| La sesión caduca | El token dura 60 minutos; vuelve a entrar |
