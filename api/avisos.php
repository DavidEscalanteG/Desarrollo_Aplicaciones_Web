<?php
/** CRUD privado de avisos; el administrador puede leerlos todos para validar entregas. */
declare(strict_types=1);

require __DIR__ . '/base.php';
require __DIR__ . '/fotos.php';

header('Cache-Control: no-store');

const CAMPOS_AVISO = "id, id_usuario, titulo, id_categoria, id_ubicacion, fecha_perdida,
  color, descripcion, caracteristica_oculta, COALESCE(foto, '') AS foto, estado";

/** El filtro se aplica en SQL: nunca se descargan avisos ajenos para filtrarlos en JavaScript. */
function buscarAviso(int $id, array $usuario, bool $editar = false): ?array {
  $sql = 'SELECT ' . CAMPOS_AVISO . ' FROM avisos_busqueda WHERE id = ?';
  $valores = [$id];
  if ($editar || $usuario['rol'] !== 'admin') {
    $sql .= ' AND id_usuario = ?';
    $valores[] = $usuario['id'];
  }
  if ($editar) $sql .= ' FOR UPDATE';
  $consulta = db()->prepare($sql);
  $consulta->execute($valores);
  return $consulta->fetch() ?: null;
}

function avisoTieneReclamacion(int $id): bool {
  $consulta = db()->prepare("SELECT 1 FROM reclamaciones WHERE id_aviso = ? AND estado = 'pendiente'");
  $consulta->execute([$id]);
  return (bool) $consulta->fetchColumn();
}

/** Validación del servidor para altas y cambios parciales. */
function leerAviso(array $datos, ?array $anterior = null): array {
  $datos = array_merge($anterior ?? [], $datos);
  foreach (['titulo', 'color', 'descripcion', 'caracteristica_oculta', 'fecha_perdida', 'estado'] as $campo) {
    if (array_key_exists($campo, $datos) && !is_string($datos[$campo])) {
      fallar("El campo $campo debe ser texto.", 422);
    }
  }
  if (array_key_exists('foto', $datos) && $datos['foto'] !== null && !is_string($datos['foto'])) {
    fallar('La foto debe ser una imagen válida.', 422);
  }
  $opciones = ['options' => ['min_range' => 1]];
  foreach (['id_categoria', 'id_ubicacion'] as $campo) {
    if (!isset($datos[$campo]) || (!is_int($datos[$campo]) && !is_string($datos[$campo]))) {
      fallar('Elige una categoría y una ubicación de la lista.', 422);
    }
  }
  $categoria = filter_var($datos['id_categoria'] ?? null, FILTER_VALIDATE_INT, $opciones);
  $ubicacion = filter_var($datos['id_ubicacion'] ?? null, FILTER_VALIDATE_INT, $opciones);
  if ($categoria === false || $ubicacion === false) {
    fallar('Elige una categoría y una ubicación de la lista.', 422);
  }
  $fecha = $datos['fecha_perdida'] ?? '';
  $dia = preg_match('/^\d{4}-\d{2}-\d{2}$/D', $fecha) ? DateTime::createFromFormat('!Y-m-d', $fecha) : false;
  if (!$dia || $dia->format('Y-m-d') !== $fecha || $fecha > date('Y-m-d')) {
    fallar('Indica una fecha de pérdida válida que no sea futura.', 422);
  }
  $estado = $datos['estado'] ?? 'activo';
  if (!in_array($estado, ['activo', 'coincidencia', 'cerrado'], true)) {
    fallar('Estado de aviso inválido.', 422);
  }
  if (($anterior === null && $estado !== 'activo') ||
      ($estado === 'coincidencia' && ($anterior['estado'] ?? null) !== 'coincidencia')) {
    fallar('La coincidencia se establece al crear una reclamación, no al editar el aviso.', 422);
  }
  return [
    'titulo' => textoRequerido($datos, 'titulo', 3, 100, 'El título'),
    'id_categoria' => $categoria,
    'id_ubicacion' => $ubicacion,
    'fecha_perdida' => $fecha,
    'color' => textoRequerido($datos, 'color', 2, 40, 'El color'),
    'descripcion' => textoRequerido($datos, 'descripcion', 10, 1000, 'La descripción'),
    'caracteristica_oculta' => textoRequerido($datos, 'caracteristica_oculta', 5, 300, 'La característica oculta'),
    'estado' => $estado,
  ];
}

function revisarCatalogosAviso(array $aviso): void {
  foreach (['categorias' => $aviso['id_categoria'], 'ubicaciones' => $aviso['id_ubicacion']] as $tabla => $id) {
    $consulta = db()->prepare("SELECT 1 FROM $tabla WHERE id = ?");
    $consulta->execute([$id]);
    if (!$consulta->fetchColumn()) fallar('Elige una categoría y una ubicación de la lista.', 422);
  }
}

