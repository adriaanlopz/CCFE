import uuid
from abc import ABC, abstractmethod

from comun.seguridad import cifrar_password, comprobar_password


class Usuario(ABC):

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

    def __init__(self, nombre: str, email: str, password: str, turno: str = "mañana") -> None:
        super().__init__(nombre, email, password)
        self.turno: str = turno

    @property
    def rol(self) -> str:
        return "operador"

    def puede_gestionar(self) -> bool:
        return False


class Supervisor(Operador):

    def __init__(self, nombre: str, email: str, password: str, turno: str = "mañana", area: str = "operaciones") -> None:
        super().__init__(nombre, email, password, turno)
        self.area: str = area

    @property
    def rol(self) -> str:
        return "supervisor"

    def puede_gestionar(self) -> bool:
        return True
