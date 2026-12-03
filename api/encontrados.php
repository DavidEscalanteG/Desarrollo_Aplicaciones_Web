<?php
declare(strict_types=1);

require __DIR__ . '/base.php';
require __DIR__ . '/fotos.php';

const ESTADOS_OBJETO = ['disponible', 'reclamado', 'entregado'];
const CAMPOS_OBJETO = "id, nombre, id_categoria, id_ubicacion, fecha_hallazgo, color, descripcion,
  COALESCE(foto, '') AS foto, estado";

function buscarObjeto(int $id): ?array {
  $consulta = db()->prepare('SELECT ' . CAMPOS_OBJETO . ' FROM objetos_encontrados WHERE id = ?');
  $consulta->execute([$id]);
  return $consulta->fetch() ?: null;
}

function tienePendiente(int $id): bool {
  $consulta = db()->prepare(
    "SELECT 1 FROM reclamaciones WHERE id_encontrado = ? AND estado = 'pendiente'"
  );
  $consulta->execute([$id]);
  return (bool) $consulta->fetchColumn();
}

function leerObjeto(array $datos): array {
  $nombre = textoRequerido($datos, 'nombre', 3, 100, 'El nombre');
  $opciones = ['options' => ['min_range' => 1]];
  $idCategoria = filter_var($datos['id_categoria'] ?? null, FILTER_VALIDATE_INT, $opciones);
  $idUbicacion = filter_var($datos['id_ubicacion'] ?? null, FILTER_VALIDATE_INT, $opciones);
  if ($idCategoria === false || $idUbicacion === false) {
    fallar('Elige una categoría y una ubicación de la lista.', 422);
  }
  $fecha = (string) ($datos['fecha_hallazgo'] ?? '');
  $dia = DateTime::createFromFormat('!Y-m-d', $fecha);
  if (!$dia || $dia->format('Y-m-d') !== $fecha || $fecha > date('Y-m-d')) {
    fallar('Indica una fecha de hallazgo válida que no sea futura.', 422);
  }
  $estado = $datos['estado'] ?? 'disponible';
  if (!in_array($estado, ESTADOS_OBJETO, true)) fallar('Estado inválido.', 422);

  return [
    'nombre' => $nombre,
    'id_categoria' => $idCategoria,
    'id_ubicacion' => $idUbicacion,
    'fecha_hallazgo' => $fecha,
    'color' => textoRequerido($datos, 'color', 2, 40, 'El color'),
    'descripcion' => textoRequerido($datos, 'descripcion', 10, 1000, 'La descripción'),
    'estado' => $estado,
  ];
}

function revisarEstado(string $estado, ?array $anterior): void {
  $pendiente = $anterior !== null && tienePendiente((int) $anterior['id']);
  if ($pendiente && $estado !== 'reclamado') {
    fallar('Este objeto tiene una reclamación pendiente. Resuélvela con Entregar.', 409);
  }
  if (!$pendiente && $estado === 'reclamado' && ($anterior['estado'] ?? null) !== 'reclamado') {
    fallar('Un objeto solo queda reclamado cuando alguien lo reclama desde sus resultados.', 422);
  }
}

$id = idParam();

switch (metodo()) {
  case 'GET':
    if ($id === null) {
      responder(db()->query('SELECT ' . CAMPOS_OBJETO . ' FROM objetos_encontrados ORDER BY id')->fetchAll());
    }
    responder(buscarObjeto($id) ?? fallar('Objeto no encontrado.', 404));

  case 'POST':
    requerirRol('admin');
    $datos = leerJson();
    $objeto = leerObjeto($datos);
    revisarEstado($objeto['estado'], null);
    $foto = guardarFoto($datos['foto'] ?? '');
    try {
      db()->prepare(
        'INSERT INTO objetos_encontrados
          (nombre, id_categoria, id_ubicacion, fecha_hallazgo, color, descripcion, foto, estado)
        VALUES
          (:nombre, :id_categoria, :id_ubicacion, :fecha_hallazgo, :color, :descripcion, :foto, :estado)'
      )->execute($objeto + ['foto' => $foto]);
    } catch (PDOException $e) {
      borrarFoto($foto);
      if (esDuplicado($e)) fallar('Elige una categoría y una ubicación de la lista.', 422);
      throw $e;
    }
    responder(buscarObjeto((int) db()->lastInsertId()), 201);

  case 'PUT':
    requerirRol('admin');
    $anterior = $id === null ? null : buscarObjeto($id);
    if (!$anterior) fallar('Objeto no encontrado.', 404);
    $datos = leerJson();
    $objeto = leerObjeto(array_merge($anterior, $datos));
    revisarEstado($objeto['estado'], $anterior);
    $fotoAnterior = $anterior['foto'] ?: null;
    $foto = array_key_exists('foto', $datos) ? guardarFoto($datos['foto'], $fotoAnterior) : $fotoAnterior;
    try {
      db()->prepare(
        'UPDATE objetos_encontrados SET
          nombre = :nombre, id_categoria = :id_categoria, id_ubicacion = :id_ubicacion,
          fecha_hallazgo = :fecha_hallazgo, color = :color, descripcion = :descripcion,
          foto = :foto, estado = :estado
        WHERE id = :id'
      )->execute($objeto + ['foto' => $foto, 'id' => $id]);
    } catch (PDOException $e) {
      if ($foto !== $fotoAnterior) borrarFoto($foto);
      if (esDuplicado($e)) fallar('Elige una categoría y una ubicación de la lista.', 422);
      throw $e;
    }
    if ($foto !== $fotoAnterior) borrarFoto($fotoAnterior);
    responder(buscarObjeto($id));

  case 'DELETE':
    requerirRol('admin');
    $anterior = $id === null ? null : buscarObjeto($id);
    if (!$anterior) fallar('Objeto no encontrado.', 404);
    if (tienePendiente($id)) {
      fallar("No se puede eliminar «{$anterior['nombre']}» porque tiene una reclamación pendiente.", 409);
    }
    try {
      db()->prepare('DELETE FROM objetos_encontrados WHERE id = ?')->execute([$id]);
    } catch (PDOException $e) {
      if (esDuplicado($e)) {
        fallar("No se puede eliminar «{$anterior['nombre']}» porque tiene reclamaciones registradas.", 409);
      }
      throw $e;
    }
    borrarFoto($anterior['foto'] ?: null);
    sinContenido();

  default:
    fallar('Método no permitido.', 405);
}
