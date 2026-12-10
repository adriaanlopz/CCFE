"""Lógica del servicio de usuarios: altas, autenticación y cuentas de demostración."""

import os
import secrets
from typing import Dict, List, Optional

from usuarios.models.usuario import Consulta, Mantenimiento, Operador, Supervisor, Usuario

EQUIPO = (
    ("adrian", "Adrián", "mañana"),
    ("carlos", "Carlos", "mañana"),
    ("jorge", "Jorge", "tarde"),
    ("david", "David", "tarde"),
    ("eduardo", "Eduardo", "noche"),
)
PERFILES = ("supervisor", "operador", "mantenimiento", "consulta")
DOMINIO = "ccfe.es"
EMAIL_INVITADO = f"invitado@{DOMINIO}"


class UsuariosService:
    """Da de alta los usuarios y comprueba sus credenciales."""

    def __init__(self, con_datos_demo: bool = False) -> None:
        """Crea el almacén en memoria y, si se pide, carga las cuentas de demostración."""
        self.usuarios: Dict[str, Usuario] = {}
        if con_datos_demo:
            self._cargar_demo()

    def _cargar_demo(self) -> None:
        """Crea las 20 cuentas del equipo (5 miembros por 4 perfiles) y la de invitado."""
        clave = os.getenv("DEMO_PASSWORD", "ccfe123")
        for usuario, nombre, turno in EQUIPO:
            for perfil in PERFILES:
                self.registrar(perfil, nombre, f"{usuario}.{perfil}@{DOMINIO}", clave, turno)
        # Cuenta de invitado: perfil de solo lectura y una contraseña aleatoria que
        # nadie conoce, así que solo se puede entrar con ella por /auth/invitado.
        self.registrar("consulta", "Invitado", EMAIL_INVITADO, secrets.token_urlsafe(32))

    def invitado(self) -> Optional[Usuario]:
        """Devuelve la cuenta de invitado si existe y no la ha desactivado un supervisor."""
        usuario = self.buscar_por_email(EMAIL_INVITADO)
        return usuario if usuario is not None and usuario.activo else None

    def registrar(self, tipo: str, nombre: str, email: str, password: str, turno: str = "mañana") -> Usuario:
        """Crea un usuario del perfil indicado; ValueError si el email ya existe o el perfil no existe."""
        if self.buscar_por_email(email):
            raise ValueError(f"Ya existe un usuario con el email {email}")
        if tipo == "supervisor":
            usuario: Usuario = Supervisor(nombre, email, password, turno)
        elif tipo == "operador":
            usuario = Operador(nombre, email, password, turno)
        elif tipo == "mantenimiento":
            usuario = Mantenimiento(nombre, email, password, turno)
        elif tipo == "consulta":
            usuario = Consulta(nombre, email, password, turno)
        else:
            raise ValueError(f"Tipo de usuario desconocido: {tipo}")
        self.usuarios[usuario.id] = usuario
        return usuario

    def buscar_por_email(self, email: str) -> Optional[Usuario]:
        """Busca un usuario por correo sin distinguir mayúsculas."""
        return next((u for u in self.usuarios.values() if u.email == email.lower()), None)

    def autenticar(self, email: str, password: str) -> Optional[Usuario]:
        """Devuelve el usuario si existe, está activo y la contraseña es correcta; si no, None."""
        usuario = self.buscar_por_email(email)
        if usuario is None or not usuario.activo or not usuario.comprobar_password(password):
            return None
        return usuario

    def obtener(self, usuario_id: str) -> Optional[Usuario]:
        """Devuelve un usuario por su id, o None."""
        return self.usuarios.get(usuario_id)

    def listar(self) -> List[Usuario]:
        """Devuelve todos los usuarios."""
        return list(self.usuarios.values())

    def desactivar(self, usuario_id: str) -> Usuario:
        """Marca un usuario como inactivo; KeyError si no existe."""
        usuario = self.usuarios.get(usuario_id)
        if usuario is None:
            raise KeyError(usuario_id)
        usuario.activo = False
        return usuario
