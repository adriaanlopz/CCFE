# Despliegue en DigitalOcean con HTTPS

```
Navegador ──https:443──▶ caddy (certificado Let's Encrypt) ──▶ panel (nginx :80) ──▶ /api/* ──▶ 6 APIs FastAPI
             http:80 ──▶ redirige a https
```

Solo los puertos 80 y 443 quedan abiertos a internet. El panel (8090) y las APIs (8091-8096) se publican en `127.0.0.1`.

## 1. Dominio

Crea un registro DNS de tipo **A** que apunte a la IP del Droplet (dominio propio o subdominio gratuito de DuckDNS).
Compruébalo con `ping ccfe.tudominio.com` antes de arrancar.

## 2. Servidor

```bash
ssh root@IP_DEL_DROPLET
apt update && apt -y upgrade
curl -fsSL https://get.docker.com | sh
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

## 3. Código y configuración

```bash
git clone https://github.com/adriaanlopz/CCFE.git && cd CCFE
cp .env.example .env
nano .env
```

`.env` en el servidor:

```
JWT_SECRET=<salida de: openssl rand -hex 32>
TRENES_FUENTES=directo
TRENES_INTERVALO=15
COMPOSE_PROFILES=produccion
DOMINIO=ccfe.tudominio.com
CORS_ORIGINS=https://ccfe.tudominio.com
DEMO_PASSWORD=<contraseña de las cuentas de demo>
```

## 4. Arrancar

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f caddy
```

Abre `https://ccfe.tudominio.com`.

## 5. Actualizar

```bash
cd ~/CCFE && git pull && docker compose up -d --build
```

## Problemas frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| Caddy no obtiene el certificado | DNS sin propagar o puertos 80/443 cerrados | `dig +short DOMINIO` debe dar la IP; abre 80 y 443 en el firewall |
| "Sin conexión con CCFE" en la portada | Alguna API no arrancó | `docker compose ps` y `docker compose logs <servicio>` |
| No aparecen trenes | Renfe no responde desde la IP del servidor | `TRENES_FUENTES=grabado` en `.env` y `docker compose up -d` |
| Login falla con `ccfe123` | `DEMO_PASSWORD` cambiada en `.env` | Usa la contraseña de `.env` |
