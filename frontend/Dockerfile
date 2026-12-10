# Imagen del panel web: nginx sirve la web y reenvía /api/<servicio>/ a cada microservicio.
FROM nginx:1.28-alpine

COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY frontend/web/ /usr/share/nginx/html/

EXPOSE 80

# Docker comprueba cada 30 s que nginx responde.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --start-interval=2s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
