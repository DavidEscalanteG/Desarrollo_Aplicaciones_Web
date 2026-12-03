/** Ensayo HTTP con PHP y MariaDB reales, en una base y procesos temporales aislados. */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const php = process.env.PHP_BIN || 'C:/xampp/php/php.exe';
const mysqlDir = process.env.MYSQL_BIN || 'C:/xampp/mysql/bin';
const runtime = fs.mkdtempSync(path.join(process.env.QA_TMPDIR || os.tmpdir(), 'avisos-http-'));
const dataDir = path.join(runtime, 'mysql');
const password = 'AvisosQaSoloLocal2026'; // Base efímera de pruebas, nunca la BD del usuario.
const dbName = 'objetos_perdidos_qa_avisos';
const casos = [];
let servidor, motor;
let phpLog = '', mysqlLog = '';
const demora = (ms) => new Promise(r => setTimeout(r, ms));

async function puertoLibre() {
  const s = net.createServer();
  await new Promise((resolve, reject) => { s.once('error', reject); s.listen(0, '127.0.0.1', resolve); });
  const port = s.address().port;
  await new Promise(resolve => s.close(resolve));
  return port;
}

async function esperar(fn, label, child) {
  const hasta = Date.now() + 25000;
  while (Date.now() < hasta) {
    if (child?.exitCode !== null && child?.exitCode !== undefined) throw new Error(`${label} terminó: ${mysqlLog || phpLog}`);
    try { if (await fn()) return; } catch { /* El proceso todavía está arrancando. */ }
    await demora(150);
  }
  throw new Error(`Tiempo de espera: ${label}. ${mysqlLog || phpLog}`);
}

async function detener(child) {
  if (!child || child.exitCode !== null) return;
  const fin = new Promise(resolve => child.once('exit', resolve));
  child.kill();
  await Promise.race([fin, demora(4000)]);
}

