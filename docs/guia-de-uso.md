# Guía de uso de CCFE

Pasos para arrancar CCFE en tu ordenador, qué mirar en cada pantalla y qué cosas probar.

## 1. Lo que necesitas

| Programa | Para qué |
|---|---|
| Docker Desktop (abierto y con la ballena en verde) | Levanta los siete contenedores |
| Git | Descargar el repositorio |
| Python 3.12 (opcional) | Solo para pasar las pruebas fuera de Docker |

## 2. Arrancar

Abre una terminal en la carpeta `2. Desarrollo\CCFE` y ejecuta:

```bash
docker compose up -d --build
```

Cuando termine, comprueba que los siete contenedores están `healthy` (panel, usuarios, red, trenes, alertas, incidencias y asignaciones):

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
| http://localhost:8090/api/incidencias/docs | API de incidencias |
| http://localhost:8090/api/asignaciones/docs | API de vías de llegada |

La primera vez, el servicio de red descarga los horarios de Renfe (unos 16 MB). Mientras tanto los trenes aparecen sin nombres de estación; en medio minuto se completan solos.

## 3. Entrar

En la portada pulsa **Entrar** o **Entrar al centro de control** e introduce tu cuenta personal, con la forma `nombre.perfil@ccfe.es` (por ejemplo `carlos.operador@ccfe.es`). Los nombres son adrian, carlos, jorge, david y eduardo, y los perfiles `supervisor`, `operador`, `mantenimiento` y `consulta`; la contraseña de demostración es `ccfe123`. Los permisos de cada perfil están en el README.

## 4. Qué mirar en cada pantalla

| Pantalla | Qué probar |
|---|---|
| Portada | El mapa de España con los trenes moviéndose y las cifras del momento. Pulsa **Entrar al centro de control**. |
| Mapa | Las vías son de colores y los trenes blancos (negros en el mapa claro), con una franja del color de su tipo o línea. Cada tren apunta hacia donde va, va pegado a su línea y crece o mengua al hacer zoom. Si está en marcha deja una estela por la que corren destellos; si está parado, no. Un aro rojo que late es un tren parado en vía; un círculo con «!» junto al tren, retraso de 15 min o más (más grande desde 30 min), y un triángulo rojo, tren afectado por una incidencia. Acércate a una ciudad para ver los trenes a escala, con sus coches. Pulsa el botón de **capas** (arriba a la derecha) para cambiar entre mapa oscuro, claro, mapa del IGN y satélite, y para activar las vías reales o las estaciones. Escribe en el buscador (o pulsa `/`) un número de tren, una línea (C4) o una estación. Haz doble clic en un tipo de tren o estado para dejar solo ese. |
| Seguir un tren | Pulsa un tren y luego **Seguir en el mapa**: la cámara lo acompaña y el resto se atenúa. Entre lecturas de Renfe el tren sigue avanzando con su velocidad, así que se mueve de forma continua. Si arrastras el mapa, deja de seguirlo; la barra de abajo permite volver a seguirlo. |
| Ficha del tren | Mira la barra de progreso del viaje, las gráficas de la evolución del retraso y de la velocidad, y la línea de tiempo: paradas pasadas en gris, la siguiente con un pulso, la cuenta atrás de las tres próximas y la hora estimada (con la programada tachada) si va con retraso. Si le afecta una incidencia, aparece arriba con su retraso previsto. |
| Trenes | Pulsa una cabecera para ordenar, muévete con ↑ ↓ y abre la ficha con Intro. Arriba tienes el resumen por estado y **Exportar** descarga la lista filtrada en CSV. Las filas parpadean cuando cambia el estado o el retraso de un tren. |
| Estaciones | Busca una estación en el buscador del mapa (por ejemplo "Irun") o activa la capa **Estaciones** y pulsa una: se abre su ficha con los próximos trenes y su retraso. |
| Incidencias | Pulsa **Nueva incidencia**, elige tipo y gravedad, busca la estación de inicio y, si quieres, la de fin. Al registrarla sale un aviso, el tramo se pinta en rojo en el mapa y, en menos de 30 s, cada tren afectado lleva un triángulo rojo. Despliega **N trenes afectados** para verlos y pulsa uno para abrir su ficha. Prueba **Editar** (cambia la gravedad y mira cómo cambia el retraso estimado), **En curso**, **Resolver** y **Eliminar**. Las pestañas **Alertas** y **Avisos de Renfe** recogen las alertas automáticas y las incidencias oficiales de Cercanías. |
| Vía de llegada | En la ficha de un tren, en **Vía de llegada**, pulsa una vía libre y **Asignar**. Abre otro tren que vaya a la misma estación y pide la misma vía a la misma hora: sale **La vía está ocupada** con el tren que la ocupa y el botón **Asignar igualmente**. **Cambiar** y **Quitar** modifican o borran la asignación. |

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

Deben salir 59 pruebas en verde. No necesitan internet ni Docker.

## 8. Usar la API desde Python

`scripts/cliente_api.py` usa la API solo por HTTP, con `requests`: entra como supervisor, lista los trenes, crea una incidencia, asigna una vía, provoca el conflicto (409), la asigna igualmente y lo borra todo al final. Comprueba cada código de estado y para si alguno no es el esperado.

```bash
.venv/Scripts/pip install -r requirements-dev.txt
.venv/Scripts/python scripts/cliente_api.py
```

Para usarlo contra la web de otro ordenador de la misma red, cambia la dirección: en PowerShell, `$env:CCFE_URL="http://192.168.1.34:8090/api"` (la IP del equipo que tiene Docker en marcha). La cuenta se cambia con `CCFE_EMAIL` y `CCFE_PASSWORD`.

## 9. Parar

```bash
docker compose down
```

Los horarios descargados se guardan en el volumen `datos_red`, así que el siguiente arranque es más rápido. Para borrarlos también: `docker compose down -v`.

## 10. Problemas habituales

| Problema | Solución |
|---|---|
| El puerto 8090 está ocupado | Cambia `8090:80` en `docker-compose.yml` por otro, por ejemplo `8190:80` |
| El mapa sale gris | No hay internet para las teselas del mapa; los trenes siguen funcionando |
| No aparecen trenes | Renfe no responde o es de madrugada; CCFE lo reintenta cada 15 s y avisa en Alertas cuando vuelve |
| El mapa cambia solo a OpenStreetMap | El proveedor del mapa elegido no responde; elige otro en Capas cuando vuelva |
| Los trenes no tienen nombre de estación | El servicio de red aún está cargando los horarios; espera medio minuto |
| La sesión caduca | El token dura 60 minutos; vuelve a entrar |
