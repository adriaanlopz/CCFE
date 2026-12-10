# Imagen común de los seis microservicios: el argumento SERVICIO elige cuál se copia y se arranca.
FROM python:3.12-slim

# Servicio que se construye: usuarios, red, trenes, alertas, incidencias o asignaciones.
ARG SERVICIO=trenes

# Python sin archivos .pyc ni búfer de salida; el servicio escucha en el puerto 8000.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_ROOT_USER_ACTION=ignore \
    SERVICIO=${SERVICIO} \
    PORT=8000

WORKDIR /app

# Usuario sin privilegios para no ejecutar el servicio como root.
RUN useradd --create-home --shell /usr/sbin/nologin ccfe

# Primero las dependencias, para que Docker reutilice esta capa si solo cambia el código.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Código común, muestra grabada de Renfe y código del servicio elegido.
COPY comun/ comun/
COPY muestras/ muestras/
COPY servicios/${SERVICIO}/ ${SERVICIO}/

# Carpeta /datos para la caché de horarios; todo queda a nombre del usuario ccfe.
RUN mkdir -p /datos && chown -R ccfe:ccfe /app /datos && chmod -R u+rwX,go-w /app

USER ccfe

EXPOSE 8000

# Docker comprueba cada 30 s que el servicio responde en /health.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --start-interval=2s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ.get('PORT', '8000') + '/health', timeout=2)" || exit 1

# Arranca la API del servicio con uvicorn.
CMD ["sh", "-c", "exec uvicorn ${SERVICIO}.main:app --host 0.0.0.0 --port ${PORT}"]
