<?php
declare(strict_types=1);

if (get_included_files()[0] === __FILE__) {
  http_response_code(404);
  exit;
}

function atenderCatalogo(string $tabla, string $singular): never {
  if (!in_array($tabla, ['categorias', 'ubicaciones'], true)) {
    throw new InvalidArgumentException('Catálogo desconocido.');
  }
  $id = idParam();
  $noExiste = ucfirst($singular) . ' no encontrada.';

  switch (metodo()) {
    case 'GET':
      if ($id === null) {
        responder(db()->query("SELECT id, nombre FROM $tabla ORDER BY id")->fetchAll());
      }
      responder(buscarEnCatalogo($tabla, $id) ?? fallar($noExiste, 404));

    case 'POST':
      requerirRol('admin');
      $nombre = nombreCatalogo($singular);
      try {
        db()->prepare("INSERT INTO $tabla (nombre) VALUES (?)")->execute([$nombre]);
      } catch (PDOException $e) {
        if (esDuplicado($e)) fallar("Ya existe una $singular con ese nombre.", 409);
        throw $e;
      }
      responder(['id' => (int) db()->lastInsertId(), 'nombre' => $nombre], 201);

    case 'PUT':
      requerirRol('admin');
      if ($id === null || !buscarEnCatalogo($tabla, $id)) fallar($noExiste, 404);
      $nombre = nombreCatalogo($singular);
      try {
        db()->prepare("UPDATE $tabla SET nombre = ? WHERE id = ?")->execute([$nombre, $id]);
      } catch (PDOException $e) {
        if (esDuplicado($e)) fallar("Ya existe una $singular con ese nombre.", 409);
        throw $e;
      }
      responder(['id' => $id, 'nombre' => $nombre]);

    case 'DELETE':
      requerirRol('admin');
      $item = $id === null ? null : buscarEnCatalogo($tabla, $id);
      if (!$item) fallar($noExiste, 404);
      try {
        db()->prepare("DELETE FROM $tabla WHERE id = ?")->execute([$id]);
      } catch (PDOException $e) {
        if (esDuplicado($e)) {
          fallar("No se puede eliminar «{$item['nombre']}» porque la usan otros registros.", 409);
        }
        throw $e;
      }
      sinContenido();

    default:
      fallar('Método no permitido.', 405);
  }
}

function buscarEnCatalogo(string $tabla, int $id): ?array {
  $consulta = db()->prepare("SELECT id, nombre FROM $tabla WHERE id = ?");
  $consulta->execute([$id]);
  return $consulta->fetch() ?: null;
}

function nombreCatalogo(string $singular): string {
  $datos = leerJson();
  $datos['nombre'] = preg_replace('/\s+/u', ' ', (string) ($datos['nombre'] ?? ''));
  return textoRequerido($datos, 'nombre', 3, 60, "El nombre de la $singular");
}
