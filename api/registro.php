<?php
/**
 * POST api/registro.php {nombre, correo, password} -> 201 {id, nombre, correo, rol, csrf}
 * Siempre crea rol 'usuario' (los admin se crean en la base de datos) y deja la sesión iniciada.
 */
require __DIR__ . '/base.php';

if (metodo() !== 'POST') fallar('Método no permitido.', 405);

$datos = leerJson();
$nombre = textoRequerido($datos, 'nombre', 2, 80, 'El nombre');
$correo = strtolower(trim((string) ($datos['correo'] ?? '')));
$password = (string) ($datos['password'] ?? '');

if (!filter_var($correo, FILTER_VALIDATE_EMAIL) || mb_strlen($correo) > 120) {
  fallar('Escribe un correo válido.', 422);
}
if (mb_strlen($password) < 8 || mb_strlen($password) > 72) {
  fallar('La contraseña debe tener entre 8 y 72 caracteres.', 422);
}

try {
  db()->prepare('INSERT INTO usuarios (nombre, correo, password_hash, rol) VALUES (?, ?, ?, ?)')
    ->execute([$nombre, $correo, password_hash($password, PASSWORD_DEFAULT), 'usuario']);
} catch (PDOException $e) {
  if (esDuplicado($e)) fallar('Ya existe una cuenta con ese correo.', 409);
  throw $e;
}

$usuario = ['id' => db()->lastInsertId(), 'nombre' => $nombre, 'correo' => $correo, 'rol' => 'usuario'];
responder(abrirSesion($usuario), 201);
