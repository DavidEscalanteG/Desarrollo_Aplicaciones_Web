<?php
declare(strict_types=1);

if (get_included_files()[0] === __FILE__) {
  http_response_code(404);
  exit;
}

const CARPETA_FOTOS = 'img/subidas/';
const FOTO_MAX_BYTES = 2 * 1024 * 1024;
const FOTO_EXTENSIONES = [IMAGETYPE_JPEG => 'jpg', IMAGETYPE_PNG => 'png', IMAGETYPE_WEBP => 'webp'];

function guardarFoto(mixed $valor, ?string $actual = null): ?string {
  $valor = is_string($valor) ? trim($valor) : '';
  if ($valor === '') return null;
  if ($actual !== null && $valor === $actual) return $actual;

  if (!preg_match('#^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/]+=*)$#', $valor, $partes)) {
    fallar('La foto debe ser JPG, PNG o WebP.', 422);
  }
  $bytes = base64_decode($partes[2], true);
  if ($bytes === false || $bytes === '' || strlen($bytes) > FOTO_MAX_BYTES) {
    fallar('La foto debe pesar hasta 2 MB.', 422);
  }
  $info = getimagesizefromstring($bytes);
  $extension = $info ? (FOTO_EXTENSIONES[$info[2]] ?? null) : null;
  if ($extension === null) fallar('El archivo no es una imagen válida.', 422);

  $carpeta = dirname(__DIR__) . '/' . CARPETA_FOTOS;
  if (!is_dir($carpeta) && !mkdir($carpeta, 0755, true) && !is_dir($carpeta)) {
    throw new RuntimeException('No se pudo crear la carpeta de fotos.');
  }
  $ruta = CARPETA_FOTOS . bin2hex(random_bytes(16)) . '.' . $extension;
  if (file_put_contents(dirname(__DIR__) . '/' . $ruta, $bytes) === false) {
    throw new RuntimeException('No se pudo guardar la foto.');
  }
  return $ruta;
}

function borrarFoto(?string $ruta): void {
  if ($ruta !== null && preg_match('#^img/subidas/[a-f0-9]{32}\.(jpg|png|webp)$#', $ruta)) {
    $archivo = dirname(__DIR__) . '/' . $ruta;
    if (is_file($archivo)) unlink($archivo);
  }
}
