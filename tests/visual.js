import { MODO_MOCK, CLAVES } from '../js/config.js';
import { login, logout } from '../js/session.js';

const iframe = document.getElementById('pagina');
const estado = document.getElementById('estado');
const resultados = document.getElementById('resultados');
const ejecutar = document.getElementById('ejecutar');
const descargar = document.getElementById('descargar');
const usuario = { id: 2, nombre: 'Ana López', correo: 'ana@campus.mx', rol: 'usuario' };
const admin = { id: 1, nombre: 'Admin Campus', correo: 'admin@campus.mx', rol: 'admin' };
const pausado = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let informe;

// La sesión es una precondición del ensayo visual; aquí no se prueba autenticación.
const casos = [
  { pagina: 'index.html', rol: admin, listo: '#ultimos-objetos article' },
  { pagina: 'catalogo.html', listo: '#lista-objetos article' },
  { pagina: 'login.html', listo: '#form-login' },
  { pagina: 'registro.html', listo: '#form-registro' },
  { pagina: 'reportar.html', rol: usuario, listo: '#id_categoria option[value="1"]' },
  { pagina: 'resultados.html?aviso=1', rol: usuario, listo: '#lista-coincidencias article' },
  { pagina: 'mis-avisos.html', rol: usuario, listo: '#lista-avisos article' },
  { pagina: 'admin.html', rol: admin, listo: '#tabla-objetos tr' },
  { pagina: 'aviso-imprimible.html?id=1', rol: usuario, listo: '#cartel:not([hidden])' },
  { pagina: 'mis-avisos.html', variante: 'editor', rol: usuario, listo: '#lista-avisos article', abrir: '#nuevo-aviso', visible: '#editor-aviso' },
  { pagina: 'admin.html', variante: 'editor', rol: admin, listo: '#tabla-objetos tr', abrir: '#nuevo-objeto', visible: '#editor-objeto' },
  { pagina: 'admin.html', variante: 'diálogo', rol: admin, listo: '#tabla-objetos tr', abrir: '[data-accion="entregar"]', visible: '#confirmacion[open]' },
  { pagina: 'resultados.html?aviso=1', variante: 'diálogo', rol: usuario, listo: '#lista-coincidencias article', abrir: '#lista-coincidencias button', visible: '#confirmar-reclamo[open]' }
];

function texto(tag, contenido) {
  const el = document.createElement(tag);
  el.textContent = contenido;
  return el;
}

function guardarStorage(storage) {
  return Object.fromEntries(Object.keys(storage).map((clave) => [clave, storage.getItem(clave)]));
}

function restaurarStorage(storage, datos) {
  storage.clear();
  Object.entries(datos).forEach(([clave, valor]) => storage.setItem(clave, valor));
}

async function esperar(condicion, descripcion) {
  const inicio = performance.now();
  while (!condicion()) {
    if (performance.now() - inicio > 12000) throw new Error(`No quedó listo: ${descripcion}`);
    await pausado(60);
  }
}

async function cargar(caso, ancho, tema) {
  caso.rol ? login(caso.rol) : logout();
  localStorage.setItem(CLAVES.tema, tema);
  iframe.style.width = `${ancho}px`;
  const navegacion = new Promise((resolve, reject) => {
    const limite = setTimeout(() => reject(new Error(`Tiempo de carga agotado: ${caso.pagina}`)), 12000);
    iframe.addEventListener('load', () => { clearTimeout(limite); resolve(); }, { once: true });
  });
  iframe.src = new URL(`../${caso.pagina}`, location.href).href;
  await navegacion;
  await esperar(() => {
    try {
      return iframe.contentWindow.location.pathname.endsWith(caso.pagina.split('?')[0]) &&
        iframe.contentDocument.readyState === 'complete' && iframe.contentDocument.querySelector(caso.listo);
    } catch { return false; }
  }, caso.pagina);
  const doc = iframe.contentDocument;
  await doc.fonts.ready;
  await Promise.all([...doc.images].map((img) => {
    img.loading = 'eager';
    return img.decode().catch(() => {});
  }));
  if (caso.abrir) {
    const boton = doc.querySelector(caso.abrir);
    if (!boton || boton.disabled) throw new Error(`No disponible: ${caso.abrir}`);
    boton.click();
    await esperar(() => doc.querySelector(caso.visible)?.getClientRects().length, caso.visible);
  }
  await new Promise((resolve) => iframe.contentWindow.requestAnimationFrame(() => iframe.contentWindow.requestAnimationFrame(resolve)));
  return doc;
}

