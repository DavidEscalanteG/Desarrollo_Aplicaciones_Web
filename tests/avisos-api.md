# Integración de avisos — 3 de diciembre de 2026

Base de implementación: `3d1865b098405dd6b100a0af11679faaed67f6c4`, después del PR #13 de César.

## Contrato de `api/avisos.php`

El endpoint usa `base.php` para PDO, sesiones PHP, JSON y CSRF, y `fotos.php` para almacenar y eliminar imágenes. Devuelve el mismo formato que el frontend ya utiliza.

| Operación | Usuario autenticado | Administrador |
| --- | --- | --- |
| GET sin id | Sus propios avisos | Todos los avisos |
| GET con id | Un aviso propio | Cualquier aviso |
| POST | Crea un aviso propio y activo | Crea un aviso propio y activo |
| PUT / DELETE | Sólo un aviso propio sin reclamación pendiente | Sólo un aviso propio sin reclamación pendiente |

El acceso administrativo adicional es de lectura, como requiere el diálogo de entrega. Los estados de los avisos de otros usuarios se cambian mediante los triggers de las reclamaciones, no mediante PUT del administrador.

- `caracteristica_oculta` sólo se incluye en respuestas destinadas al propietario o al administrador. Un GET de un aviso ajeno de otro usuario responde 404; la lista se filtra en SQL.
- Todas las operaciones exigen sesión; las escrituras además validan el CSRF de PHP. El cuerpo no puede cambiar el propietario ni el id.
- PUT admite cambios parciales: cerrar y reabrir sin enviar de nuevo todo el formulario. La coincidencia no se puede imponer manualmente.
- Una reclamación pendiente bloquea la edición y el borrado con 409, incluyendo la modificación de la característica que el administrador está comprobando.
- Las fotos se guardan con `guardarFoto`. Al reemplazarlas, quitarlas o borrar el aviso se usa `borrarFoto` después de persistir el cambio. Si falla una escritura, se elimina sólo la foto nueva.
- Se validan texto, tipos, longitudes, fecha real no futura, ids de catálogos y foto. Las consultas utilizan parámetros. No se devuelven detalles internos de SQL.
- Respuestas: 201 al crear, 200 al consultar o editar, 204 al eliminar; 400 para id/JSON incorrecto, 401 sin sesión, 403 para CSRF/propietario falsificado, 404 para aviso inaccesible/inexistente, 409 para reclamación pendiente y 422 para campos inválidos.
- `Cache-Control: no-store` evita conservar respuestas con características ocultas en caché.

## Pruebas realizadas

`avisos-http-resultados.json` registra **27/27 grupos correctos** con PHP 8.2.12 y MariaDB 10.4.32, usando peticiones HTTP reales y el esquema de `sql/objetos_perdidos.sql`.

Se comprobaron sesiones y CSRF, separación de Ana/Luis/admin, consulta administrativa individual con característica oculta, CRUD persistente, cambios parciales, ids y propietarios manipulados, texto con contenido de SQL tratado como dato, validaciones, archivos reales y su limpieza, bloqueo por reclamación pendiente, estados cambiados por triggers y preservación del historial al borrar.

También se importó el SQL completo y se ejecutó `sp_buscar_coincidencias(1)` y la lectura de `v_coincidencias`; los triggers de reclamación y rechazo se comprobaron contra datos reales. Esta revisión confirma su ejecución en MariaDB; el equipo todavía debe demostrar su uso en el flujo de la aplicación según la rúbrica.

El ensayo crea una instancia temporal de MariaDB con puertos libres, verifica su `datadir` antes de importar y usa una base con nombre de pruebas. Inicia y detiene sus propios procesos; no crea servicios de Windows ni modifica la base habitual de XAMPP. Los avisos y fotos creados se eliminan durante el recorrido.

Para repetir en Windows con XAMPP y Node:

```powershell
node tests/avisos-http.cjs
```

Si XAMPP está en otra ubicación, definir `PHP_BIN` con el ejecutable PHP y `MYSQL_BIN` con la carpeta que contiene `mysql.exe`, `mysqld.exe` y `mysql_install_db.exe`. `QA_TMPDIR` permite elegir una carpeta temporal escribible. Cada ejecución guarda un nuevo `avisos-http-resultados.json`.

## Pruebas visuales y dependencias pendientes

Se actualizó el caso administrativo de `tests/visual.js` para esperar `#reclamacion[open]`, como indicó César. El registro anterior de 78 pruebas en modo mock conserva su fecha y alcance; no se presenta como una nueva ejecución con la base real.

En la base tomada para este cambio todavía faltaba `api/reclamaciones.php`; `js/pages/resultados.js` y `js/pages/admin.js` aún hacían PUT adicionales a objetos/avisos, y `MODO_MOCK` seguía en `true`.

Por ello, el endpoint de avisos ya se probó con SQL real, pero queda pendiente la revisión de consola de las nueve páginas con el flujo completo integrado. Para esa revisión:

1. Carlos integra `reclamaciones.php` y elimina los PUT adicionales del recorrido real de resultados; César ajusta los de administración.
2. Carlos cambia el modo a servidor real cuando estén todos los endpoints. Iniciar PHP/Apache y MySQL e importar el SQL en el entorno de demostración.
3. Recorrer inicio, catálogo, login, registro, reportar, resultados, mis avisos, cartel y administración en Chrome con consola abierta. Usar las cuentas demo y su contraseña `Campus123!`.
4. Comprobar reclamar → entregar/rechazar con las tres entidades sincronizadas por triggers, y repetir el CRUD de avisos con foto, el cartel imprimible y su descarga.
5. Registrar el resultado nuevo. La matriz visual actual exige modo mock y no sustituye esta comprobación con sesiones y base real.

No se cambia `MODO_MOCK` ni se implementa el endpoint de Carlos dentro de esta entrega, para respetar la integración acordada entre los tres.
