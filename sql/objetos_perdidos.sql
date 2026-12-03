SET NAMES utf8mb4;

DROP DATABASE IF EXISTS objetos_perdidos;
CREATE DATABASE objetos_perdidos CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE objetos_perdidos;

CREATE TABLE usuarios (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(80) NOT NULL,
  correo VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  rol ENUM('usuario', 'admin') NOT NULL DEFAULT 'usuario',
  fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_usuarios_correo UNIQUE (correo),
  CONSTRAINT chk_usuarios_nombre CHECK (CHAR_LENGTH(nombre) >= 2)
) ENGINE = InnoDB;

CREATE TABLE categorias (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(60) NOT NULL,
  CONSTRAINT uq_categorias_nombre UNIQUE (nombre),
  CONSTRAINT chk_categorias_nombre CHECK (CHAR_LENGTH(nombre) >= 3)
) ENGINE = InnoDB;

CREATE TABLE ubicaciones (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(60) NOT NULL,
  CONSTRAINT uq_ubicaciones_nombre UNIQUE (nombre),
  CONSTRAINT chk_ubicaciones_nombre CHECK (CHAR_LENGTH(nombre) >= 3)
) ENGINE = InnoDB;

CREATE TABLE objetos_encontrados (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  id_categoria INT UNSIGNED NOT NULL,
  id_ubicacion INT UNSIGNED NOT NULL,
  fecha_hallazgo DATE NOT NULL,
  color VARCHAR(40) NOT NULL,
  descripcion VARCHAR(1000) NOT NULL,
  foto VARCHAR(255) NULL,
  estado ENUM('disponible', 'reclamado', 'entregado') NOT NULL DEFAULT 'disponible',
  fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_objetos_categoria FOREIGN KEY (id_categoria) REFERENCES categorias (id),
  CONSTRAINT fk_objetos_ubicacion FOREIGN KEY (id_ubicacion) REFERENCES ubicaciones (id),
  CONSTRAINT chk_objetos_nombre CHECK (CHAR_LENGTH(nombre) >= 3),
  CONSTRAINT chk_objetos_color CHECK (CHAR_LENGTH(color) >= 2),
  CONSTRAINT chk_objetos_descripcion CHECK (CHAR_LENGTH(descripcion) >= 10),
  INDEX idx_objetos_estado_fecha (estado, fecha_hallazgo)
) ENGINE = InnoDB;

CREATE TABLE avisos_busqueda (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_usuario INT UNSIGNED NOT NULL,
  titulo VARCHAR(100) NOT NULL,
  id_categoria INT UNSIGNED NOT NULL,
  id_ubicacion INT UNSIGNED NOT NULL,
  fecha_perdida DATE NOT NULL,
  color VARCHAR(40) NOT NULL,
  descripcion VARCHAR(1000) NOT NULL,
  caracteristica_oculta VARCHAR(300) NOT NULL,
  foto VARCHAR(255) NULL,
  estado ENUM('activo', 'coincidencia', 'cerrado') NOT NULL DEFAULT 'activo',
  fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_avisos_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios (id),
  CONSTRAINT fk_avisos_categoria FOREIGN KEY (id_categoria) REFERENCES categorias (id),
  CONSTRAINT fk_avisos_ubicacion FOREIGN KEY (id_ubicacion) REFERENCES ubicaciones (id),
  CONSTRAINT chk_avisos_titulo CHECK (CHAR_LENGTH(titulo) >= 3),
  CONSTRAINT chk_avisos_color CHECK (CHAR_LENGTH(color) >= 2),
  CONSTRAINT chk_avisos_descripcion CHECK (CHAR_LENGTH(descripcion) >= 10),
  CONSTRAINT chk_avisos_oculta CHECK (CHAR_LENGTH(caracteristica_oculta) >= 5),
  INDEX idx_avisos_estado (estado)
) ENGINE = InnoDB;

CREATE TABLE coincidencias (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_aviso INT UNSIGNED NOT NULL,
  id_encontrado INT UNSIGNED NOT NULL,
  puntaje TINYINT UNSIGNED NOT NULL,
  fecha_calculo DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_coincidencias UNIQUE (id_aviso, id_encontrado),
  CONSTRAINT fk_coincidencias_aviso FOREIGN KEY (id_aviso)
    REFERENCES avisos_busqueda (id) ON DELETE CASCADE,
  CONSTRAINT fk_coincidencias_objeto FOREIGN KEY (id_encontrado)
    REFERENCES objetos_encontrados (id) ON DELETE CASCADE,
  CONSTRAINT chk_coincidencias_puntaje CHECK (puntaje <= 100)
) ENGINE = InnoDB;