function medir(doc) {
  const win = doc.defaultView;
  const ancho = doc.documentElement.clientWidth;
  const scroll = doc.documentElement.scrollWidth;
  const problemas = [];
  if (scroll > ancho + 1) problemas.push(`Desbordamiento de página: ${scroll}px > ${ancho}px`);
  // La tabla administrativa puede desplazarse dentro de su propio contenedor.
  for (const el of doc.querySelectorAll('input:not([type="hidden"]),select,textarea,button,.boton,h1,h2,h3')) {
    if (!el.getClientRects().length || win.getComputedStyle(el).visibility === 'hidden') continue;
    if (el.closest('.tabla-contenedor')) continue;
    const caja = el.getBoundingClientRect();
    if (caja.left < -1 || caja.right > ancho + 1)
      problemas.push(`Fuera del ancho: ${el.id || el.className || el.tagName} (${Math.round(caja.left)}..${Math.round(caja.right)})`);
  }
  const errores = [...doc.querySelectorAll('.mensaje--error')]
    .filter((el) => el.getClientRects().length && el.textContent.trim()).map((el) => el.textContent.trim());
  problemas.push(...errores);
  const tabla = doc.querySelector('.tabla-contenedor');
  return {
    viewport: win.innerWidth, anchoDisponible: ancho, scroll,
    desplazamientoTabla: Boolean(tabla && tabla.scrollWidth > tabla.clientWidth),
    rejilla: doc.querySelector('.rejilla') ? win.getComputedStyle(doc.querySelector('.rejilla')).gridTemplateColumns : null,
    problemas: [...new Set(problemas)]
  };
}

function agregar(resultado) {
  informe.resultados.push(resultado);
  const fila = document.createElement('tr');
  if (!resultado.ok) fila.className = 'fallo';
  fila.append(...[resultado.pagina + (resultado.variante ? ` (${resultado.variante})` : ''), resultado.ancho,
    resultado.tema, resultado.ok ? 'PASA' : 'FALLA', resultado.problemas.join(' | ') ||
    (resultado.desplazamientoTabla ? 'Tabla con desplazamiento interno; página sin desbordamiento.' : 'Sin desbordamiento ni errores visibles.')]
    .map((valor) => texto('td', valor)));
  resultados.append(fila);
}

async function comprobarImpresion(tipo, tema) {
  const caso = tipo === 'cartel' ? casos[8] : casos[1];
  const doc = await cargar(caso, 688, tema); // Ancho A4 menos 14 mm de margen a cada lado.
  for (const hoja of doc.styleSheets) {
    for (const regla of hoja.cssRules) {
      if (regla.media?.mediaText === 'print') regla.media.mediaText = 'all';
    }
  }
  await pausado(80);
  const medido = medir(doc);
  const visibles = [...doc.querySelectorAll('.header,.footer,button,[data-no-print],.no-print')]
    .filter((el) => el.getClientRects().length).map((el) => el.id || el.className);
  if (visibles.length) medido.problemas.push(`Controles visibles al imprimir: ${visibles.join(', ')}`);
  if (tipo === 'cartel' && /parche de un planeta verde/.test(doc.body.textContent))
    medido.problemas.push('Se expone la característica oculta.');
  const contenido = doc.querySelector(tipo === 'cartel' ? '#cartel' : '#lista-objetos');
  return { tipo, tema, ...medido, altoContenido: Math.ceil(contenido.getBoundingClientRect().height), ok: !medido.problemas.length };
}

