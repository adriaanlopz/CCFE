import uuid
from abc import ABC, abstractmethod

from comun.seguridad import cifrar_password, comprobar_password


class Usuario(ABC):
    """Persona del centro de control con su perfil."""

    def __init__(self, nombre: str, email: str, password: str) -> None:
        self.id: str = str(uuid.uuid4())
        self.nombre: str = nombre
        self.email: str = email.lower()
        self._password_hash: str = cifrar_password(password)
        self.activo: bool = True

    @property
    @abstractmethod
    def rol(self) -> str:
        ...

    @abstractmethod
    def puede_gestionar(self) -> bool:
        ...

    def comprobar_password(self, password: str) -> bool:
        return comprobar_password(password, self._password_hash)

    def cambiar_password(self, nueva: str) -> None:
        self._password_hash = cifrar_password(nueva)

    def __str__(self) -> str:
        return f"{self.nombre} <{self.email}> ({self.rol})"


class Operador(Usuario):
    """Controla la circulación: registra incidencias y asigna vías."""

    def __init__(self, nombre: str, email: str, password: str, turno: str = "mañana") -> None:
        super().__init__(nombre, email, password)
        self.turno: str = turno

    @property
    def rol(self) -> str:
        return "operador"

    def puede_gestionar(self) -> bool:
        return False


class Mantenimiento(Operador):
    """Equipo de vía y material: atiende y resuelve incidencias, pero no las registra ni toca vías de llegada."""

    def __init__(self, nombre: str, email: str, password: str, turno: str = "mañana", especialidad: str = "infraestructura") -> None:
        super().__init__(nombre, email, password, turno)
        self.especialidad: str = especialidad

    @property
    def rol(self) -> str:
        return "mantenimiento"

    def puede_gestionar(self) -> bool:
        return False


class Consulta(Operador):
    """Perfil de solo lectura: ve el mapa, los trenes y las incidencias, sin modificar nada."""

    @property
    def rol(self) -> str:
        return "consulta"

    def puede_gestionar(self) -> bool:
        return False


class Supervisor(Operador):
    """Responsable del turno, con todos los permisos."""

    def __init__(self, nombre: str, email: str, password: str, turno: str = "mañana", area: str = "operaciones") -> None:
        super().__init__(nombre, email, password, turno)
        self.area: str = area

    @property
    def rol(self) -> str:
        return "supervisor"

    def puede_gestionar(self) -> bool:
        return True
