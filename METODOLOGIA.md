# Metodología del modelo automático de 1 km

**Proyecto:** Observatorio Atmosférico de La Guajira, Grupo de Investigación GISA, Universidad de La Guajira
**Director:** Dr. Heli A. Arregocés
**Versión:** prototipo 0.1, noviembre de 2026. Documento para revisión del director.

Este documento describe los cálculos acordados en la reunión del 2 de noviembre de 2026 y en el correo posterior del director. Su objetivo es que el método se pueda revisar, corregir y replicar.

---

## 1. Objetivo

Llevar el pronóstico de los modelos globales (≈ 11–25 km) a una malla de **1 km** sobre todo el departamento, de forma automática y sin intervención diaria. Se calculan las variables principales y los índices biometeorológicos y de incendios pedidos por el director.

## 2. Datos de entrada

| Dato | Fuente | Resolución |
|---|---|---|
| Pronóstico meteorológico | **Media multimodelo** de ECMWF IFS (≈ 9 km), DWD ICON, Météo-France ARPEGE y GEM de Canadá, obtenidos a través de la API de **Open-Meteo** | ≈ 9–25 km según el modelo, horaria, 3 días + 7 días previos |
| Índice UV | **GFS** de NOAA/NCEP vía Open-Meteo (los otros cuatro modelos no lo publican), descargado en una malla de 0,2° | 0,25° nativa |
| Elevación del terreno | Teselas públicas *Terrain Tiles* de AWS (SRTM y otros DEM), zoom 10 | ≈ 150 m, promediada a cada celda de 1 km |
| Límite departamental | Polígono de La Guajira (división político-administrativa de Colombia) | — |
| Cabeceras municipales | Coordenadas oficiales de los 15 municipios: DANE, DIVIPOLA ([datos.gov.co](https://www.datos.gov.co/resource/gdxc-w37w.json), consulta del 22 de noviembre de 2026) | Punto de la cabecera |

**Variables pedidas por el director:** temperatura a 2 m, humedad relativa a 2 m, viento a 10 m, precipitación acumulada, presión a nivel del mar y radiación solar en superficie. Además se descargan el punto de rocío, las ráfagas, el índice UV y la nubosidad, que se necesitan para los índices.

**Elección de la fuente (verificación del 23 de noviembre de 2026).** La primera versión usaba solo el GFS. Se compararon 9 modelos contra 12 estaciones del IDEAM en La Guajira (61 días, pronósticos a 1 y 2 días; detalles en `VALIDACION.md`). El GFS fue el menos exacto en temperatura y humedad, con un sesgo frío de −1,4 °C en promedio y de hasta −3,1 °C en el valle del sur. La media de los cuatro modelos elegidos redujo el error medio absoluto con 1 día de anticipación:

| Variable | GFS solo | Media de 4 modelos |
|---|---|---|
| Temperatura horaria | 1,78 °C | 0,88 °C |
| Temperatura mínima | 1,62 °C | 0,66 °C |
| Humedad relativa | 7,8 % | 5,1 % |
| Viento | 2,7 m/s | 1,9 m/s |

La media se calcula hora a hora en cada punto de la malla de origen. La dirección del viento se promedia por componentes (u, v) y la velocidad como escalar. Si la descarga multimodelo falla, el programa usa el GFS solo para no dejar la página sin datos, y lo indica en `meta.json`. La combinación de modelos se eligió después de ver los resultados, por lo que hay que confirmarla en otra temporada (la verificación fue en temporada seca).

**Sobre NOMADS.** NOMADS (`nomads.ncep.noaa.gov`) solo distribuye el GFS, que fue el modelo menos exacto. Open-Meteo entrega los mismos datos que publican los centros (NOAA, ECMWF, DWD, Météo-France y ECCC), ya decodificados y solo para los puntos pedidos, lo que evita procesar archivos GRIB2. Si más adelante se quiere descargar de las fuentes primarias, todos estos centros publican datos abiertos.

## 3. Reducción de escala estadística a 1 km

1. **Malla de origen:** 340 puntos cada 0,15° (≈ 16 km) entre 10,2°–12,6° N y 73,8°–70,95° O. Hasta el 30 de noviembre de 2026 se usaban 725 puntos cada 0,1°; se pasó a 0,15° para poder correr el modelo 4 veces al día dentro del cupo gratuito de Open-Meteo. Los modelos tienen 9–25 km de resolución nativa, así que la malla de 0,15° conserva su información; el detalle de 1 km lo aporta la corrección por relieve del paso 4.
2. **Malla de destino:** celdas de 0,009° (≈ 1 km). Se conservan las **21.483 celdas** cuyo centro cae dentro del departamento.
3. **Interpolación bilineal** desde los 4 puntos vecinos del modelo.
4. **Corrección por altura.** Δz es la diferencia entre la elevación real de la celda y la elevación interpolada del modelo:
   - Temperatura: `T = T_interp + Γ · Δz`, con Γ = −6,5 °C/km (atmósfera estándar).
   - Punto de rocío: `Td = Td_interp − 1,8 °C/km · Δz`, sin superar a T.
   - Humedad relativa, recalculada con la fórmula de Magnus (Alduchov y Eskridge, 1996): `HR = 100 · es(Td) / es(T)`, con `es(t) = 6,1094 · exp(17,625 t / (t + 243,04))`.
   - Índice UV: `UV = UV_interp · (1 + 0,07 · Δz/1000)`. Es el aumento de ≈ 7 % por km que indica la OMS.
5. **Viento.** La velocidad se interpola por módulo. La dirección se interpola por componentes (u, v), para no promediar ángulos.
6. **Precipitación, presión y radiación:** interpolación bilineal sin corrección.

**Alcance:** este método es una reducción de escala *estadística*. Mejora la representación del relieve (Sierra Nevada de Santa Marta y Serranía del Perijá), pero no reproduce procesos físicos locales que sí resuelve un modelo dinámico como WRF, por ejemplo brisas o convección. Para validarlo hay que compararlo con estaciones del IDEAM y del grupo (ver sección 7).

## 4. Índices

| Índice | Ecuación | Categorías |
|---|---|---|
| **Índice de calor** | Rothfusz (1990) con los ajustes del NWS por humedad baja y alta. Por debajo de 80 °F se usa la fórmula simple de Steadman (1979). No se aplica con T < 20 °C. | Precaución 27–32 °C, precaución extrema 32–41, peligro 41–54, peligro extremo ≥ 54 (NWS) |
| **Humidex** | `H = T + 0,5555 · (6,11 · e^{5417,753·(1/273,16 − 1/Td[K])} − 10)` (Masterton y Richardson, 1979) | < 30 sin incomodidad; 30–39 algo; 40–45 gran incomodidad; 46–54 peligroso; ≥ 55 golpe de calor inminente (Environment Canada) |
| **Disconfort de Thom** | `ID = T − 0,55 · (1 − 0,01·HR) · (T − 14,5)` (Thom, 1959) | < 21; 21–24; 24–27; 27–29; 29–32; ≥ 32 (Giles et al., 1990) |
| **Índice UV** | Del modelo, con la corrección por altura | Bajo 0–2, moderado 3–5, alto 6–7, muy alto 8–10, extremo ≥ 11 (OMS, 2002). Se publica redondeado al entero, como indica la OMS |
| **Tiempo máximo de exposición** | `t (min) = DEM / (IUV · 0,025 W/m² · 60)`. DEM (dosis eritemática mínima, en J/m²) por fototipo: I 200, II 250, III 300, IV 450, V 600, VI 1000. | Tope de 240 min. 1 IUV = 0,025 W/m² eritémicos (OMS, 2002). La OMS da para la DEM un rango de 150–2000 J/m² según la piel y usa 200 J/m² para la piel sensible (OMS, EHC 160, 1994); para los fototipos II–VI se usa el límite inferior de cada rango (Fitzpatrick, 1988), el criterio más protector |
| **FWI** | Sistema canadiense (Van Wagner, 1987): FFMC, DMC, DC, ISI, BUI y FWI, calculados al mediodía local con T, HR, viento (km/h) y lluvia de 24 h | Bajo < 5, moderado 5–10, alto 10–20, muy alto 20–30, extremo ≥ 30 |

**FWI en el trópico.** La duración del día de la DMC usa la tabla de 10°–30° N, y el factor de la DC es 1,4 para |latitud| ≤ 20° (Lawson y Armitage, 2008).

Los códigos de humedad del combustible dependen de los días anteriores. El estado se guarda en cada corrida, en `pipeline/cache/`, para continuar al día siguiente. En la primera corrida se arranca con los valores estándar (FFMC 85, DMC 6, DC 15) y 7 días previos. Por eso el DC, que representa la sequía profunda, estará subestimado durante las primeras semanas de operación.

Las categorías del FWI son las genéricas de Canadá. **Conviene calibrarlas con el registro de incendios de La Guajira.**

## 5. Productos

- **Mapas horarios a 1 km** para las próximas 48 h de las 6 variables y los índices, más el FWI diario (3 días) y el relieve.
- **Series horarias por municipio** desde 24 h antes hasta 3 días adelante, con resúmenes diarios.
- **Alertas comunitarias** por umbrales (tabla 5.1). Los umbrales se pueden editar en `pipeline/alerts.py`.

**Tabla 5.1. Umbrales de las alertas (criterio adoptado el 22 de noviembre de 2026).** Se usan los parámetros de la OMS donde la OMS los define (índice UV). Para el calor, la guía conjunta OMS/OMM sobre sistemas de alerta por calor (2015) recomienda umbrales calibrados con datos locales de salud; mientras el grupo no los tenga, se usan las categorías estándar de cada índice. Niveles: 1 aviso, 2 alerta, 3 peligro.

| Variable | Aviso (1) | Alerta (2) | Peligro (3) | Fuente |
|---|---|---|---|---|
| Índice UV (máximo del día, entero) | 6–7 (alto): protección necesaria | 8–10 (muy alto): protección extra | ≥ 11 (extremo) | OMS (2002) |
| Índice de calor (máximo) | 27–32 °C | 32–41 °C | ≥ 41 °C (≥ 54 °C peligro extremo) | NWS |
| Humidex (máximo) | — | 40–45 | ≥ 46 (≥ 55 golpe de calor inminente) | Environment Canada |
| Thom (máximo) | — | 29–32 °C | ≥ 32 °C | Giles et al. (1990) |
| FWI (mediodía) | — | 20–30 | ≥ 30 | Servicio Forestal Canadiense |
| Lluvia (intensidad horaria máxima) | 20–40 mm/h (moderada a fuerte) | 40–60 mm/h (fuerte) | > 60 mm/h (torrencial) | Clasificación horaria del IDEAM, citada por Cenicafé (2024) |
| Lluvia (acumulado del día) | — | ≥ 50 mm en 24 h | — | Corte que destaca el IDEAM en su informe técnico diario |
| Ráfagas (máximo) | ≥ 50 km/h (Beaufort 7) | ≥ 62 km/h (Beaufort 8) | ≥ 88 km/h (Beaufort 10) | Escala Beaufort (OMM); criterio propio del sitio |

**Lluvia y viento.** Estas alertas no las pidió el director; son un complemento. El IDEAM no publica umbrales numéricos para sus alertas: las emite según la amenaza (crecientes de ríos, deslizamientos, incendios), con base en niveles de estaciones y mapas de lluvia acumulada (procedimientos SPA-P006 y SPA-P002, 2025). Por eso se usa su clasificación de intensidad horaria y su corte de 50 mm/24 h, y para el viento la escala Beaufort, pues el IDEAM no tiene umbrales de viento en tierra. El umbral de aviso de ráfagas empieza en Beaufort 7 porque en la Alta Guajira el viento alisio es fuerte casi todos los días. Como el modelo suaviza la lluvia, las alertas de 40 y 60 mm/h solo aparecerán con aguaceros intensos bien marcados en el pronóstico.

La página aclara que estas alertas son orientativas y enlaza a las alertas oficiales del IDEAM.
- **Explicaciones automáticas** en español y en inglés para cada mapa y gráfica, y un **resumen diario** (titular, párrafo y puntos clave de hoy y mañana; de mañana y pasado mañana si la corrida es de la noche). Se generan con reglas a partir de las cifras del pronóstico, sin un modelo de lenguaje, así que no inventan datos. Algunas frases tienen varias redacciones y se elige una según la fecha, para que el texto no se repita igual cada día (`pipeline/resumen_diario.py`).
- **Archivos de descarga** en `data/descargas/` (CSV en UTF-8, separador coma, punto decimal, hora local): series horarias y resumen diario de las 15 cabeceras, alertas, y la malla de 1 km cada 3 horas para las próximas 48 h. Un archivo `indice.json` describe cada archivo en español e inglés, con su tamaño y licencia (CC BY 4.0 para los datos de origen).
- **Noticias** de los profesores, que llegan por un Formulario de Google y se publican solo si el director las aprueba en la hoja de respuestas (`pipeline/noticias.py`; guía en `documentos/`).
- **Publicaciones del director**, tomadas de OpenAlex, una base bibliográfica abierta (`pipeline/publicaciones.py`, una vez por semana). Google Scholar no ofrece una forma oficial de consulta automática, así que su perfil se enlaza como botón.

## 6. Operación

Una corrida completa tarda unos 2 minutos y usa unas 1.700 llamadas del cupo gratuito de Open-Meteo (10.000 al día). Se recomiendan 4 corridas al día, a las 5:30, 11:30, 17:30 y 23:30 hora de Colombia: los centros publican corridas nuevas cada 3 a 12 horas, así que correrlo con más frecuencia (por ejemplo, cada 15 minutos) recalcularía el mismo pronóstico y superaría el cupo gratuito (serían unas 160.000 llamadas al día). Los productos ocupan unos 3,6 MB (imágenes PNG) más unos 4 MB de archivos de descarga, y se reemplazan en cada corrida. Los datos crudos no se almacenan. Los detalles están en `pipeline/README.md`.

## 7. Pendientes para revisar con el director

1. Validar el modelo contra estaciones del IDEAM y, si existen, estaciones propias del grupo: sesgo, error cuadrático medio y correlación por variable.
2. Fuente de datos: se adoptó la media multimodelo por su verificación contra el IDEAM (sección 2 y `VALIDACION.md`). Queda por decidir si se agrega WRF para eventos especiales y repetir la verificación en temporada de lluvias.
3. Umbrales y DEM: se adoptaron los parámetros de la OMS y las categorías estándar (tabla 5.1). Si el director prefiere otros criterios o umbrales locales, se cambian en `pipeline/alerts.py`.
4. Definir quién revisa y aprueba los artículos semanales de la sección Ciencia y Academia.
5. Traducción al wayuunaiki: la página ya tiene el selector de idioma, y el archivo `i18n/guc.json` está listo para que lo complete un traductor o un hablante nativo.
6. Sección de tendencias históricas mencionada en la reunión: falta definir el periodo y la fuente (por ejemplo, ERA5 o los registros del IDEAM).

## Referencias

- DANE (2026). *División Político-Administrativa de Colombia (DIVIPOLA): códigos de municipios con coordenadas*. Departamento Administrativo Nacional de Estadística, datos.gov.co.
- Alduchov, O. A. y Eskridge, R. E. (1996). Improved Magnus form approximation of saturation vapor pressure. *Journal of Applied Meteorology*, 35, 601–609.
- IDEAM (2025). *Procedimiento para la emisión de alertas hidrológicas* (SPA-P006, v. 5) y *Procedimiento para la emisión de pronóstico de la amenaza por deslizamiento de tierra* (SPA-P002, v. 4).
- Ramírez-Carabalí, Sarmiento-Herrera y García-López (2024). Distribución y tendencias de las lluvias horarias en la región cafetera del Noreste de Sur América. *Revista Cenicafé*, 75(1), e75103.
- OMS / OMM (2015). *Heatwaves and health: guidance on warning-system development*. WMO-No. 1142.
- OMS (1994). *Environmental Health Criteria 160: Ultraviolet radiation*. Ginebra: Organización Mundial de la Salud.
- Fitzpatrick, T. B. (1988). The validity and practicality of sun-reactive skin types I through VI. *Archives of Dermatology*, 124, 869–871.
- Giles, B. D., Balafoutis, C. y Maheras, P. (1990). Too hot for comfort: the heatwaves in Greece in 1987 and 1988. *International Journal of Biometeorology*, 34, 98–104.
- Lawson, B. D. y Armitage, O. B. (2008). *Weather guide for the Canadian Forest Fire Danger Rating System*. Natural Resources Canada.
- Masterton, J. M. y Richardson, F. A. (1979). *Humidex: a method of quantifying human discomfort due to excessive heat and humidity*. Environment Canada, CLI 1-79.
- OMS (2002). *Global Solar UV Index: A Practical Guide*. Organización Mundial de la Salud.
- Rothfusz, L. P. (1990). *The heat index equation*. NWS Southern Region Technical Attachment SR 90-23.
- Steadman, R. G. (1979). The assessment of sultriness. Part I. *Journal of Applied Meteorology*, 18, 861–873.
- Thom, E. C. (1959). The discomfort index. *Weatherwise*, 12(2), 57–61.
- Van Wagner, C. E. (1987). *Development and structure of the Canadian Forest Fire Weather Index System*. Forestry Technical Report 35. Canadian Forestry Service.
- Zippenfenig, P. *Open-Meteo.com Weather API*. Licencia CC BY 4.0. Datos de ECMWF, DWD, Météo-France, ECCC y NOAA/NCEP.
