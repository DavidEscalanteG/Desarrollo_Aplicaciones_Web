/**
 * Sesión del usuario.
 * Forma: sessionStorage['sesion'] = {id, nombre, correo, rol}, rol: 'usuario' | 'admin'.
 *
 * Con servidor (MODO_MOCK = false) la sesión real vive en PHP ($_SESSION). Al importar este
 * módulo se consulta api/sesion.php y sessionStorage queda como copia de la sesión del servidor
 * y de su token CSRF; las páginas siguen usando las mismas funciones síncronas.
 * Con MODO_MOCK = true la sesión y el token se simulan en sessionStorage.
 */
import { MODO_MOCK, BASE_URL, EXTENSION, CLAVES } from './config.js';

const ROLES = ['usuario', 'admin'];
const URL_SESION = `${BASE_URL}sesion${EXTENSION}`;

/** Copia en sessionStorage la sesión y el token CSRF del servidor. */
async function sincronizarConServidor() {
  try {
    const resp = await fetch(URL_SESION, { cache: 'no-store' });
    if (!resp.ok) return;
    const { usuario, csrf } = await resp.json();
    if (usuario && ROLES.includes(usuario.rol)) {
      sessionStorage.setItem(CLAVES.sesion, JSON.stringify(usuario));
    } else {
      sessionStorage.removeItem(CLAVES.sesion);
    }
    sessionStorage.setItem(CLAVES.csrf, csrf);
  } catch {
    // Sin servidor: las páginas mostrarán el error al llamar a api.js.
  }
}

if (!MODO_MOCK) await sincronizarConServidor();

/**
 * Devuelve la sesión actual.
 * @returns {{id: number, nombre: string, correo: string, rol: string}|null}
 */
export function getSession() {
  try {
    const sesion = JSON.parse(sessionStorage.getItem(CLAVES.sesion));
    return sesion && ROLES.includes(sesion.rol) ? sesion : null;
  } catch {
    return null;
  }
}

/**
 * Guarda la sesión de un usuario ya autenticado.
 * Con servidor, api/login.php y api/registro.php devuelven también el nuevo token `csrf`.
 * @param {{id: number, nombre: string, correo: string, rol: string, csrf?: string}} usuario
 */
export function login({ id, nombre, correo, rol, csrf }) {
  if (!ROLES.includes(rol)) throw new Error(`Rol inválido: ${rol}`);
  sessionStorage.setItem(CLAVES.sesion, JSON.stringify({ id, nombre, correo, rol }));
  sessionStorage.removeItem(CLAVES.csrf);
  if (csrf) sessionStorage.setItem(CLAVES.csrf, csrf);
  else getCsrfToken();
}

/**
 * Cierra la sesión (también en el servidor) y descarta el token CSRF.
 * @returns {Promise<void>}
 */
export async function logout() {
  if (!MODO_MOCK) {
    try {
      await fetch(URL_SESION, { method: 'DELETE', headers: { 'X-CSRF-Token': getCsrfToken() } });
    } catch {
      // Aunque falle la red, se limpia la copia local.
    }
  }
  sessionStorage.removeItem(CLAVES.sesion);
  sessionStorage.removeItem(CLAVES.csrf);
}

/**
 * Exige sesión; si no hay, redirige a login.html?volver=<página actual>.
 * auth.js debe aceptar `volver` solo si es una página local (sin "//" ni ":").
 * @returns {object|null} La sesión, o null si se redirigió.
 */
export function requireLogin() {
  const sesion = getSession();
  if (!sesion) {
    const actual = location.pathname.split('/').pop() + location.search;
    location.replace(`login.html?volver=${encodeURIComponent(actual)}`);
    return null;
  }
  return sesion;
}

/**
 * Exige sesión con un rol; si el rol no coincide, redirige a index.html.
 * @param {'usuario'|'admin'} rol
 * @returns {object|null} La sesión, o null si se redirigió.
 */
export function requireRole(rol) {
  const sesion = requireLogin();
  if (sesion && sesion.rol !== rol) {
    location.replace('index.html');
    return null;
  }
  return sesion;
}

/**
 * Token CSRF de la sesión. Con servidor es el que emitió PHP; en modo mock se crea si no existe.
 * Los formularios lo incluyen en un input oculto `csrf_token` y api.js en el header X-CSRF-Token.
 * @returns {string}
 */
export function getCsrfToken() {
  let token = sessionStorage.getItem(CLAVES.csrf);
  if (!token && !MODO_MOCK) return '';
  if (!token) {
    token = crypto.randomUUID();
    sessionStorage.setItem(CLAVES.csrf, token);
  }
  return token;
}

/**
 * Ajusta el header según la sesión. Marcado esperado en cada página:
 *   [data-sesion="invitado"]  visible solo sin sesión (Entrar, Registrarse)
 *   [data-sesion="activa"]    visible con cualquier sesión
 *   [data-rol="admin"]        visible solo para ese rol
 *   [data-nombre-usuario]     recibe el nombre (textContent)
 *   [data-logout]             botón que cierra sesión
 * @param {ParentNode} [raiz=document]
 */
export function renderHeader(raiz = document) {
  const sesion = getSession();
  raiz.querySelectorAll('[data-sesion="invitado"]').forEach((el) => {
    el.hidden = Boolean(sesion);
  });
  raiz.querySelectorAll('[data-sesion="activa"]').forEach((el) => {
    el.hidden = !sesion;
  });
  raiz.querySelectorAll('[data-rol]').forEach((el) => {
    el.hidden = !sesion || sesion.rol !== el.dataset.rol;
  });
  raiz.querySelectorAll('[data-nombre-usuario]').forEach((el) => {
    el.textContent = sesion ? sesion.nombre : '';
  });
  raiz.querySelectorAll('[data-logout]').forEach((el) => {
    el.addEventListener('click', async () => {
      el.disabled = true;
      await logout();
      location.href = 'index.html';
    });
  });
}

const PAGINAS = new Set([
  'index.html',
  'catalogo.html',
  'reportar.html',
  'resultados.html',
  'mis-avisos.html',
  'admin.html',
  'aviso-imprimible.html'
]);

/**
 * Acepta exclusivamente páginas conocidas del mismo directorio y origen.
 * @param {string|null} valor Destino solicitado en el parámetro volver.
 * @param {string} [base] URL actual usada para resolver el destino.
 * @returns {string} Página local segura o index.html.
 */
export function destinoLocal(valor, base = location.href) {
  if (typeof valor !== 'string' || /[\s\\:\x00-\x1f\x7f]/.test(valor) || valor.includes('//'))
    return 'index.html';
  const ruta = valor.split(/[?#]/, 1)[0];
  if (!PAGINAS.has(ruta)) return 'index.html';
  try {
    const origen = new URL(base);
    const destino = new URL(valor, origen);
    if (destino.origin !== origen.origin || destino.pathname !== new URL(ruta, origen).pathname)
      return 'index.html';
    return `${ruta}${destino.search}${destino.hash}`;
  } catch {
    return 'index.html';
  }
}