CREATE TABLE reclamaciones (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_aviso INT UNSIGNED NULL,
  id_encontrado INT UNSIGNED NOT NULL,
  id_usuario INT UNSIGNED NOT NULL,
  fecha DATE NOT NULL,
  estado ENUM('pendiente', 'validada', 'rechazada') NOT NULL DEFAULT 'pendiente',
  CONSTRAINT fk_reclamaciones_aviso FOREIGN KEY (id_aviso)
    REFERENCES avisos_busqueda (id) ON DELETE SET NULL,
  CONSTRAINT fk_reclamaciones_objeto FOREIGN KEY (id_encontrado) REFERENCES objetos_encontrados (id),
  CONSTRAINT fk_reclamaciones_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios (id),
  INDEX idx_reclamaciones_objeto_estado (id_encontrado, estado)
) ENGINE = InnoDB;

CREATE VIEW v_coincidencias AS
SELECT
  c.id_aviso,
  a.titulo AS aviso,
  a.estado AS estado_aviso,
  c.id_encontrado,
  o.nombre AS objeto,
  cat.nombre AS categoria,
  ub.nombre AS ubicacion,
  o.fecha_hallazgo,
  o.color,
  o.estado AS estado_objeto,
  c.puntaje,
  c.fecha_calculo
FROM coincidencias c
JOIN avisos_busqueda a ON a.id = c.id_aviso
JOIN objetos_encontrados o ON o.id = c.id_encontrado
JOIN categorias cat ON cat.id = o.id_categoria
JOIN ubicaciones ub ON ub.id = o.id_ubicacion;

DELIMITER //

CREATE FUNCTION fn_puntaje_coincidencia(p_id_aviso INT UNSIGNED, p_id_encontrado INT UNSIGNED)
RETURNS TINYINT UNSIGNED
READS SQL DATA
BEGIN
  DECLARE v_puntaje INT DEFAULT 0;
  DECLARE v_dias INT DEFAULT NULL;
  DECLARE v_color_aviso VARCHAR(40);
  DECLARE v_color_objeto VARCHAR(40);
  DECLARE v_primer_color VARCHAR(40);
  DECLARE v_texto_aviso VARCHAR(1200);
  DECLARE v_texto_objeto VARCHAR(1200);
  DECLARE v_palabra VARCHAR(1200);
  DECLARE v_vistas VARCHAR(1200) DEFAULT '';
  DECLARE v_total INT DEFAULT 0;
  DECLARE v_comunes INT DEFAULT 0;

  SELECT
    IF(a.id_categoria = o.id_categoria, 40, 0) + IF(a.id_ubicacion = o.id_ubicacion, 20, 0),
    DATEDIFF(o.fecha_hallazgo, a.fecha_perdida),
    TRIM(a.color),
    TRIM(o.color),
    CONCAT(a.titulo, ' ', a.descripcion),
    CONCAT(o.nombre, ' ', o.descripcion)
  INTO v_puntaje, v_dias, v_color_aviso, v_color_objeto, v_texto_aviso, v_texto_objeto
  FROM avisos_busqueda a
  JOIN objetos_encontrados o ON o.id = p_id_encontrado
  WHERE a.id = p_id_aviso;

  IF v_dias IS NULL THEN
    RETURN 0;
  END IF;

  SET v_puntaje = v_puntaje + CASE
    WHEN v_dias < 0 THEN 0
    WHEN v_dias <= 3 THEN 15
    WHEN v_dias <= 7 THEN 10
    WHEN v_dias <= 30 THEN 5
    ELSE 0
  END;

  SET v_primer_color = SUBSTRING_INDEX(v_color_aviso, ' ', 1);
  IF LOCATE(v_color_aviso, v_color_objeto) > 0 OR LOCATE(v_color_objeto, v_color_aviso) > 0 THEN
    SET v_puntaje = v_puntaje + 10;
  ELSEIF CHAR_LENGTH(v_primer_color) >= 4 AND LOCATE(v_primer_color, v_color_objeto) > 0 THEN
    SET v_puntaje = v_puntaje + 5;
  END IF;

  SET v_texto_aviso = TRIM(REPLACE(REPLACE(REPLACE(v_texto_aviso, '.', ' '), ',', ' '), ';', ' '));
  WHILE v_texto_aviso <> '' DO
    SET v_palabra = SUBSTRING_INDEX(v_texto_aviso, ' ', 1);
    SET v_texto_aviso = TRIM(SUBSTRING(v_texto_aviso, CHAR_LENGTH(v_palabra) + 2));
    IF CHAR_LENGTH(v_palabra) >= 4 AND FIND_IN_SET(v_palabra, v_vistas) = 0 AND FIND_IN_SET(v_palabra,
      'para,pero,como,esta,este,estaba,tiene,tenia,dentro,cerca,junto,unos,unas,sobre,entre,desde,hasta,deje,color') = 0 THEN
      SET v_vistas = CONCAT(v_vistas, ',', v_palabra);
      SET v_total = v_total + 1;
      IF LOCATE(v_palabra, v_texto_objeto) > 0 THEN
        SET v_comunes = v_comunes + 1;
      END IF;
    END IF;
  END WHILE;

  IF v_total > 0 THEN
    SET v_puntaje = v_puntaje + ROUND(LEAST(1, v_comunes / LEAST(v_total, 6)) * 15);
  END IF;

  RETURN LEAST(v_puntaje, 100);