/** El cuerpo no puede cambiar la identidad ni la propiedad del registro. */
function revisarIdentidadAviso(array $datos, array $usuario, ?int $id = null): void {
  if (array_key_exists('id_usuario', $datos) &&
      ((!is_int($datos['id_usuario']) && !is_string($datos['id_usuario'])) ||
        (string) $datos['id_usuario'] !== (string) $usuario['id'])) {
    fallar('No puedes asignar el aviso a otra cuenta.', 403);
  }
  if (array_key_exists('id', $datos) &&
      ($id === null || (!is_int($datos['id']) && !is_string($datos['id'])) || (string) $datos['id'] !== (string) $id)) {
    fallar('No se puede cambiar el identificador del aviso.', 422);
  }
}

function errorAviso(Throwable $error): never {
  if ($error instanceof PDOException) {
    if ($error->getCode() === '45000') {
      fallar($error->errorInfo[2] ?? 'El aviso tiene un conflicto de estado.', 409);
    }
    if (esDuplicado($error)) fallar('Elige una categoría y una ubicación de la lista.', 422);
  }
  throw $error;
}

$usuario = requerirSesion();
$id = idParam();

switch (metodo()) {
  case 'GET':
    if ($id !== null) responder(buscarAviso($id, $usuario) ?? fallar('Aviso no encontrado.', 404));
    $sql = 'SELECT ' . CAMPOS_AVISO . ' FROM avisos_busqueda';
    $valores = [];
    if ($usuario['rol'] !== 'admin') {
      $sql .= ' WHERE id_usuario = ?';
      $valores[] = $usuario['id'];
    }
    $consulta = db()->prepare($sql . ' ORDER BY id');
    $consulta->execute($valores);
    responder($consulta->fetchAll());

  case 'POST':
    $datos = leerJson();
    revisarIdentidadAviso($datos, $usuario);
    $aviso = leerAviso($datos);
    revisarCatalogosAviso($aviso);
    $foto = guardarFoto($datos['foto'] ?? '');
    try {
      db()->prepare('INSERT INTO avisos_busqueda
        (id_usuario, titulo, id_categoria, id_ubicacion, fecha_perdida, color, descripcion,
          caracteristica_oculta, foto, estado)
        VALUES (:id_usuario, :titulo, :id_categoria, :id_ubicacion, :fecha_perdida, :color,
          :descripcion, :caracteristica_oculta, :foto, :estado)')
        ->execute($aviso + ['id_usuario' => $usuario['id'], 'foto' => $foto]);
      $creado = (int) db()->lastInsertId();
    } catch (Throwable $error) {
      borrarFoto($foto);
      errorAviso($error);
    }
    responder(buscarAviso($creado, $usuario), 201);

  case 'PUT':
  case 'DELETE':
    if ($id === null) fallar('Selecciona un aviso válido.', 400);
    $pdo = db();
    $foto = null;
    $fotoAnterior = null;
    try {
      $pdo->beginTransaction();
      $anterior = buscarAviso($id, $usuario, true);
      if (!$anterior) {
        $pdo->rollBack();
        fallar('Aviso no encontrado.', 404);
      }
      if (avisoTieneReclamacion($id)) {
        $pdo->rollBack();
        fallar('El aviso tiene una reclamación pendiente. Debe resolverse antes de modificarlo o eliminarlo.', 409);
      }
      $fotoAnterior = $anterior['foto'] ?: null;
      $foto = $fotoAnterior;
      if (metodo() === 'DELETE') {
        $pdo->prepare('DELETE FROM avisos_busqueda WHERE id = ? AND id_usuario = ?')->execute([$id, $usuario['id']]);
      } else {
        $datos = leerJson();
        revisarIdentidadAviso($datos, $usuario, $id);
        $aviso = leerAviso($datos, $anterior);
        revisarCatalogosAviso($aviso);
        if (array_key_exists('foto', $datos)) $foto = guardarFoto($datos['foto'], $fotoAnterior);
        $pdo->prepare('UPDATE avisos_busqueda SET titulo = :titulo, id_categoria = :id_categoria,
          id_ubicacion = :id_ubicacion, fecha_perdida = :fecha_perdida, color = :color,
          descripcion = :descripcion, caracteristica_oculta = :caracteristica_oculta,
          foto = :foto, estado = :estado WHERE id = :id AND id_usuario = :id_usuario')
          ->execute($aviso + ['foto' => $foto, 'id' => $id, 'id_usuario' => $usuario['id']]);
      }
      $pdo->commit();
    } catch (Throwable $error) {
      if ($pdo->inTransaction()) $pdo->rollBack();
      if ($foto !== $fotoAnterior) borrarFoto($foto);
      errorAviso($error);
    }
    if (metodo() === 'DELETE') {
      borrarFoto($fotoAnterior);
      sinContenido();
    }
    if ($foto !== $fotoAnterior) borrarFoto($fotoAnterior);
    responder(buscarAviso($id, $usuario));

  default:
    header('Allow: GET, POST, PUT, DELETE');
    fallar('Método no permitido.', 405);
}
