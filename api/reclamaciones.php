<?php
/**
 * Reclamaciones de objetos encontrados.
 *   GET            usuario: las suyas; admin: todas
 *   GET ?id        igual, una sola (404 si no es visible)
 *   POST           usuario reclama {id_aviso, id_encontrado}; queda 'pendiente'
 *   PUT ?id        admin resuelve {estado: 'validada' | 'rechazada'}
 * Los triggers de sql/objetos_perdidos.sql cambian el estado del objeto y del aviso;
 * aquí solo se inserta la reclamación o se actualiza su estado. Si un trigger rechaza
 * la operación (SQLSTATE 45000) se responde 409 con su mensaje.
 */
declare(strict_types=1);

require __DIR__ . '/base.php';

header('Cache-Control: no-store');

const CAMPOS_RECLAMACION = 'id, id_aviso, id_encontrado, id_usuario, fecha, estado';

/** Reclamación visible para el usuario (admin: cualquiera), o null. */
function buscarReclamacion(int $id, array $usuario): ?array {
  $sql = 'SELECT ' . CAMPOS_RECLAMACION . ' FROM reclamaciones WHERE id = ?';
  $valores = [$id];
  if ($usuario['rol'] !== 'admin') {
    $sql .= ' AND id_usuario = ?';
    $valores[] = $usuario['id'];
  }
  $consulta = db()->prepare($sql);
  $consulta->execute($valores);
  return $consulta->fetch() ?: null;
}

/** Entero positivo de $datos[$campo], o fallar(). */
function idRequerido(array $datos, string $campo): int {
  $valor = $datos[$campo] ?? null;
  $id = is_int($valor) || is_string($valor)
    ? filter_var($valor, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]])
    : false;
  if ($id === false) fallar('Selecciona un aviso y un objeto válidos.', 422);
  return $id;
}

$usuario = requerirSesion();
$id = idParam();

switch (metodo()) {
  case 'GET':
    if ($id !== null) responder(buscarReclamacion($id, $usuario) ?? fallar('Reclamación no encontrada.', 404));
    $sql = 'SELECT ' . CAMPOS_RECLAMACION . ' FROM reclamaciones';
    $valores = [];
    if ($usuario['rol'] !== 'admin') {
      $sql .= ' WHERE id_usuario = ?';
      $valores[] = $usuario['id'];
    }
    $consulta = db()->prepare($sql . ' ORDER BY id');
    $consulta->execute($valores);
    responder($consulta->fetchAll());

  case 'POST':
    // id_usuario, fecha y estado no se leen del cuerpo: salen de la sesión, del servidor y del trigger.
    $datos = leerJson();
    $idAviso = idRequerido($datos, 'id_aviso');
    $idEncontrado = idRequerido($datos, 'id_encontrado');
    $pdo = db();
    try {
      $pdo->beginTransaction();
      // Bloquea el objeto: dos reclamos simultáneos no pueden pasar ambos el trigger.
      $pdo->prepare('SELECT id FROM objetos_encontrados WHERE id = ? FOR UPDATE')->execute([$idEncontrado]);
      $pdo->prepare('INSERT INTO reclamaciones (id_aviso, id_encontrado, id_usuario, fecha)
        VALUES (?, ?, ?, CURDATE())')->execute([$idAviso, $idEncontrado, $usuario['id']]);
      $creada = (int) $pdo->lastInsertId();
      $pdo->commit();
    } catch (PDOException $e) {
      if ($pdo->inTransaction()) $pdo->rollBack();
      fallarSiReglaSql($e);
    }
    responder(buscarReclamacion($creada, $usuario), 201);

  case 'PUT':
    requerirRol('admin');
    if ($id === null) fallar('Selecciona una reclamación válida.', 400);
    $estado = leerJson()['estado'] ?? null;
    if (!in_array($estado, ['validada', 'rechazada'], true)) {
      fallar('La reclamación solo puede validarse o rechazarse.', 422);
    }
    $actual = buscarReclamacion($id, $usuario) ?? fallar('Reclamación no encontrada.', 404);
    // El trigger solo actúa si el estado cambia; repetir 'validada' sobre 'validada' también es conflicto.
    if ($actual['estado'] !== 'pendiente') fallar('La reclamación ya fue resuelta.', 409);
    try {
      db()->prepare('UPDATE reclamaciones SET estado = ? WHERE id = ?')->execute([$estado, $id]);
    } catch (PDOException $e) {
      fallarSiReglaSql($e);
    }
    responder(buscarReclamacion($id, $usuario));

  default:
    header('Allow: GET, POST, PUT');
    fallar('Método no permitido.', 405);
}