async function main() {
  const dbPort = await puertoLibre();
  const webPort = await puertoLibre();
  execFileSync(path.join(mysqlDir, 'mysql_install_db.exe'), [
    `--datadir=${dataDir}`, `--port=${dbPort}`, `--password=${password}`, '--silent'
  ], { windowsHide: true, timeout: 45000, stdio: 'pipe' });
  motor = spawn(path.join(mysqlDir, 'mysqld.exe'), [
    `--defaults-file=${path.join(dataDir, 'my.ini')}`, `--datadir=${dataDir}`,
    `--tmpdir=${runtime}`, `--port=${dbPort}`, '--bind-address=127.0.0.1', '--console'
  ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  motor.stdout.on('data', b => mysqlLog += b);
  motor.stderr.on('data', b => mysqlLog += b);
  motor.on('error', e => mysqlLog += e.message);
  const sql = (query, input) => execFileSync(path.join(mysqlDir, 'mysql.exe'), [
    '--host=127.0.0.1', `--port=${dbPort}`, '--user=root', `--password=${password}`,
    '--connect-timeout=2', '--default-character-set=utf8mb4', '--batch', '--skip-column-names',
    ...(query ? ['--execute', query] : [])
  ], { windowsHide: true, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  await esperar(() => sql('SELECT 1') === '1', 'MariaDB', motor);
  // Antes de importar el DROP DATABASE del esquema, verificar el datadir aislado.
  const realDir = sql('SELECT @@datadir').replaceAll('\\', '/').replace(/\/+/g, '/').replace(/\/$/, '').toLowerCase();
  assert.equal(realDir, dataDir.replaceAll('\\', '/').toLowerCase());
  const schema = fs.readFileSync(path.join(root, 'sql/objetos_perdidos.sql'), 'utf8')
    .replaceAll('objetos_perdidos', dbName);
  sql(null, schema);
  servidor = spawn(php, ['-d', `session.save_path="${runtime.replaceAll('\\', '/')}"`, '-S', `127.0.0.1:${webPort}`, '-t', root], {
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, DB_HOST: '127.0.0.1', DB_PORT: String(dbPort), DB_NAME: dbName, DB_USER: 'root', DB_PASS: password }
  });
  servidor.stdout.on('data', b => phpLog += b);
  servidor.stderr.on('data', b => phpLog += b);
  servidor.on('error', e => phpLog += e.message);
  const base = `http://127.0.0.1:${webPort}`;
  await esperar(async () => (await fetch(`${base}/api/sesion.php`)).ok, 'PHP', servidor);

  function cliente() {
    const jar = {};
    return { csrf: '', async pedir(method, recurso, datos, token = this.csrf) {
      const resp = await fetch(`${base}/api/${recurso}`, {
        method,
        headers: { Cookie: Object.entries(jar).map(([k,v]) => `${k}=${v}`).join('; '),
          ...(method !== 'GET' ? { 'Content-Type': 'application/json', 'X-CSRF-Token': token } : {}) },
        ...(datos === undefined ? {} : { body: JSON.stringify(datos) })
      });
      const cookies = resp.headers.getSetCookie ? resp.headers.getSetCookie() : [resp.headers.get('set-cookie') || ''];
      for (const cookie of cookies) { const par = cookie.split(';')[0]; const i = par.indexOf('='); if (i > 0) jar[par.slice(0,i)] = par.slice(i+1); }
      const raw = await resp.text();
      assert(!/PHP (Warning|Fatal)|<br\s*\/>|<b>Warning/.test(raw), raw);
      const body = raw ? JSON.parse(raw) : null;
      return { status: resp.status, body, headers: resp.headers };
    }};
  }
  const invitado = cliente(), ana = cliente(), luis = cliente(), admin = cliente();
  async function entrar(c, correo) {
    const sesion = await c.pedir('GET', 'sesion.php');
    c.csrf = sesion.body.csrf;
    const old = c.csrf;
    const login = await c.pedir('POST', 'login.php', { correo, password: 'Campus123!' });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    c.csrf = login.body.csrf;
    return old;
  }
  const stale = await entrar(ana, 'ana@campus.mx');
  await entrar(luis, 'luis@campus.mx');
  await entrar(admin, 'admin@campus.mx');
  const dato = { titulo: 'Mochila de ensayo', id_categoria: 1, id_ubicacion: 1,
    fecha_perdida: '2026-11-10', color: 'Azul', descripcion: 'Mochila de prueba con dos bolsillos.',
    caracteristica_oculta: 'Un parche secreto en el interior.', foto: '', estado: 'activo' };
  const foto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQWQAAAAASUVORK5CYII=';
  const probar = async (nombre, fn) => { await fn(); casos.push({ nombre, ok: true }); };
  const status = async (c, method, url, body, expected, token) => {
    const r = await c.pedir(method, url, body, token);
    assert.equal(r.status, expected, `${method} ${url}: ${JSON.stringify(r.body)}`);
    return r;
  };
  await probar('SQL real: vista y procedimiento calculan coincidencias de la mochila', async () => {
    const salida = sql(`CALL ${dbName}.sp_buscar_coincidencias(1)`);
    assert.match(salida, /Mochila azul marino/);
    assert(Number(sql(`SELECT COUNT(*) FROM ${dbName}.v_coincidencias WHERE id_aviso=1`)) > 0);
  });
  await probar('GET anónimo exige sesión', () => status(invitado, 'GET', 'avisos.php', undefined, 401));
  await probar('GET individual anónimo exige sesión', () => status(invitado, 'GET', 'avisos.php?id=1', undefined, 401));
  await probar('CSRF ausente, incorrecto y anterior al login rechazados', async () => {
    for (const token of ['', 'incorrecto', stale]) await status(ana, 'POST', 'avisos.php', dato, 403, token);
  });
  await probar('Ana y Luis sólo reciben sus avisos y sus características ocultas', async () => {
    for (const [c, id] of [[ana,2],[luis,3]]) {
      const r = await status(c, 'GET', 'avisos.php', undefined, 200);
      assert(r.body.length > 0 && r.body.every(a => a.id_usuario === id && a.caracteristica_oculta));
    }
  });
  await probar('Administrador lee todos y la característica oculta por id', async () => {
    const r = await status(admin, 'GET', 'avisos.php', undefined, 200);
    assert.equal(r.body.length, 6);
    const uno = await status(admin, 'GET', 'avisos.php?id=2', undefined, 200);
    assert.match(uno.body.caracteristica_oculta, /tres puntos azules/);
    assert.equal(uno.headers.get('cache-control'), 'no-store');
  });
  await probar('GET, PUT y DELETE ajenos no exponen ni cambian el registro', async () => {
    await status(ana, 'GET', 'avisos.php?id=4', undefined, 404);
    await status(ana, 'PUT', 'avisos.php?id=4', { titulo: 'Intento ajeno' }, 404);
    await status(ana, 'DELETE', 'avisos.php?id=4', undefined, 404);
    assert.equal((await status(luis, 'GET', 'avisos.php?id=4', undefined, 200)).body.id_usuario, 3);
  });
  await probar('Admin consulta avisos ajenos sin permiso para editarlos o borrarlos', async () => {
    await status(admin, 'PUT', 'avisos.php?id=1', { titulo: 'Intento admin' }, 404);
    await status(admin, 'DELETE', 'avisos.php?id=1', undefined, 404);
  });
  await probar('Identificadores inexistentes y no numéricos', async () => {
    await status(ana, 'GET', 'avisos.php?id=999999', undefined, 404);
    for (const id of ['0','-1','1 OR 1=1','1.5','%5B%5D']) await status(ana, 'GET', `avisos.php?id=${encodeURIComponent(id)}`, undefined, 400);
  });
  await probar('Propietario e id del cuerpo no se pueden falsificar', async () => {
    await status(ana, 'POST', 'avisos.php', { ...dato, id_usuario: 3 }, 403);
    await status(ana, 'POST', 'avisos.php', { ...dato, id_usuario: [] }, 403);
    await status(ana, 'POST', 'avisos.php', { ...dato, id: 99 }, 422);
  });
  await probar('Servidor rechaza tipos, longitudes, fechas y catálogos inválidos', async () => {
    for (const cambio of [{ titulo: [] }, { titulo: 'ab' }, { color: 'x' }, { descripcion: '' },
      { caracteristica_oculta: 'a' }, { fecha_perdida: '2026-02-30' }, { fecha_perdida: '2999-01-01' },
      { fecha_perdida: [] }, { id_categoria: 999999 }, { id_ubicacion: 0 }, { id_categoria: true }, { foto: {} }])
      await status(ana, 'POST', 'avisos.php', { ...dato, ...cambio }, 422);
  });
  await probar('No permite crear coincidencias o avisos cerrados manualmente', async () => {
    for (const estado of ['coincidencia','cerrado','otro']) await status(ana, 'POST', 'avisos.php', { ...dato, estado }, 422);
  });
  let creado;
  await probar('POST persiste aviso y foto raster con propietario de la sesión', async () => {
    creado = (await status(ana, 'POST', 'avisos.php', { ...dato, foto, id_usuario: 2 }, 201)).body;
    assert.equal(creado.id_usuario, 2);
    assert.match(creado.foto, /^img\/subidas\/[a-f0-9]{32}\.png$/);
    assert(fs.existsSync(path.join(root, creado.foto)));
    assert.equal((await fetch(`${base}/${creado.foto}`)).status, 200);
  });
  await probar('PUT parcial conserva campos y acepta texto SQL como dato', async () => {
    const titulo = "Cuaderno'); DROP TABLE usuarios; --";
    const r = await status(ana, 'PUT', `avisos.php?id=${creado.id}`, { titulo }, 200);
    assert.equal(r.body.titulo, titulo); assert.equal(r.body.descripcion, dato.descripcion);
    assert.equal(sql(`SELECT COUNT(*) FROM ${dbName}.usuarios`), '3');
  });
  await probar('PUT rechaza cambiar propietario o id', async () => {
    await status(ana, 'PUT', `avisos.php?id=${creado.id}`, { id_usuario: 3 }, 403);
    await status(ana, 'PUT', `avisos.php?id=${creado.id}`, { id: [] }, 422);
  });
  await probar('Foto sin cambios se conserva; reemplazo borra sólo la anterior', async () => {
    const anterior = creado.foto;
    let r = await status(ana, 'PUT', `avisos.php?id=${creado.id}`, { foto: anterior }, 200);
    assert.equal(r.body.foto, anterior);
    r = await status(ana, 'PUT', `avisos.php?id=${creado.id}`, { foto }, 200);
    assert.notEqual(r.body.foto, anterior); assert(!fs.existsSync(path.join(root, anterior)));
    creado = r.body;
  });
  await probar('Fotos inválidas, rutas arbitrarias y SVG son rechazados sin borrar la válida', async () => {
    for (const invalida of ['img/subidas/otro.png','../../secret.png','data:image/svg+xml;base64,PHN2Zy8+', 'data:image/png;base64,YWJj'])
      await status(ana, 'PUT', `avisos.php?id=${creado.id}`, { foto: invalida }, 422);
    assert(fs.existsSync(path.join(root, creado.foto)));
  });
  await probar('Foto mayor de 2 MB es rechazada', () => status(ana, 'PUT', `avisos.php?id=${creado.id}`,
    { foto: 'data:image/png;base64,' + Buffer.alloc(2*1024*1024+1, 1).toString('base64') }, 422));
  await probar('Quitar foto elimina su archivo después de guardar', async () => {
    const anterior = creado.foto;
    const r = await status(ana, 'PUT', `avisos.php?id=${creado.id}`, { foto: null }, 200);
    assert.equal(r.body.foto, ''); assert(!fs.existsSync(path.join(root, anterior)));
  });
  await probar('Cerrar y reabrir funcionan como cambios parciales', async () => {
    for (const estado of ['cerrado','activo']) assert.equal((await status(ana, 'PUT', `avisos.php?id=${creado.id}`, { estado }, 200)).body.estado, estado);
    await status(ana, 'PUT', `avisos.php?id=${creado.id}`, { estado: 'coincidencia' }, 422);
  });
  await probar('Reclamación pendiente impide editar, cerrar y eliminar', async () => {
    await status(ana, 'PUT', 'avisos.php?id=2', { titulo: 'Cambio durante validación' }, 409);
    await status(ana, 'PUT', 'avisos.php?id=2', { estado: 'activo' }, 409);
    await status(ana, 'DELETE', 'avisos.php?id=2', undefined, 409);
  });
  await probar('Triggers reales reclaman y rechazan; el endpoint respeta sus estados', async () => {
    sql(`INSERT INTO ${dbName}.reclamaciones (id_aviso,id_encontrado,id_usuario,fecha) VALUES (${creado.id},1,2,CURDATE())`);
    assert.equal((await status(ana, 'GET', `avisos.php?id=${creado.id}`, undefined, 200)).body.estado, 'coincidencia');
    await status(ana, 'DELETE', `avisos.php?id=${creado.id}`, undefined, 409);
    sql(`UPDATE ${dbName}.reclamaciones SET estado='rechazada' WHERE id_aviso=${creado.id}`);
    assert.equal((await status(ana, 'GET', `avisos.php?id=${creado.id}`, undefined, 200)).body.estado, 'activo');
  });
  await probar('DELETE devuelve 204, borra foto y conserva historial con id_aviso NULL', async () => {
    const r = await status(ana, 'PUT', `avisos.php?id=${creado.id}`, { foto }, 200);
    await status(ana, 'DELETE', `avisos.php?id=${creado.id}`, undefined, 204);
    assert(!fs.existsSync(path.join(root, r.body.foto)));
    await status(ana, 'GET', `avisos.php?id=${creado.id}`, undefined, 404);
    assert.equal(sql(`SELECT COUNT(*) FROM ${dbName}.reclamaciones WHERE id_aviso IS NULL`), '1');
  });
  await probar('Admin puede crear y eliminar avisos propios', async () => {
    const r = await status(admin, 'POST', 'avisos.php', dato, 201);
    assert.equal(r.body.id_usuario, 1);
    await status(admin, 'DELETE', `avisos.php?id=${r.body.id}`, undefined, 204);
  });
  await probar('Métodos no admitidos devuelven 405 y Allow', async () => {
    const r = await status(ana, 'PATCH', 'avisos.php?id=1', {}, 405);
    assert.match(r.headers.get('allow'), /GET, POST, PUT, DELETE/);
  });
  await probar('Logout invalida el acceso privado', async () => {
    await status(ana, 'DELETE', 'sesion.php', undefined, 204);
    await status(ana, 'GET', 'avisos.php', undefined, 401);
  });
  await probar('PHP sin advertencias ni errores fatales en el ensayo', async () => assert(!/PHP (Warning|Fatal error|Parse error)/.test(phpLog), phpLog));
  const informe = { fecha: new Date().toISOString(), base: '3d1865b098405dd6b100a0af11679faaed67f6c4',
    php: execFileSync(php, ['-r', 'echo PHP_VERSION;'], { encoding: 'utf8', windowsHide: true }),
    mysql: sql('SELECT VERSION()'), tipo: 'HTTP con sesiones PHP, fotos y MariaDB aislada; sin navegador',
    total: casos.length, correctas: casos.length, casos };
  fs.writeFileSync(path.join(__dirname, 'avisos-http-resultados.json'), JSON.stringify(informe, null, 2) + '\n');
  console.log(JSON.stringify(informe, null, 2));
}

main().catch(error => { console.error(error.stack || error); console.error(JSON.stringify({ correctasAntesDelFallo: casos.length, ultimoCaso: casos.at(-1) })); process.exitCode = 1; })
  .finally(async () => { await detener(servidor); await detener(motor); });
