# 💻 Proyecto de Desarrollo de Aplicaciones Web

---

## 👥 Integrantes del Equipo

<table align="center">
  <tr>
    <td align="center" width="33%">
      <img src="img/escalante_david.jpg" width="250px" alt="Foto de David Ernesto Escalante García" style="border-radius: 50%;"><br>
    </td>
    <td align="center" width="33%">
      <img src="img/manzanero_carlos.jpg" width="250px" alt="Foto de Carlos Ermilo Manzanero Canto" style="border-radius: 50%;"><br>
    </td>
    <td align="center" width="33%">
      <img src="img/miam_cesar.jpg" width="250px" alt="Foto de César Joan Miam Chan" style="border-radius: 50%;"><br>
    </td>
  </tr>
  <tr>
    <td align="center">
      <strong>David Ernesto Escalante García</strong>
    </td>
    <td align="center">
      <strong>Carlos Ermilo Manzanero Canto</strong>
    </td>
    <td align="center">
      <strong>César Joan Miam Chan</strong>
    </td>
  </tr>
</table>

---

## Objetos Perdidos Campus

Aplicación para reportar y recuperar objetos perdidos dentro del campus. La oficina registra lo que encuentra y cualquiera lo puede ver en el catálogo. Quien perdió algo publica un aviso, el sistema le muestra las coincidencias y puede reclamar el objeto. El administrador lo entrega solo si la persona le dice la característica oculta que puso en su aviso.

## Requisitos

- XAMPP con Apache y MySQL (MariaDB), PHP 8.1 o mayor.
- Un navegador actualizado.

## Instalación

1. Copiar la carpeta del proyecto dentro de `htdocs` de XAMPP, por ejemplo `htdocs/objetos-perdidos`.
2. Abrir el panel de XAMPP e iniciar Apache y MySQL.
3. Entrar a phpMyAdmin (`http://localhost/phpmyadmin`), ir a **Importar** y elegir el archivo `sql/objetos_perdidos.sql`. Crea la base `objetos_perdidos` con tablas, vista, procedimiento, triggers y datos de ejemplo.
4. Si MySQL tiene contraseña o usa otro puerto, cambiarlo en `api/config.php`. Por defecto usa `root` sin contraseña en el puerto 3306.
5. Abrir `http://localhost/objetos-perdidos/`.

En macOS o Linux, Apache necesita permiso de escritura en la carpeta `img` para guardar las fotos que se suben.

## Cuentas de prueba

| Correo            | Contraseña   | Rol           |
| ----------------- | ------------ | ------------- |
| `admin@campus.mx` | `Campus123!` | Administrador |
| `ana@campus.mx`   | `Campus123!` | Usuario       |
| `luis@campus.mx`  | `Campus123!` | Usuario       |

También se puede crear una cuenta nueva desde **Registrarse**.

## Estructura

- `*.html`: páginas del sitio.
- `css/`: estilos base, de diseño, de componentes y de impresión.
- `js/`: módulos ES6. `api.js` concentra las peticiones, `pages/` tiene el código de cada página y `models/` las clases de avisos y objetos.
- `api/`: endpoints PHP que responden JSON.
- `sql/objetos_perdidos.sql`: diseño de la base de datos con datos de ejemplo.
- `data/`: JSON que usaba la Entrega 1 sin servidor. Se activan con `MODO_MOCK = true` en `js/config.js`.
- `tests/`: pruebas de diseño adaptable e impresión.
