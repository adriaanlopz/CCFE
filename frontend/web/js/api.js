const BASE = "/api";
let token = leer("token");
let alCaducar = () => {};

function leer(clave) {
  try { return sessionStorage.getItem(clave); } catch (e) { return null; }
}

function guardar(clave, valor) {
  try {
    if (valor === null) sessionStorage.removeItem(clave);
    else sessionStorage.setItem(clave, valor);
  } catch (e) {}
}

export function sesion() {
  return token ? { token, nombre: leer("nombre"), rol: leer("rol") } : null;
}

export function onCaducada(funcion) {
  alCaducar = funcion;
}

export async function api(ruta, opciones = {}) {
  const respuesta = await fetch(BASE + ruta, {
    ...opciones,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: opciones.body && typeof opciones.body !== "string" ? JSON.stringify(opciones.body) : opciones.body,
  });
  if (respuesta.status === 401 && token) {
    cerrarSesion();
    alCaducar();
    throw new Error("La sesión ha caducado");
  }
  const datos = respuesta.status === 204 ? null : await respuesta.json().catch(() => null);
  if (!respuesta.ok) {
    const detalle = datos?.detail;
    const error = new Error(typeof detalle === "string" ? detalle : Array.isArray(detalle) ? detalle.map((d) => d.msg).join(", ") : detalle?.mensaje || `Error ${respuesta.status}`);
    error.estado = respuesta.status;
    error.datos = detalle;
    throw error;
  }
  return datos;
}

function abrirSesion(datos) {
  token = datos.access_token;
  guardar("token", token);
  guardar("nombre", datos.nombre);
  guardar("rol", datos.rol);
  return sesion();
}

export async function entrar(email, password) {
  return abrirSesion(await api("/usuarios/auth/login", { method: "POST", body: { email, password } }));
}

export async function entrarComoInvitado() {
  return abrirSesion(await api("/usuarios/auth/invitado", { method: "POST" }));
}

export function cerrarSesion() {
  token = null;
  ["token", "nombre", "rol"].forEach((c) => guardar(c, null));
}
