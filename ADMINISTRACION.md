# Manual de administración del Observatorio Atmosférico de La Guajira

Este manual es para el director del proyecto y para quien él designe como administrador. Explica cómo funciona el sitio, qué cuentas lo sostienen y cómo hacer los cambios del día a día **sin programar y sin depender de un desarrollador**.

## 1. Cómo funciona

El sitio se actualiza solo. Nadie tiene que encender un computador ni correr nada a mano.

1. **Cuatro veces al día** (5:30 a. m., 11:30 a. m., 5:30 p. m. y 11:30 p. m., hora de Colombia), GitHub ejecuta el modelo de 1 km en sus servidores. El modelo descarga los pronósticos de ECMWF, DWD ICON, Météo-France ARPEGE y GEM a través de Open-Meteo, calcula los mapas, los índices y las alertas, y escribe el resumen del día. El método completo está en `METODOLOGIA.md` y la verificación contra el IDEAM en `VALIDACION.md`.
2. En la misma ejecución se leen las **noticias aprobadas** del Formulario de Google.
3. Cada **lunes** en la corrida de la mañana se actualiza la lista de **publicaciones del director** desde OpenAlex.
4. El resultado se publica en **GitHub Pages**, que sirve la página en el dominio del observatorio.
5. Cada vez que se guarda un cambio en un archivo del sitio (por ejemplo, el artículo de la semana), la página se vuelve a publicar en uno o dos minutos, sin correr el modelo.

Cada ejecución tarda entre 3 y 6 minutos. Si una corrida falla, la página sigue mostrando la última corrida buena y GitHub envía un correo al administrador.

## 2. Cuentas del proyecto

Todas las cuentas están a nombre del director. Se recomienda usar el correo institucional, activar la verificación en dos pasos y **agregar un segundo administrador de confianza** (otro profesor del grupo) para que el proyecto no dependa de una sola persona.

| Servicio | Para qué sirve | Costo |
|---|---|---|
| **GitHub** (github.com) | Guarda el código y los datos, ejecuta el modelo 4 veces al día y publica la página (GitHub Pages) | Gratis (repositorio público) |
| **Cloudflare** (cloudflare.com) | Registro del dominio y sus DNS | Unos 11 USD al año (renovación) |
| **Google** (Formularios y Hojas de cálculo) | Recibir y aprobar las noticias de los profesores | Gratis |
| **GoatCounter** (goatcounter.com) | Contar visitas por país, ciudad, página y dispositivo, sin cookies | Gratis para uso no comercial (hasta 100.000 visitas al mes) |
| **Open-Meteo** (open-meteo.com) | Fuente de los modelos meteorológicos | Gratis para uso no comercial; no requiere cuenta |
| **OpenAlex, ORCID y Google Scholar** | Lista de publicaciones del director | Gratis |

**Renovación del dominio.** Es el único pago del proyecto. En Cloudflare, en **Domain Registration → Manage**, deje activada la **renovación automática** y una tarjeta vigente. Si el dominio vence, la página deja de verse en esa dirección.

## 3. Cómo editar un archivo desde GitHub

Casi todo el contenido editable está en archivos de texto dentro de la carpeta `data/`. Para cambiar uno:

1. Entre a github.com con la cuenta del observatorio y abra el repositorio.
2. Navegue hasta el archivo (por ejemplo `data` → `academia.json`).
3. Pulse el ícono del **lápiz** (*Edit this file*), arriba a la derecha.
4. Haga el cambio. Respete las comillas `"`, las comas `,` y las llaves `{ }`: si falta una, el archivo queda dañado.
5. Pulse **Commit changes…**, escriba una frase corta que describa el cambio y confirme con **Commit changes**.
6. En uno o dos minutos el cambio se ve en la página.

**Si algo sale mal.** En el archivo, pulse **History**, abra la versión anterior que estaba bien, copie su contenido y vuelva a pegarlo con el lápiz. GitHub guarda todas las versiones, así que nunca se pierde nada.

