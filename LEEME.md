# Mis horas: registro de horas para iPhone

App web instalable (PWA). No necesita servidor ni cuenta: los datos se guardan en el propio iPhone y funciona sin conexión.

## Qué hace
- Mes actual dividido en semanas de lunes a domingo, con el **total de cada semana** y el **total del mes**.
- Cada día se puede apuntar con **entrada y salida** (con varios tramos para la jornada partida) o con el **total de horas** directamente.
- Opción **«No he trabajado»** con motivo: día libre, vacaciones, festivo, baja u otro.
- **Histórico**: los meses anteriores con sus totales, agrupados por año.
- **Exportar a Excel**: del mes que estés viendo o de todo el histórico (una hoja por mes y una hoja de resumen). Las fórmulas de los totales vienen ya puestas.
- **Guardar en Drive**: tras crear el Excel, el botón «Guardar en Drive / Compartir» abre el menú Compartir del iPhone, y ahí se elige Drive.
- Horario habitual (se rellena solo al apuntar un día nuevo) y copia de seguridad/restauración en Ajustes.

## 1. Publicarla (una sola vez, gratis)
Tiene que estar en una dirección **https** para poder instalarse en el iPhone.

**Opción A: GitHub Pages**
1. Crea un repositorio público en tu GitHub, por ejemplo `mis-horas`.
2. Sube el contenido de esta carpeta (que `index.html` quede en la raíz).
3. Ve a *Settings → Pages → Build and deployment*: *Deploy from a branch*, rama `main`, carpeta `/ (root)`.
4. En un minuto estará en `https://TU_USUARIO.github.io/mis-horas/`.

**Opción B: Netlify Drop**: entra en https://app.netlify.com/drop y arrastra la carpeta.

No hay ningún dato personal en el código: los datos solo existen en el iPhone donde se usa.

## 2. Instalarla en el iPhone
1. Abre la dirección en **Safari** (en otro navegador no se puede instalar).
2. Pulsa **Compartir** y luego **Añadir a pantalla de inicio**.
3. A partir de ahí, ábrela siempre desde el icono **Mis horas**.

> La app instalada guarda sus datos aparte de Safari. Hay que apuntar siempre desde el icono.

## 3. Guardar el Excel en Google Drive
- Hay que tener instalada la app de **Google Drive** con la sesión iniciada.
- En la app: **Exportar a Excel → Crear Excel → Guardar en Drive / Compartir → Drive**, y elegir la carpeta.
- Si Drive no sale en la fila de apps: **Guardar en Archivos → Google Drive**.

## Copias de seguridad
Los datos solo existen en ese iPhone. Si se borra la app o se cambia de móvil, se pierden. Conviene hacer de vez en cuando **Ajustes → Hacer copia de seguridad** y guardarla en Drive. Para recuperarla: **Ajustes → Restaurar una copia**.

## Actualizar la app
Si cambias el código, sube en `sw.js` el número de `CACHE` (por ejemplo `mishoras-v2`) y vuelve a publicar. Los datos no se tocan.

## Archivos
- `index.html`, `app.css`, `app.js`: la app.
- `sw.js`: hace que funcione sin conexión.
- `manifest.webmanifest`, `icons/`: icono y nombre en la pantalla de inicio.
- `lib/exceljs.min.js`: librería para generar el Excel (MIT), incluida para que funcione sin conexión.