END //

CREATE PROCEDURE sp_buscar_coincidencias(IN p_id_aviso INT UNSIGNED)
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  DELETE FROM coincidencias WHERE id_aviso = p_id_aviso;
  INSERT INTO coincidencias (id_aviso, id_encontrado, puntaje)
  SELECT p_id_aviso, o.id, fn_puntaje_coincidencia(p_id_aviso, o.id) AS puntaje
  FROM objetos_encontrados o
  WHERE o.estado = 'disponible'
  HAVING puntaje >= 50;
  COMMIT;

  SELECT *
  FROM v_coincidencias
  WHERE id_aviso = p_id_aviso
  ORDER BY puntaje DESC, fecha_hallazgo DESC;
END //

CREATE TRIGGER trg_objeto_insertado
AFTER INSERT ON objetos_encontrados
FOR EACH ROW
BEGIN
  IF NEW.estado = 'disponible' THEN
    INSERT INTO coincidencias (id_aviso, id_encontrado, puntaje)
    SELECT a.id, NEW.id, fn_puntaje_coincidencia(a.id, NEW.id) AS puntaje
    FROM avisos_busqueda a
    WHERE a.estado = 'activo'
    HAVING puntaje >= 50;
  END IF;
END //

CREATE TRIGGER trg_reclamacion_antes_insertar
BEFORE INSERT ON reclamaciones
FOR EACH ROW
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM objetos_encontrados WHERE id = NEW.id_encontrado AND estado = 'disponible'
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El objeto ya no está disponible.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM avisos_busqueda
    WHERE id = NEW.id_aviso AND id_usuario = NEW.id_usuario AND estado = 'activo'
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El aviso no está activo o no es del usuario.';
  END IF;
  SET NEW.estado = 'pendiente';
END //

CREATE TRIGGER trg_reclamacion_insertada
AFTER INSERT ON reclamaciones
FOR EACH ROW
BEGIN
  UPDATE objetos_encontrados SET estado = 'reclamado' WHERE id = NEW.id_encontrado;
  UPDATE avisos_busqueda SET estado = 'coincidencia' WHERE id = NEW.id_aviso;
END //

CREATE TRIGGER trg_reclamacion_actualizada
AFTER UPDATE ON reclamaciones
FOR EACH ROW
BEGIN
  IF NEW.estado <> OLD.estado THEN
    IF OLD.estado <> 'pendiente' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'La reclamación ya fue resuelta.';
    END IF;
    IF NEW.estado = 'validada' THEN
      UPDATE objetos_encontrados SET estado = 'entregado' WHERE id = NEW.id_encontrado;
      UPDATE avisos_busqueda SET estado = 'cerrado' WHERE id = NEW.id_aviso;
    ELSEIF NEW.estado = 'rechazada' THEN
      UPDATE objetos_encontrados SET estado = 'disponible' WHERE id = NEW.id_encontrado;
      UPDATE avisos_busqueda SET estado = 'activo'
      WHERE id = NEW.id_aviso AND estado = 'coincidencia';
    END IF;
  END IF;
