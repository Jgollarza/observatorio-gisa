# Modelo automático de 1 km — guía de operación

Este programa genera, sin intervención manual, el pronóstico de alta resolución que muestra la página: mapas de 1 km, series por municipio, índices, alertas, el resumen diario (en español e inglés) y los archivos CSV de descarga. También actualiza las noticias y, una vez por semana, la lista de publicaciones del director. El método está explicado en `METODOLOGIA.md`, en la raíz del proyecto.

## Requisitos

- Python 3.10 o superior
- Paquetes: `numpy`, `requests` y `Pillow` (`pip install -r pipeline/requirements.txt`)
- Conexión a internet

## Correr una vez

```
python pipeline/run.py
```

La corrida tarda unos 2 minutos. Casi todo ese tiempo es la descarga de los cuatro modelos para 340 puntos.

Los resultados quedan en `data/model/latest/` y los archivos de descarga en `data/descargas/`. La corrida anterior se guarda en `data/model/previous/`, por si hay que volver atrás. Los datos crudos de los modelos no se guardan: se procesan en memoria, como se acordó en la reunión del 2 de noviembre de 2026.

## Automatizar

El modelo usa la media de ECMWF IFS, DWD ICON, Météo-France ARPEGE y GEM (ver `VALIDACION.md`). Los centros publican corridas nuevas cada 3 a 12 horas y Open-Meteo las tiene disponibles unas 4 horas después, así que se recomiendan **4 corridas al día: 5:30, 11:30, 17:30 y 23:30**, hora de Colombia. Correrlo más seguido no aporta información nueva: recalcularía el mismo pronóstico.

**En producción lo hace GitHub Actions**, con el flujo `.github/workflows/actualizar.yml`: corre el modelo a esas cuatro horas, guarda los resultados en la rama `datos` (un solo commit que se reemplaza en cada corrida) y publica el sitio en GitHub Pages. También se puede lanzar a mano desde **Actions → Actualizar y publicar → Run workflow**. Ver `ADMINISTRACION.md`.

Para correrlo en un servidor propio en lugar de GitHub, basta con programar el mismo comando, por ejemplo con cron:

```
30 5,11,17,23 * * * cd /ruta/al/sitio && python3 pipeline/run.py >> pipeline/logs/run.log 2>&1
```

## Límites del servicio gratuito de Open-Meteo

La API gratuita es para uso no comercial, que es el caso de este proyecto académico. Permite unas 10.000 llamadas al día; cada punto cuenta como una llamada por modelo. Además, una consulta con más de 10 variables cuenta como algo más de una llamada (11 variables = 1,1). Una corrida usa unas 1.700 llamadas (340 puntos × 4 modelos × 1,1, más 195 puntos del UV), así que 4 corridas diarias usan cerca de 6.800. La verificación semanal (`pipeline/validacion/validar.py`) usa unas 1.500 más: conviene correrla a una hora distinta y no el mismo día de pruebas manuales.

Si se aumenta la resolución de la malla de origen o la zona, hay que revisar ese límite.

## Ajustes frecuentes (`pipeline/config.py`)

| Qué | Variable |
|---|---|
| Resolución final (0,009° ≈ 1 km) | `DST_RES` |
| Resolución de la malla de origen (0,15°; con 0,10° solo caben 2 corridas al día) | `SRC_RES` |
| Modelos de la media / modelo del UV / respaldo | `MODELS`, `UV_MODEL`, `FALLBACK_MODEL` |
| Días de pronóstico | `FORECAST_DAYS` |
| Horas que se guardan como mapas | `MAP_HOURS` |
| Coordenadas de los municipios | `MUNICIPIOS` |
| Gradientes por altura | `LAPSE_RATE`, `DEWPOINT_LAPSE`, `UV_ALTITUDE_GAIN` |

Los umbrales de las alertas están en `pipeline/alerts.py` (lista `RULES`).

## Archivos

| Archivo | Función |
|---|---|
| `run.py` | Corrida completa |
| `fetch.py` | Descarga de los modelos vía Open-Meteo y media multimodelo |
| `grid.py` | Mallas, límite de La Guajira, elevación e interpolación |
| `downscale.py` | Reducción de escala a 1 km con corrección por altura |
| `indices.py` | Índice de calor, Humidex, Thom, UV y FWI |
| `alerts.py` | Alertas comunitarias |
| `explain.py` / `explain_en.py` | Explicaciones automáticas en español / inglés |
| `resumen_diario.py` | Resumen de hoy y mañana (español e inglés), por reglas |
| `descargas.py` | Archivos CSV de descarga en `data/descargas/` |
| `noticias.py` | Noticias desde el Formulario de Google → `data/noticias.json` |
| `publicaciones.py` | Publicaciones del director desde OpenAlex → `data/publicaciones.json` |
| `validacion/validar.py` | Verificación de los modelos contra estaciones del IDEAM (ver `VALIDACION.md`) |
| `cache/` | Mosaico de elevación y estado del FWI entre corridas. No son datos crudos y no se deben borrar. |

## Modo de desarrollo

