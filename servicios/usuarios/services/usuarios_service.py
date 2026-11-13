import os
from typing import Dict, List, Optional

from usuarios.models.usuario import Operador, Supervisor, Usuario

EQUIPO = (
    ("adrian", "Adrián", "mañana"),
)


class UsuariosService:

    def __init__(self, con_datos_demo: bool = False) -> None:
        self.usuarios: Dict[str, Usuario] = {}
        if con_datos_demo:
            self._cargar_demo()

    def _cargar_demo(self) -> None:
        clave_supervisor = os.getenv("DEMO_PASSWORD_SUPERVISOR", "supervisor123")
        clave_operador = os.getenv("DEMO_PASSWORD_OPERADOR", "operador123")
        self.registrar("supervisor", "Lucía Supervisora", "supervisor@trenops.es", clave_supervisor)
        self.registrar("operador", "Marcos Operador", "operador@trenops.es", clave_operador)
        for usuario, nombre, turno in EQUIPO:
            self.registrar("operador", f"{nombre} (operador)", f"{usuario}.operador@trenops.es", clave_operador, turno)
            self.registrar("supervisor", f"{nombre} (supervisor)", f"{usuario}.supervisor@trenops.es", clave_supervisor, turno)

    def registrar(self, tipo: str, nombre: str, email: str, password: str, turno: str = "mañana") -> Usuario:
        if self.buscar_por_email(email):
            raise ValueError(f"Ya existe un usuario con el email {email}")
        if tipo == "supervisor":
            usuario: Usuario = Supervisor(nombre, email, password, turno)
        elif tipo == "operador":
            usuario = Operador(nombre, email, password, turno)
        else:
            raise ValueError(f"Tipo de usuario desconocido: {tipo}")
        self.usuarios[usuario.id] = usuario
        return usuario

    def buscar_por_email(self, email: str) -> Optional[Usuario]:
        return next((u for u in self.usuarios.values() if u.email == email.lower()), None)

    def autenticar(self, email: str, password: str) -> Optional[Usuario]:
        usuario = self.buscar_por_email(email)
        if usuario is None or not usuario.activo or not usuario.comprobar_password(password):
            return None
        return usuario

    def obtener(self, usuario_id: str) -> Optional[Usuario]:
        return self.usuarios.get(usuario_id)

    def listar(self) -> List[Usuario]:
        return list(self.usuarios.values())

    def desactivar(self, usuario_id: str) -> Usuario:
        usuario = self.usuarios.get(usuario_id)
        if usuario is None:
            raise KeyError(usuario_id)
        usuario.activo = False
        return usuario