END //

DELIMITER ;

INSERT INTO usuarios (id, nombre, correo, password_hash, rol) VALUES
  (1, 'Admin Campus', 'admin@campus.mx', '$2y$12$Rhy6q3ZIcRwHVz59HTGAJeZkA.TMeWvVxPqJIu4tYHjnXHlDFm192', 'admin'),
  (2, 'Ana López', 'ana@campus.mx', '$2y$12$Rhy6q3ZIcRwHVz59HTGAJeZkA.TMeWvVxPqJIu4tYHjnXHlDFm192', 'usuario'),
  (3, 'Luis Pérez', 'luis@campus.mx', '$2y$12$Rhy6q3ZIcRwHVz59HTGAJeZkA.TMeWvVxPqJIu4tYHjnXHlDFm192', 'usuario');

INSERT INTO categorias (id, nombre) VALUES
  (1, 'Mochilas y bolsas'),
  (2, 'Botellas y termos'),
  (3, 'Cuadernos y libros'),
  (4, 'Llaves'),
  (5, 'Electrónicos'),
  (6, 'Paraguas'),
  (7, 'Ropa y accesorios'),
  (8, 'Documentos e identificaciones'),
  (9, 'Carteras y monederos'),
  (10, 'Útiles escolares');

INSERT INTO ubicaciones (id, nombre) VALUES
  (1, 'Biblioteca'),
  (2, 'Cafetería'),
  (3, 'Aulas del edificio A'),
  (4, 'Estacionamiento'),
  (5, 'Centro de cómputo'),
  (6, 'Explanada central'),
  (7, 'Canchas deportivas'),
  (8, 'Auditorio'),
  (9, 'Laboratorios'),
  (10, 'Control escolar');

INSERT INTO avisos_busqueda (id, id_usuario, titulo, id_categoria, id_ubicacion, fecha_perdida, color, descripcion, caracteristica_oculta, foto, estado) VALUES
  (1, 2, 'Mochila azul con cuadernos', 1, 1, '2026-11-10', 'Azul marino', 'Mochila de tela con dos compartimentos y un llavero de estrella. La dejé cerca de las mesas de estudio.', 'El bolsillo interior tiene un parche de un planeta verde.', NULL, 'activo'),
  (2, 2, 'Botella térmica plateada', 2, 2, '2026-11-11', 'Plateado', 'Botella de acero de aproximadamente 750 ml con tapa negra. Tiene una pequeña abolladura en la base.', 'Debajo de la tapa hay una marca con tres puntos azules.', NULL, 'activo'),
  (3, 2, 'Cuaderno de matemáticas', 3, 3, '2026-11-06', 'Verde', 'Cuaderno profesional de cuadros con espiral negro y una etiqueta blanca en la portada.', 'La última página tiene el dibujo de una tortuga.', NULL, 'activo'),
  (4, 3, 'Llaves con llavero naranja', 4, 4, '2026-11-12', 'Naranja', 'Juego de tres llaves pequeñas con aro metálico y un llavero de tela naranja.', 'Una llave tiene una funda amarilla con una estrella.', NULL, 'activo'),
  (5, 2, 'Audífonos negros en estuche', 5, 5, '2026-11-13', 'Negro', 'Audífonos inalámbricos en estuche pequeño de tapa redondeada, sin funda protectora.', 'El interior del estuche tiene una pegatina de una luna.', NULL, 'activo'),
  (6, 1, 'Paraguas rojo plegable', 6, 6, '2026-11-09', 'Rojo', 'Paraguas compacto con mango negro y funda de tela roja. Se quedó al lado de una banca.', 'La correa tiene una costura hecha con hilo blanco.', NULL, 'activo');

