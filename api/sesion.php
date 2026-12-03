<?php
/**
 * GET    api/sesion.php  -> {usuario: {...}|null, csrf}  (session.js lo consulta al cargar cada página)
 * DELETE api/sesion.php  -> 204, cierra la sesión
 */
require __DIR__ . '/base.php';

switch (metodo()) {
  case 'GET':
    responder(['usuario' => usuarioActual(), 'csrf' => $_SESSION['csrf']]);
  case 'DELETE':
    $_SESSION = [];
    session_destroy();
    sinContenido();
  default:
    fallar('Método no permitido.', 405);
}
