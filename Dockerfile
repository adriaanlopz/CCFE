FROM python:3.12-slim

ARG SERVICIO=trenes

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_ROOT_USER_ACTION=ignore \
    SERVICIO=${SERVICIO} \
    PORT=8000

WORKDIR /app

RUN useradd --create-home --shell /usr/sbin/nologin trenops

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY comun/ comun/
COPY muestras/ muestras/
COPY servicios/${SERVICIO}/ ${SERVICIO}/

RUN mkdir -p /datos && chown -R trenops:trenops /app /datos && chmod -R u+rwX,go-w /app

USER trenops

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --start-interval=2s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ.get('PORT', '8000') + '/health', timeout=2)" || exit 1

CMD ["sh", "-c", "exec uvicorn ${SERVICIO}.main:app --host 0.0.0.0 --port ${PORT}"]
