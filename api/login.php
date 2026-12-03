<?php
/**
 * POST api/login.php {correo, password} -> {id, nombre, correo, rol, csrf}
 */
require __DIR__ . '/base.php';

if (metodo() !== 'POST') fallar('Método no permitido.', 405);

$datos = leerJson();
$correo = strtolower(trim((string) ($datos['correo'] ?? '')));
$password = (string) ($datos['password'] ?? '');
if (!filter_var($correo, FILTER_VALIDATE_EMAIL) || $password === '') {
  fallar('Escribe tu correo y contraseña.', 422);
}

$consulta = db()->prepare('SELECT id, nombre, correo, rol, password_hash FROM usuarios WHERE correo = ?');
$consulta->execute([$correo]);
$usuario = $consulta->fetch();

// ponytail: sin límite de intentos; agregar contador por correo/IP si se expone fuera del campus.
if (!$usuario || !password_verify($password, $usuario['password_hash'])) {
  fallar('El correo o la contraseña no son correctos.', 401);
}

responder(abrirSesion($usuario));
