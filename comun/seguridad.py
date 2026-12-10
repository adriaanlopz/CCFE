"""Seguridad común: contraseñas con PBKDF2, tokens JWT y comprobación de roles."""

import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

CLAVE_JWT = os.getenv("JWT_SECRET", "ccfe-clave-solo-para-desarrollo-local")
ALGORITMO_JWT = "HS256"
MINUTOS_VALIDEZ = int(os.getenv("JWT_MINUTOS", "60"))
ITERACIONES_HASH = 200_000

esquema_bearer = HTTPBearer(auto_error=False)


class UsuarioToken(BaseModel):
    """Datos del usuario sacados del token JWT."""
    id: str
    nombre: str
    rol: str
    token: str

    @property
    def es_supervisor(self) -> bool:
        """Indica si el usuario del token es supervisor."""
        return self.rol == "supervisor"


def cifrar_password(password: str) -> str:
    """Cifra la contraseña con PBKDF2-SHA256 y una sal aleatoria; devuelve «sal$resumen»."""
    sal = secrets.token_hex(16)
    resumen = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(sal), ITERACIONES_HASH)
    return f"{sal}${resumen.hex()}"


def comprobar_password(password: str, guardado: str) -> bool:
    """Comprueba una contraseña contra su resumen guardado, en tiempo constante."""
    sal, resumen = guardado.split("$")
    calculado = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(sal), ITERACIONES_HASH)
    return hmac.compare_digest(calculado.hex(), resumen)


def crear_token(usuario_id: str, nombre: str, rol: str, minutos: int = MINUTOS_VALIDEZ) -> str:
    """Crea un token JWT firmado con el id, el nombre y el rol del usuario."""
    ahora = datetime.now(timezone.utc)
    datos = {"sub": usuario_id, "nombre": nombre, "rol": rol, "iat": ahora, "exp": ahora + timedelta(minutes=minutos)}
    return jwt.encode(datos, CLAVE_JWT, algorithm=ALGORITMO_JWT)


def token_servicio(nombre: str) -> str:
    """Crea un token de 5 minutos para que un servicio llame a otro."""
    return crear_token(f"servicio-{nombre}", f"Servicio {nombre}", "servicio", minutos=5)


def leer_token(token: str) -> UsuarioToken:
    """Valida un token JWT y devuelve sus datos; 401 si ha caducado o no es válido."""
    try:
        datos = jwt.decode(token, CLAVE_JWT, algorithms=[ALGORITMO_JWT])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "El token ha caducado", {"WWW-Authenticate": "Bearer"})
    except jwt.InvalidTokenError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token no válido", {"WWW-Authenticate": "Bearer"})
    return UsuarioToken(id=datos["sub"], nombre=datos["nombre"], rol=datos["rol"], token=token)


def usuario_actual(credenciales: HTTPAuthorizationCredentials | None = Depends(esquema_bearer)) -> UsuarioToken:
    """Dependencia de FastAPI que exige un token y devuelve su usuario."""
    if credenciales is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Falta el token", {"WWW-Authenticate": "Bearer"})
    return leer_token(credenciales.credentials)


def solo_supervisor(usuario: UsuarioToken = Depends(usuario_actual)) -> UsuarioToken:
    """Dependencia que solo deja pasar a los supervisores."""
    if not usuario.es_supervisor:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo un supervisor puede hacer esta operación")
    return usuario


def con_rol(*roles: str):
    """Dependencia que solo deja pasar a los roles indicados (el servicio interno siempre puede)."""
    permitidos = set(roles) | {"servicio"}

    def comprobar(usuario: UsuarioToken = Depends(usuario_actual)) -> UsuarioToken:
        """Lanza 403 si el rol del usuario no está entre los permitidos."""
        if usuario.rol not in permitidos:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"El perfil «{usuario.rol}» no puede hacer esta operación")
        return usuario

    return comprobar


puede_registrar = con_rol("operador", "supervisor")
puede_resolver = con_rol("operador", "mantenimiento", "supervisor")


def supervisor_o_servicio(usuario: UsuarioToken = Depends(usuario_actual)) -> UsuarioToken:
    """Dependencia que solo deja pasar a un supervisor o a otro servicio."""
    if usuario.rol not in ("supervisor", "servicio"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo un supervisor u otro servicio puede hacer esta operación")
    return usuario