ejecutar.addEventListener('click', async () => {
  if (!MODO_MOCK) { estado.textContent = 'Estas pruebas sólo se ejecutan con MODO_MOCK=true.'; return; }
  ejecutar.disabled = true;
  for (const control of document.querySelectorAll('#revision button,#revision select')) control.disabled = true;
  document.getElementById('abrir-impresion').disabled = true;
  descargar.disabled = true;
  resultados.replaceChildren();
  const sesionAntes = guardarStorage(sessionStorage);
  const localAntes = guardarStorage(localStorage);
  const temaCookie = document.cookie.split('; ').find((c) => c.startsWith('tema='));
  informe = { fecha: new Date().toISOString(), navegador: navigator.userAgent, modo: 'mock',
    alcance: 'Páginas reales en iframes del mismo origen. Geometría, contenido cargado y errores visibles. No valida autenticación, consola completa ni paginación física.',
    resultados: [], impresionCss: [] };
  try {
    sessionStorage.clear();
    localStorage.removeItem(CLAVES.borradorAviso);
    for (const ancho of [375, 768, 1440]) {
      for (const tema of ['claro', 'oscuro']) {
        for (const caso of casos) {
          estado.textContent = `Probando ${caso.pagina} ${caso.variante || ''}, ${ancho}px, ${tema}.`;
          try {
            const doc = await cargar(caso, ancho, tema);
            const medido = medir(doc);
            agregar({ pagina: caso.pagina, variante: caso.variante || '', ancho, tema, ...medido, ok: !medido.problemas.length });
          } catch (error) {
            agregar({ pagina: caso.pagina, variante: caso.variante || '', ancho, tema, ok: false, problemas: [error.message] });
          }
        }
      }
    }
    for (const tema of ['claro', 'oscuro']) {
      for (const tipo of ['cartel', 'catalogo']) {
        try { informe.impresionCss.push(await comprobarImpresion(tipo, tema)); }
        catch (error) { informe.impresionCss.push({ tipo, tema, ok: false, problemas: [error.message] }); }
      }
    }
  } finally {
    iframe.src = 'about:blank';
    await pausado(80);
    restaurarStorage(sessionStorage, sesionAntes);
    restaurarStorage(localStorage, localAntes);
    document.cookie = `${temaCookie || 'tema='}; path=/; SameSite=Lax${temaCookie ? '' : '; max-age=0'}`;
    ejecutar.disabled = false;
    for (const control of document.querySelectorAll('#revision button,#revision select')) control.disabled = false;
    document.getElementById('abrir-impresion').disabled = false;
    descargar.disabled = false;
  }
  const fallos = informe.resultados.filter((r) => !r.ok);
  const resumen = {
    navegador: informe.navegador,
    total: informe.resultados.length,
    correctas: informe.resultados.length - fallos.length,
    fallos: fallos.map(({ pagina, variante, ancho, tema, problemas }) => ({ pagina, variante, ancho, tema, problemas })),
    impresionCss: informe.impresionCss
  };
  document.getElementById('resumen').textContent = JSON.stringify(resumen, null, 2);
  estado.textContent = `Terminadas: ${resumen.correctas}/${resumen.total} pruebas de pantalla correctas. ` +
    'Falta revisar visualmente y abrir las dos vistas previas de impresión.';
});

descargar.addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(informe, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `qa-${/Firefox/.test(navigator.userAgent) ? 'firefox' : 'chrome'}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

document.getElementById('abrir-impresion').addEventListener('click', async () => {
  if (!MODO_MOCK) return;
  // Sólo este botón deja una sesión demo para abrir las páginas con Ctrl+P.
  login(usuario);
  const tipo = document.getElementById('impresion').value;
  const anterior = sessionStorage.getItem('mock_avisos');
  if (tipo === 'cartel-largo') {
    const base = await (await fetch('../data/avisos.json')).json();
    const aviso = base.find((a) => a.id === 1);
    aviso.titulo = 'Mochila de prueba para verificar la impresión con título extenso y fotografía en una hoja tamaño A4';
    aviso.descripcion = ('Descripción pública de prueba para revisar los saltos de página y la lectura del cartel. ').repeat(12).slice(0, 1000);
    const canvas = document.createElement('canvas');
    canvas.width = 640; canvas.height = 480;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#174ba1'; ctx.fillRect(0, 0, 640, 480);
    ctx.fillStyle = 'white'; ctx.font = '48px sans-serif'; ctx.fillText('Foto de prueba', 140, 250);
    aviso.foto = canvas.toDataURL('image/png');
    sessionStorage.setItem('mock_avisos', JSON.stringify(base));
  }
  const pestaña = window.open(new URL(tipo === 'catalogo' ? '../catalogo.html' : '../aviso-imprimible.html?id=1', location.href), '_blank');
  // La pestaña nueva recibe una copia independiente de sessionStorage.
  if (anterior === null) sessionStorage.removeItem('mock_avisos');
  else sessionStorage.setItem('mock_avisos', anterior);
  estado.textContent = pestaña ? 'Página abierta para revisar Ctrl+P.' : 'Chrome bloqueó la ventana emergente; permite ventanas sólo para este servidor local.';
});

// Revisión visual: carga la misma página real, sin simular las media queries.
const paginaRevision = document.getElementById('revision-pagina');
casos.forEach((caso, i) => {
  const opcion = texto('option', `${caso.pagina}${caso.variante ? ` (${caso.variante})` : ''}`);
  opcion.value = i;
  paginaRevision.append(opcion);
});

async function revisar() {
  if (!MODO_MOCK || ejecutar.disabled) return;
  const caso = casos[Number(paginaRevision.value)];
  const ancho = Number(document.getElementById('revision-ancho').value);
  const tema = document.getElementById('revision-tema').value;
  try {
    const doc = await cargar(caso, ancho, tema);
    const medido = medir(doc);
    estado.textContent = `Vista: ${caso.pagina} ${caso.variante || ''} / ${ancho}px / ${tema}. ` +
      (medido.problemas.join(' | ') || 'Sin desbordamiento de página.');
    iframe.scrollIntoView({ block: 'start' });
  } catch (error) { estado.textContent = error.message; }
}
document.getElementById('revisar').addEventListener('click', revisar);
document.getElementById('siguiente').addEventListener('click', () => {
  paginaRevision.value = (Number(paginaRevision.value) + 1) % casos.length;
  revisar();
});
