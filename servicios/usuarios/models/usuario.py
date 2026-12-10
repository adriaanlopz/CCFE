"""Modelo de usuarios: la clase abstracta Usuario y sus cuatro perfiles."""

import uuid
from abc import ABC, abstractmethod

from comun.seguridad import cifrar_password, comprobar_password


class Usuario(ABC):
    """Persona del centro de control con su perfil."""

    def __init__(self, nombre: str, email: str, password: str) -> None:
        """Crea el usuario con un id nuevo y la contraseña ya cifrada."""
        self.id: str = str(uuid.uuid4())
        self.nombre: str = nombre
        self.email: str = email.lower()
        self._password_hash: str = cifrar_password(password)
        self.activo: bool = True

    @property
    @abstractmethod
    def rol(self) -> str:
        """Nombre del perfil; lo define cada subclase."""
        ...

    @abstractmethod
    def puede_gestionar(self) -> bool:
        """Indica si el perfil puede gestionar usuarios."""
        ...

    def comprobar_password(self, password: str) -> bool:
        """Comprueba si la contraseña coincide con la guardada."""
        return comprobar_password(password, self._password_hash)

    def cambiar_password(self, nueva: str) -> None:
        """Sustituye la contraseña por una nueva, cifrada."""
        self._password_hash = cifrar_password(nueva)

    def __str__(self) -> str:
        """Texto legible con nombre, correo y perfil."""
        return f"{self.nombre} <{self.email}> ({self.rol})"


class Operador(Usuario):
    """Controla la circulación: registra incidencias y asigna vías."""

    def __init__(self, nombre: str, email: str, password: str, turno: str = "mañana") -> None:
        """Crea un operador con su turno."""
        super().__init__(nombre, email, password)
        self.turno: str = turno

    @property
    def rol(self) -> str:
        """Devuelve «operador»."""
        return "operador"

    def puede_gestionar(self) -> bool:
        """Un operador no gestiona usuarios."""
        return False


class Mantenimiento(Operador):
    """Equipo de vía y material: atiende y resuelve incidencias, pero no las registra ni toca vías de llegada."""

    def __init__(self, nombre: str, email: str, password: str, turno: str = "mañana", especialidad: str = "infraestructura") -> None:
        """Crea un usuario de mantenimiento con su turno y su especialidad."""
        super().__init__(nombre, email, password, turno)
        self.especialidad: str = especialidad

    @property
    def rol(self) -> str:
        """Devuelve «mantenimiento»."""
        return "mantenimiento"

    def puede_gestionar(self) -> bool:
        """Mantenimiento no gestiona usuarios."""
        return False


class Consulta(Operador):
    """Perfil de solo lectura: ve el mapa, los trenes y las incidencias, sin modificar nada."""

    @property
    def rol(self) -> str:
        """Devuelve «consulta»."""
        return "consulta"

    def puede_gestionar(self) -> bool:
        """El perfil de consulta no gestiona usuarios."""
        return False


class Supervisor(Operador):
    """Responsable del turno, con todos los permisos."""

    def __init__(self, nombre: str, email: str, password: str, turno: str = "mañana", area: str = "operaciones") -> None:
        """Crea un supervisor con su turno y su área."""
        super().__init__(nombre, email, password, turno)
        self.area: str = area

    @property
    def rol(self) -> str:
        """Devuelve «supervisor»."""
        return "supervisor"

    def puede_gestionar(self) -> bool:
        """El supervisor sí gestiona usuarios."""
        return True
