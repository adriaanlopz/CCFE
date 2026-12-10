/* Cliente de la API de CCFE: guarda la sesión, añade el token JWT y gestiona su caducidad. */

const BASE = "/api";
let token = leer("token");
let alCaducar = () => {};

/** Lee un valor de la sesión del navegador, o null si no se puede. */
function leer(clave) {
  try { return sessionStorage.getItem(clave); } catch (e) { return null; }
}

/** Guarda un valor en la sesión del navegador; con null lo borra. */
function guardar(clave, valor) {
  try {
    if (valor === null) sessionStorage.removeItem(clave);
    else sessionStorage.setItem(clave, valor);
  } catch (e) {}
}

/** Devuelve la sesión actual (token, nombre y rol), o null si no hay. */
export function sesion() {
  return token ? { token, nombre: leer("nombre"), rol: leer("rol") } : null;
}

/** Registra la función que se llama cuando el token caduca. */
export function onCaducada(funcion) {
  alCaducar = funcion;
}

/** Llama a la API con el token y devuelve el JSON; si responde 401 cierra la sesión. */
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

/** Guarda el token y los datos del usuario tras entrar. */
function abrirSesion(datos) {
  token = datos.access_token;
  guardar("token", token);
  guardar("nombre", datos.nombre);
  guardar("rol", datos.rol);
  return sesion();
}

/** Inicia sesión con correo y contraseña. */
export async function entrar(email, password) {
  return abrirSesion(await api("/usuarios/auth/login", { method: "POST", body: { email, password } }));
}

/** Inicia sesión como invitado con el perfil de consulta. */
export async function entrarComoInvitado() {
  return abrirSesion(await api("/usuarios/auth/invitado", { method: "POST" }));
}

/** Borra el token y los datos de la sesión. */
export function cerrarSesion() {
  token = null;
  ["token", "nombre", "rol"].forEach((c) => guardar(c, null));
}
