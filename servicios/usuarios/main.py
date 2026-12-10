"""API REST del servicio de usuarios: inicio de sesión, invitado y gestión de cuentas."""

import os

from fastapi import Depends, HTTPException

from comun.aplicacion import crear_aplicacion
from comun.seguridad import UsuarioToken, crear_token, solo_supervisor, usuario_actual
from usuarios.schemas.usuario import Credenciales, Token, UsuarioCreate, UsuarioRead
from usuarios.services.usuarios_service import UsuariosService

app = crear_aplicacion("Usuarios", "Alta de operadores y supervisores e inicio de sesión con JWT.")

servicio = UsuariosService(con_datos_demo=True)


def get_servicio() -> UsuariosService:
    """Devuelve la instancia única del servicio; se inyecta con Depends."""
    return servicio


@app.post("/auth/login", response_model=Token, tags=["auth"])
def login(credenciales: Credenciales, usuarios: UsuariosService = Depends(get_servicio)):
    """Comprueba email y contraseña y devuelve un token JWT."""
    usuario = usuarios.autenticar(credenciales.email, credenciales.password)
    if usuario is None:
        raise HTTPException(401, "Email o contraseña incorrectos")
    return Token(access_token=crear_token(usuario.id, usuario.nombre, usuario.rol), rol=usuario.rol, nombre=usuario.nombre)


@app.post("/auth/invitado", response_model=Token, tags=["auth"])
def login_invitado(usuarios: UsuariosService = Depends(get_servicio)):
    """Entra sin credenciales con el perfil de solo lectura «consulta»."""
    if os.getenv("INVITADO", "1") != "1":
        raise HTTPException(403, "El acceso como invitado está desactivado")
    usuario = usuarios.invitado()
    if usuario is None:
        raise HTTPException(403, "El acceso como invitado está desactivado")
    return Token(access_token=crear_token(usuario.id, usuario.nombre, usuario.rol), rol=usuario.rol, nombre=usuario.nombre)


@app.get("/usuarios/me", response_model=UsuarioRead, tags=["usuarios"])
def mi_perfil(actual: UsuarioToken = Depends(usuario_actual), usuarios: UsuariosService = Depends(get_servicio)):
    """Devuelve el perfil del usuario del token."""
    usuario = usuarios.obtener(actual.id)
    if usuario is None:
        raise HTTPException(404, "Usuario no encontrado")
    return usuario


@app.get("/usuarios", response_model=list[UsuarioRead], tags=["usuarios"])
def lista_usuarios(_: UsuarioToken = Depends(solo_supervisor), usuarios: UsuariosService = Depends(get_servicio)):
    """Lista todos los usuarios (solo supervisor)."""
    return usuarios.listar()


@app.post("/usuarios", response_model=UsuarioRead, status_code=201, tags=["usuarios"])
def alta_usuario(datos: UsuarioCreate, _: UsuarioToken = Depends(solo_supervisor), usuarios: UsuariosService = Depends(get_servicio)):
    """Da de alta un usuario (solo supervisor); 409 si el email ya existe."""
    try:
        return usuarios.registrar(datos.tipo, datos.nombre, datos.email, datos.password, datos.turno)
    except ValueError as error:
        raise HTTPException(409, str(error))


@app.delete("/usuarios/{usuario_id}", response_model=UsuarioRead, tags=["usuarios"])
def baja_usuario(usuario_id: str, _: UsuarioToken = Depends(solo_supervisor), usuarios: UsuariosService = Depends(get_servicio)):
    """Desactiva un usuario (solo supervisor)."""
    try:
        return usuarios.desactivar(usuario_id)
    except KeyError:
        raise HTTPException(404, "Usuario no encontrado")