Si se define la variable de entorno `GISA_DEV=1`, la descarga de los modelos se guarda en `cache/dev_raw.npz` y se reutiliza durante 6 horas. Sirve para probar cambios sin gastar el cupo de Open-Meteo. No se debe usar en producción.

## Configuración del sitio (`data/sitio.json`)

Todo lo que depende de una cuenta (Google, GoatCounter, perfiles académicos) está en este archivo, para que el director lo administre con sus propias cuentas sin tocar el código. Se edita desde GitHub con el lápiz (**Edit**) y **Commit changes**.

| Campo | Para qué sirve |
|---|---|
| `noticias_csv` | Dirección del CSV publicado de la hoja de noticias (ver la guía de noticias, abajo) |
| `goatcounter` | Código del sitio en GoatCounter para contar visitas (por ejemplo, `observatorio-gisa` si el panel es `observatorio-gisa.goatcounter.com`) |
| `scholar_url` | Enlace al perfil de Google Scholar del director (se muestra como botón) |
| `orcid` | Enlace al perfil ORCID del director |
| `openalex_author` | Identificadores de autor en OpenAlex, separados por una barra vertical (&#124;). OpenAlex a veces divide a una persona en varios registros; se ponen todos |
| `contacto` | Correo o enlace de contacto que se muestra en la página (opcional) |

## Publicaciones del director

```
python pipeline/publicaciones.py
```

En producción se ejecuta solo cada lunes (ver `.github/workflows/actualizar.yml`). Consulta [OpenAlex](https://openalex.org), una base bibliográfica abierta que reúne Crossref, ORCID y repositorios, y escribe `data/publicaciones.json` con título, año, revista, autores, DOI, enlace y citas. Google Scholar no tiene una forma oficial de consultarse automáticamente, por eso el perfil de Scholar se muestra como un botón (`scholar_url`). Los autores se copian tal como aparecen en cada publicación. Si falta un artículo, se puede reclamar en el perfil de OpenAlex o de ORCID del director.

## Archivos de descarga (`data/descargas/`)

En cada corrida se escriben, en UTF-8 con BOM (se abren bien en Excel), separador coma, punto decimal y hora local de Colombia:

| Archivo | Contenido |
|---|---|
| `municipios_horario.csv` | Las 15 cabeceras, hora a hora: todas las variables e índices, con código DANE, coordenadas y elevación |
| `municipios_diario.csv` | Máximas, mínimas, acumulados e índices por día, con el FWI y sus componentes |
| `alertas.csv` | Alertas de hoy, mañana y pasado mañana por municipio |
| `malla_1km.csv.gz` | Las 21.483 celdas de 1 km, cada 3 horas, para las próximas 48 h (comprimido, unos 4 MB) |
| `indice.json` | Lista de los archivos con título y descripción en español e inglés, tamaño, filas y licencia |

## Noticias con Formulario de Google

Con esta guía, el director del proyecto y los profesores invitados pueden publicar noticias y artículos en la sección **Noticias** del Observatorio sin programar y sin depender de un desarrollador. Solo se necesita una cuenta de Google, la del director o la institucional del grupo.

Funciona así:

1. Cada autor llena un **Formulario de Google** con su noticia.
2. Las respuestas llegan a una **hoja de cálculo**.
3. El director revisa cada respuesta y escribe **Sí** en la columna **Publicar** de las que aprueba.
4. Si un artículo debe ser el **Artículo de la semana** de la sección Ciencia y Academia, el director marca además la columna **Artículo de la semana**.
5. En la siguiente actualización automática del sitio (4 veces al día), lo aprobado aparece en la página.

Lo que no esté marcado nunca se publica. Los profesores solo usan el formulario: no necesitan cuenta de GitHub ni acceso a la cuenta del director.

### 1. Crear el formulario (una sola vez)

1. Entre a [forms.google.com](https://forms.google.com) con la cuenta de Google del director o del grupo y cree un formulario en blanco.
2. Póngale de título **Noticias del Observatorio Atmosférico de La Guajira**.
3. En **Configuración → Respuestas**, active **Recopilar direcciones de correo electrónico**. Así se sabe quién envió cada noticia; el correo **no** se publica en la página.
4. Agregue estas preguntas, **con estos nombres exactos**. El sistema reconoce los nombres aunque cambien las tildes o las mayúsculas.

| N.º | Pregunta (nombre exacto) | Tipo de pregunta | ¿Obligatoria? | Indicación para el autor |
|---|---|---|---|---|
| 1 | **Título de la noticia** | Respuesta corta | Sí | Máximo 200 caracteres. |
| 2 | **Resumen corto** | Párrafo | Sí | 2 o 3 frases que se ven en la tarjeta de la noticia. |
| 3 | **Texto completo** | Párrafo | Sí | El cuerpo de la noticia. Se publica como texto simple, sin negritas ni enlaces. |
| 4 | **Autor o autores** | Respuesta corta | Sí | Nombre como debe aparecer publicado. |
| 5 | **Programa o dependencia** | Respuesta corta | No | Por ejemplo: Ingeniería Ambiental, Grupo GISA. |
| 6 | **Tipo de publicación** | Opción múltiple: *Noticia* / *Artículo de investigación* | Sí | — |
| 7 | **Enlace externo** | Respuesta corta | No | Dirección completa que empiece por `https://`: artículo, DOI o nota de prensa. |
| 8 | **Imagen de portada** | Respuesta corta | No | Enlace a una imagen pública. Ver la sección 4. |
| 9 | **Fecha de publicación** | Fecha | No | Si se deja vacía, se usa la fecha de envío. |
| 10 | **Revista** | Respuesta corta | No | Solo para artículos: revista, volumen y página. Por ejemplo: *Acta Geophysica 74(6), 340*. |
| 11 | **Año del artículo** | Respuesta corta | No | Solo para artículos. Por ejemplo: *2026*. |
| 12 | **Palabras clave** | Respuesta corta | No | Solo para artículos: hasta 5, separadas por comas. Se muestran como etiquetas. |

5. Pulse **Enviar** y copie el enlace del formulario. Ese enlace es el que se comparte con los profesores autorizados.

### 2. Vincular la hoja de cálculo y agregar la columna «Publicar»

1. En el formulario, vaya a la pestaña **Respuestas** y pulse **Vincular con Hojas de cálculo** (el ícono verde). Elija **Crear una hoja de cálculo nueva**.
2. Abra la hoja. Al final de las columnas, en las dos primeras celdas vacías de la fila 1, escriba **Publicar** y **Artículo de la semana**.
3. Recomendado: seleccione esas dos columnas y aplique **Insertar → Casilla de verificación**. Una casilla marcada cuenta igual que escribir **Sí**.
4. Para aprobar una noticia, marque su casilla en **Publicar**. Para quitarla de la página, desmárquela.
5. Para destacar un artículo como **Artículo de la semana**, marque su casilla en esa columna. La semana que se muestra es la del día en que se marcó; el destacado anterior pasa a la lista de semanas anteriores. Para quitarlo, desmarque la casilla.

**Correcciones.** Si hay que corregir una noticia, se puede editar directamente en la celda de la hoja: la página toma el texto que esté en la hoja.

### 3. Publicar la hoja como CSV y conectarla con el sitio (una sola vez)

1. En la hoja, vaya a **Archivo → Compartir → Publicar en la web**.
2. En **Enlace**, elija la pestaña de las respuestas (normalmente **Respuestas de formulario 1**) y el formato **Valores separados por comas (.csv)**.
3. Pulse **Publicar** y confirme. Copie la dirección que aparece; termina en `output=csv`.
4. En el repositorio del sitio, en GitHub, abra el archivo `data/sitio.json`, pulse el lápiz (**Edit**) y pegue la dirección entre las comillas de `"noticias_csv"`:

   ```json
   "noticias_csv": "https://docs.google.com/spreadsheets/d/e/…/pub?gid=…&single=true&output=csv",
   ```

5. Pulse **Commit changes**. Desde la siguiente actualización automática, las noticias aprobadas aparecen en la sección **Noticias**.

**Privacidad.** El CSV publicado es visible para cualquiera que tenga su dirección, incluidas las filas sin aprobar. Por eso el formulario no debe pedir datos privados (teléfonos, documentos de identidad). El correo de quien envía la noticia queda en la hoja, en una columna que el sitio no lee. Si no quiere que esa columna sea visible, en el paso 2 de esta sección publique una pestaña aparte que solo tenga las columnas de las preguntas y la columna **Publicar**.

### 4. Imágenes

La imagen se indica como un enlace, que puede ser de dos tipos:

- **Una imagen publicada en internet**, por ejemplo en la página de la universidad. Use el enlace directo a la imagen.
- **Un archivo de Google Drive.** Suba la imagen a Drive, haga clic derecho → **Compartir** → **Cualquier persona con el enlace (lector)**, copie el enlace y péguelo en el formulario. El sistema lo convierte automáticamente en una imagen para la página.

Use imágenes propias o con permiso de uso, de unos 1.200 píxeles de ancho.

### 5. Preguntas frecuentes

- **¿Cuánto tarda en aparecer una noticia aprobada?** Hasta la siguiente actualización automática del sitio, que ocurre 4 veces al día.
- **¿Se pueden poner negritas o enlaces dentro del texto?** No. El texto se publica limpio, para evitar problemas de formato y de seguridad. Los enlaces van en la pregunta **Enlace externo**.
- **¿Cuántas noticias se muestran?** Las 60 más recientes aprobadas, ordenadas por fecha.
- **¿Quién puede enviar noticias?** Quien tenga el enlace del formulario. Se recomienda restringirlo: en **Configuración → Respuestas** active **Restringir a usuarios de** la organización (cuentas @uniguajira.edu.co). Así cada envío queda asociado al correo institucional de quien lo mandó y nadie de fuera puede llenarlo.
- **¿Los profesores pueden publicar directamente?** No. Todo envío queda en espera hasta que el director lo marca. Ningún profesor necesita la contraseña ni el correo del director.
- **¿Cuántos artículos de la semana se muestran?** El destacado y los 8 anteriores más recientes, mezclando los del formulario y los cargados a mano en `data/academia.json`.
