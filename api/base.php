<?php
/**
 * Base de todos los endpoints: conexión PDO, sesión PHP, CSRF y respuestas JSON.
 *
 * Uso en un endpoint:
 *   require __DIR__ . '/base.php';
 *   switch (metodo()) { case 'GET': responder(...); ... }
 *
 * Al incluir este archivo:
 *   - Se inicia la sesión PHP (cookie HttpOnly, SameSite=Lax).
 *   - Toda petición que no sea GET exige el header X-CSRF-Token igual a $_SESSION['csrf'].
 *   - Cualquier excepción no atrapada responde 500 sin exponer detalles.
 */
declare(strict_types=1);

const ROLES = ['usuario', 'admin'];

ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

set_exception_handler(function (Throwable $e): void {
  error_log((string) $e);
  responder(['error' => 'Error interno del servidor.'], 500);
});

ini_set('session.use_strict_mode', '1');
session_set_cookie_params([
  'lifetime' => 0,
  'path' => '/',
  'httponly' => true,
  'samesite' => 'Lax',
  'secure' => !empty($_SERVER['HTTPS']),
]);
session_start();
if (empty($_SESSION['csrf'])) {
  $_SESSION['csrf'] = bin2hex(random_bytes(32));
}

// ---- Respuestas ----

/** Envía $datos como JSON y termina. */
function responder(mixed $datos, int $status = 200): never {
  http_response_code($status);
  echo json_encode($datos, JSON_UNESCAPED_UNICODE);
  exit;
}

/** Responde {error: $mensaje} y termina. */
function fallar(string $mensaje, int $status = 400): never {
  responder(['error' => $mensaje], $status);
}

/** Responde 204 sin cuerpo y termina. */
function sinContenido(): never {
  http_response_code(204);
  exit;
}

// ---- Petición ----

function metodo(): string {
  return $_SERVER['REQUEST_METHOD'];
}

/** Cuerpo JSON como arreglo asociativo. */
function leerJson(): array {
  $datos = json_decode(file_get_contents('php://input') ?: '{}', true);
  if (!is_array($datos)) fallar('El cuerpo de la petición no es JSON válido.');
  return $datos;
}

/** ?id= como entero positivo, o null si no viene. */
function idParam(): ?int {
  if (!isset($_GET['id'])) return null;
  $id = filter_var($_GET['id'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
  if ($id === false) fallar('Identificador inválido.');
  return $id;
}

/** Texto recortado de $datos[$campo] con longitud entre $min y $max, o fallar(). */
function textoRequerido(array $datos, string $campo, int $min, int $max, string $etiqueta): string {
  $valor = trim((string) ($datos[$campo] ?? ''));
  $largo = mb_strlen($valor);
  if ($largo < $min || $largo > $max) {
    fallar("$etiqueta debe tener entre $min y $max caracteres.", 422);
  }
  return $valor;
}

// ---- Sesión y permisos ----

/** @return array{id:int,nombre:string,correo:string,rol:string}|null */
function usuarioActual(): ?array {
  return $_SESSION['usuario'] ?? null;
}

function requerirSesion(): array {
  return usuarioActual() ?? fallar('Inicia sesión para continuar.', 401);
}

function requerirRol(string $rol): array {
  $usuario = requerirSesion();
  if ($usuario['rol'] !== $rol) fallar('No tienes permiso para esta acción.', 403);
  return $usuario;
}

/** Guarda al usuario en la sesión con nuevo id de sesión y nuevo token CSRF. */
function abrirSesion(array $usuario): array {
  session_regenerate_id(true);
  $_SESSION['usuario'] = [
    'id' => (int) $usuario['id'],
    'nombre' => $usuario['nombre'],
    'correo' => $usuario['correo'],
    'rol' => $usuario['rol'],
  ];
  $_SESSION['csrf'] = bin2hex(random_bytes(32));
  return $_SESSION['usuario'] + ['csrf' => $_SESSION['csrf']];
}

// ---- Base de datos ----

function db(): PDO {
  static $pdo = null;
  if ($pdo === null) {
    $c = require __DIR__ . '/config.php';
    $pdo = new PDO(
      "mysql:host={$c['host']};port={$c['port']};dbname={$c['nombre']};charset=utf8mb4",
      $c['usuario'],
      $c['password'],
      [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
      ]
    );
  }
  return $pdo;
}

/** true si la excepción es una violación de UNIQUE / llave foránea. */
function esDuplicado(PDOException $e): bool {
  return ($e->errorInfo[0] ?? '') === '23000';
}

/**
 * Si un trigger rechazó la operación (SIGNAL SQLSTATE '45000'), responde 409 con su mensaje.
 * Si no, relanza la excepción (termina en 500 genérico).
 *   try { ... } catch (PDOException $e) { fallarSiReglaSql($e); }
 */
function fallarSiReglaSql(PDOException $e): never {
  if (($e->errorInfo[0] ?? '') === '45000') fallar($e->errorInfo[2] ?? 'Operación no permitida.', 409);
  throw $e;
}

// ---- CSRF: obligatorio en todo lo que no sea lectura ----

if (!in_array(metodo(), ['GET', 'HEAD'], true)) {
  $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
  if (!is_string($token) || !hash_equals($_SESSION['csrf'], $token)) {
    fallar('El formulario caducó. Recarga la página.', 403);
  }
}