INSERT INTO objetos_encontrados (id, nombre, id_categoria, id_ubicacion, fecha_hallazgo, color, descripcion, foto, estado) VALUES
  (1, 'Mochila azul marino', 1, 1, '2026-11-11', 'Azul marino', 'Mochila de tela con dos compartimentos y un llavero de estrella. Tenía cuadernos dentro y estaba junto a las mesas de estudio.', NULL, 'disponible'),
  (2, 'Botella térmica plateada', 2, 2, '2026-11-12', 'Plateado', 'Botella de acero de unos 750 ml con tapa negra y una abolladura pequeña en la base.', NULL, 'disponible'),
  (3, 'Cuaderno profesional verde', 3, 3, '2026-11-07', 'Verde', 'Cuaderno de cuadros con espiral negro y una etiqueta blanca en la portada. Tiene apuntes de cálculo.', NULL, 'disponible'),
  (4, 'Llaves con llavero de tela', 4, 2, '2026-11-13', 'Naranja', 'Tres llaves pequeñas en un aro metálico con un llavero de tela. Estaban sobre una mesa de la cafetería.', NULL, 'disponible'),
  (5, 'Audífonos inalámbricos blancos', 5, 5, '2026-11-14', 'Blanco', 'Audífonos en estuche de tapa redondeada. Se quedaron junto a un equipo de la tercera fila.', NULL, 'disponible'),
  (6, 'Calculadora científica', 10, 9, '2026-11-10', 'Gris', 'Calculadora científica con tapa deslizable y una pila de repuesto pegada con cinta en la parte trasera.', NULL, 'disponible'),
  (7, 'Credencial de estudiante', 8, 10, '2026-11-05', 'Blanco', 'Credencial universitaria dentro de una funda transparente con cordón. Se entrega presentando otra identificación.', NULL, 'entregado'),
  (8, 'Sudadera gris con capucha', 7, 7, '2026-11-08', 'Gris', 'Sudadera talla M con capucha y bolsa frontal. Estaba doblada en las gradas de la cancha de básquetbol.', NULL, 'disponible'),
  (9, 'Paraguas negro automático', 6, 8, '2026-11-03', 'Negro', 'Paraguas de apertura automática con mango curvo de plástico. Se encontró en la última fila de butacas.', NULL, 'disponible'),
  (10, 'Cartera café de piel', 9, 4, '2026-11-09', 'Café', 'Cartera de piel con broche de presión. No tenía efectivo; conserva varias tarjetas.', NULL, 'disponible'),
  (11, 'Cargador de laptop USB-C', 5, 5, '2026-11-15', 'Negro', 'Cargador de 65 W con cable USB-C enrollado y sujeto con una liga. Seguía conectado a un contacto.', NULL, 'disponible'),
  (12, 'Termo rosa con stickers', 2, 7, '2026-11-06', 'Rosa', 'Termo de plástico de un litro con popote y varios stickers de caricaturas en el costado.', NULL, 'disponible'),
  (13, 'Lentes graduados en estuche', 7, 8, '2026-10-30', 'Negro', 'Lentes de armazón delgado dentro de un estuche rígido azul con paño de limpieza.', NULL, 'disponible'),
  (14, 'Libro de cálculo diferencial', 3, 1, '2026-11-04', 'Azul', 'Libro de texto con forro de plástico y un separador de cartón en el capítulo de derivadas.', NULL, 'disponible'),
  (15, 'Estuche de lápices morado', 10, 3, '2026-11-12', 'Morado', 'Estuche de tela con cierre. Contiene plumas, corrector y una regla de 15 cm.', NULL, 'disponible'),
  (16, 'Memoria USB plateada', 5, 9, '2026-11-14', 'Plateado', 'Memoria USB metálica de 32 GB con argolla para llavero. Estaba conectada a una computadora del laboratorio.', NULL, 'disponible'),
  (17, 'Gorra azul de béisbol', 7, 6, '2026-11-01', 'Azul', 'Gorra con broche ajustable y visera curva. Se quedó sobre una banca de la explanada.', NULL, 'disponible'),
  (18, 'Mochila deportiva negra', 1, 7, '2026-10-28', 'Negro', 'Mochila con compartimento para tenis y una toalla dentro. Estaba a un costado de la cancha de fútbol.', NULL, 'disponible');

INSERT INTO reclamaciones (id, id_aviso, id_encontrado, id_usuario, fecha) VALUES
  (1, 3, 3, 2, '2026-11-08'),
  (2, 2, 2, 2, '2026-11-13');

UPDATE reclamaciones SET estado = 'validada' WHERE id = 1;