**Para comprobar que el archivo está bien escrito** antes de guardarlo, puede pegar el contenido en [jsonlint.com](https://jsonlint.com) y pulsar *Validate JSON*.

## 4. Tareas frecuentes

### 4.1 Artículo de la semana (sección Ciencia y Academia)

**Forma normal: desde la hoja del formulario, sin entrar a GitHub.** Cualquier profesor envía su artículo por el mismo Formulario de Google de las noticias, eligiendo *Artículo de investigación*. Para destacarlo, el director marca la casilla (o escribe **Sí**) en la columna **Artículo de la semana** de esa fila. En la siguiente actualización, máximo en 6 horas:

- El artículo aparece como **Artículo de la semana**, con la semana en curso (de lunes a domingo).
- El artículo destacado anterior pasa a la lista de **semanas anteriores**.
- La semana queda fija aunque el artículo se haya enviado hace tiempo: cuenta desde el día en que se marcó.

Para quitarlo del recuadro, se desmarca la casilla. Las columnas **Publicar** y **Artículo de la semana** son independientes: un artículo puede ir solo en el recuadro, solo en Noticias o en los dos. Los profesores nunca necesitan cuenta de GitHub ni acceso al correo del director.

**Forma alternativa: a mano en GitHub.** Archivo: `data/academia.json`. Sirve para cargar un artículo que no llegó por el formulario.

1. Copie el bloque completo de `"destacado"` (desde `{` hasta su `}`) y péguelo al **inicio** de la lista `"anteriores": [ … ]`, seguido de una coma si ya había otros artículos.
2. Reemplace los datos de `"destacado"` por los del artículo nuevo:

| Campo | Qué va |
|---|---|
| `inicio` | Lunes de la semana, en formato año-mes-día: `"2027-01-04"`. Ordena los artículos junto con los del formulario |
| `semana` | Por ejemplo, `"4 al 10 de enero de 2027"` |
| `semana_en` | La misma semana en inglés, por ejemplo `"January 4–10, 2027"` (opcional) |
| `titulo` | Título del artículo |
| `autores` | Como deben aparecer publicados |
| `revista` | Revista, volumen y página |
| `anio` | Año, sin comillas: `2025` |
| `url` | Enlace al artículo o al DOI, empezando por `https://` |
| `resumen` | 3 a 5 frases en lenguaje sencillo |
| `temas` | Etiquetas entre comillas, separadas por comas: `["Calidad del aire", "Minería"]` |

La lista `"proximos_temas"` es opcional y se muestra como adelanto de los próximos artículos.

### 4.2 Noticias de los profesores

Las noticias llegan por el Formulario de Google, que cualquier profesor autorizado llena desde su propio correo, y se publican solo cuando el director escribe **Sí** en la columna **Publicar** de la hoja de respuestas (o marca la casilla). Aparecen en la página en la siguiente corrida, máximo en 6 horas. Para quitar una noticia, se borra el **Sí**. Para corregirla, se edita la celda en la hoja.

La guía completa para crear el formulario y conectarlo está en `pipeline/README.md`, sección **Noticias con Formulario de Google**.

### 4.3 Datos de contacto, perfiles y contador de visitas

Archivo: `data/sitio.json`.

| Campo | Qué va |
|---|---|
| `noticias_csv` | Dirección del CSV publicado de la hoja de noticias |
| `goatcounter` | Código del sitio en GoatCounter (si el panel es `observatorio-gisa.goatcounter.com`, el código es `observatorio-gisa`) |
| `scholar_url` | Enlace al perfil de Google Scholar del director |
| `orcid` | Enlace al perfil ORCID del director |
| `openalex_author` | Identificadores del director en OpenAlex, separados por una barra vertical `\|` |
| `contacto` | Correo o enlace de contacto que se muestra en la página (opcional) |

### 4.4 Ver las visitas

Entre a su panel de GoatCounter (por ejemplo `observatorio-gisa.goatcounter.com`). Ahí se ven las visitas por día, país, ciudad, página, navegador y tamaño de pantalla. GoatCounter no usa cookies ni guarda datos personales de los visitantes.

### 4.5 Actualizar a mano (sin esperar la próxima corrida)

En el repositorio: **Actions** → **Actualizar y publicar** → **Run workflow**. Marque **Correr el modelo** y, si quiere, **Actualizar también las publicaciones**. Pulse el botón verde. Evite hacerlo muchas veces el mismo día: cada corrida usa parte del cupo diario gratuito de Open-Meteo (ver la sección 6).

### 4.6 Traducción al wayuunaiki

Archivo: `i18n/guc.json`. Cada texto de la página tiene su versión en español (`es`), inglés (`en`) y un campo `guc` vacío. Escriba la traducción en `guc`. Mientras un campo esté vacío, la página muestra ese texto en español. Se recomienda que la traducción la haga o la revise un hablante nativo.

### 4.7 Cambiar los umbrales de las alertas (avanzado)

Archivo: `pipeline/alerts.py`, lista `RULES`. Cada fila tiene la variable, el umbral, el nivel (1 a 3), el título y la recomendación. Los umbrales actuales siguen a la OMS (UV), el NWS de EE. UU. (índice de calor), Environment Canada (Humidex), el IDEAM (lluvia) y la escala de Beaufort (ráfagas). Cambie solo el número o el texto, sin tocar la estructura. El cambio se aplica en la siguiente corrida del modelo.

## 5. Si algo falla

| Síntoma | Qué revisar |
|---|---|
| La hora de la corrida en el mapa tiene más de 12 horas | **Actions**: si la última ejecución está en rojo, ábrala y lea el paso que falló. Casi siempre es un corte temporal de Open-Meteo; la siguiente corrida lo resuelve sola. Si se repite durante un día, pulse **Run workflow** (sección 4.5). |
| GitHub envía un correo «Run failed» | Igual que el punto anterior. La página sigue mostrando la última corrida buena. |
| Una sección quedó en blanco después de editar un archivo | El archivo `.json` quedó mal escrito (falta una coma o comilla). Revíselo en jsonlint.com o recupere la versión anterior con **History**. |
| Las noticias no aparecen | La columna **Publicar** debe decir exactamente **Sí** (o tener la casilla marcada) y `noticias_csv` debe tener la dirección que termina en `output=csv`. |
| La página no abre en el dominio | En Cloudflare, revise que el dominio esté activo y renovado. En GitHub: **Settings → Pages**, el dominio debe aparecer con la marca verde. |
| GitHub desactiva las ejecuciones programadas | GitHub pausa los horarios de un repositorio sin cambios durante 60 días. Para evitarlo, basta con hacer al menos un cambio cada dos meses (por ejemplo, el artículo de la semana). Si se pausó, en **Actions** aparece el botón **Enable workflow**. |

## 6. Límites de los servicios gratuitos

- **Open-Meteo**: unas 10.000 consultas al día para uso no comercial. Las 4 corridas diarias usan cerca de 6.800. Si se aumenta la resolución, la zona o el número de corridas, hay que revisar este límite (`pipeline/README.md`).
- **GitHub Pages**: hasta 1 GB de sitio y 100 GB de tráfico al mes. El sitio ocupa unos 20 MB.
- **GitHub Actions**: sin límite de minutos en repositorios públicos.

## 7. Dónde está cada cosa

| Carpeta o archivo | Contenido |
|---|---|
| `index.html` | La página (textos fijos y estructura) |
| `css/`, `js/`, `img/`, `assets/` | Estilos, programación de la página, imágenes y mapas base |
| `i18n/` | Traducciones al inglés y al wayuunaiki |
| `data/` | Contenido editable (`sitio.json`, `academia.json`) y datos que genera el modelo |
| `pipeline/` | Modelo de 1 km en Python (ver `pipeline/README.md`) |
| `.github/workflows/actualizar.yml` | Horario y pasos de la actualización automática |
| `METODOLOGIA.md`, `VALIDACION.md` | Método del modelo y verificación contra el IDEAM |

Los datos que produce cada corrida se guardan en la rama `datos` del repositorio, que se reemplaza en cada ejecución. No hace falta tocarla.
