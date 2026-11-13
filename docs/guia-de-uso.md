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

En la pantalla de acceso pulsa **Adrián · supervisor** o **Adrián · operador** y luego **Entrar**.

| Rol | Qué puede hacer |
|---|---|
| Operador | Ver todo y marcar alertas como leídas |
| Supervisor | Lo mismo, y además forzar una lectura de Renfe y recargar los horarios |

## 4. Qué mirar en cada pantalla

| Pantalla | Qué probar |
|---|---|
| Mapa | Acerca el mapa a Madrid o Barcelona para ver los Cercanías. Pasa el ratón por un tren para ver su resumen y pulsa para abrir la ficha. Desmarca tipos o estados en el panel de filtros. Escribe un número de tren, una línea (C4) o una estación en el buscador. Activa **Mostrar estaciones**. |
| Ficha del tren | Mira el recorrido con las paradas ya pasadas en gris y la hora estimada en naranja si va con retraso. Pulsa **Seguir tren** para que el mapa lo acompañe. |
| Trenes | Ordena por retraso, filtra por tipo o estado y pulsa una fila para abrir la ficha. |
| Estaciones | Busca "Atocha", "Sants" o "Irun" y mira qué trenes van a pasar y con cuánto retraso. |
| Alertas | Pestaña **Detectadas por TrenOps** para las alertas propias y **Avisos oficiales de Renfe** para las incidencias de Cercanías. La campana de arriba cuenta las no leídas. |
| Fuentes | Comprueba que las cinco fuentes están en **Funcionando**. Como supervisor, pulsa **Actualizar ahora**. |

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
| Fuentes en rojo | Renfe no responde; TrenOps lo reintenta cada 20 s y avisa en Alertas cuando vuelve |
| Los trenes no tienen nombre de estación | El servicio de red aún está cargando los horarios; mira **Fuentes** |
| La sesión caduca | El token dura 60 minutos; vuelve a entrar |
