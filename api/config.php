<?php
/**
 * Credenciales de MySQL. Valores por defecto para XAMPP/Homebrew (root sin contraseña).
 * MAMP: usuario 'root', contraseña 'root', puerto 8889.
 * Se pueden sobrescribir con variables de entorno DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASS.
 */
return [
  'host' => getenv('DB_HOST') ?: '127.0.0.1',
  'port' => getenv('DB_PORT') ?: '3306',
  'nombre' => getenv('DB_NAME') ?: 'objetos_perdidos',
  'usuario' => getenv('DB_USER') ?: 'root',
  'password' => getenv('DB_PASS') ?: '',
];
