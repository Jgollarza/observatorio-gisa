# Verificación de pronósticos contra estaciones del IDEAM en La Guajira

**Proyecto:** Observatorio Atmosférico de La Guajira, Grupo de Investigación GISA, Universidad de La Guajira
**Director:** Dr. Heli A. Arregocés
**Versión:** informe técnico 1, 23 de noviembre de 2026
**Script:** `pipeline/validacion/validar.py`. Los resultados completos están en `data/validacion/`.

---

## Resumen

Se compararon los pronósticos a 24 h y 48 h de 9 modelos globales con las observaciones de 12 estaciones del IDEAM en La Guajira. El periodo va del 24 de mayo al 23 de julio de 2026 (61 días, unas 14.700 horas-estación de temperatura).

1. **El GFS, que hoy alimenta el modelo de 1 km, es el modelo menos exacto en temperatura y humedad.**
   - Error medio absoluto (MAE) de la temperatura horaria: 1,78 °C.
   - Sesgo frío de −1,4 °C, que llega a −2,2 °C en la noche.
   - En el valle del sur el sesgo es de −3,1 °C en La Paulina (Fonseca) y de −2,1 °C en La Mina (Albania). Como el modelo subestima el calor, el índice de calor y las alertas también salen por debajo de lo real.
2. **La media de 4 modelos (ECMWF IFS 9 km, ICON, ARPEGE y GEM) reduce el error de temperatura a la mitad.**
   - Temperatura: MAE de 0,88 °C frente a 1,78 °C.
   - Temperatura mínima: 0,66 °C frente a 1,62 °C.
   - Humedad: 5,1 % frente a 7,8 %.
   - Viento: 1,9 m/s frente a 2,7 m/s.
   - Es la única opción que supera a la persistencia en temperatura horaria.
3. **Nuestra corrección por altura funciona, pero en estas estaciones no aporta más que la de Open-Meteo.**
   - Donde el terreno del modelo es más alto que la estación, el gradiente de −6,5 °C/km baja el error del GFS entre 1,1 y 1,4 °C. Ocurre en La Paulina, Urumita y El Hatico.
   - En las estaciones de tierras bajas, el método de 1 km da el mismo resultado que la reducción de escala de Open-Meteo, con diferencias de ±0,1 °C.
   - No hay estaciones del IDEAM con datos por encima de 500 m, así que no se pudo verificar en la Sierra Nevada ni en la Serranía del Perijá.
4. **Corregir el sesgo con las estaciones es la mejora más grande disponible.** Restando a cada estación su sesgo medio por hora del día, el MAE de la temperatura baja a 0,58 °C y el de la humedad a 3,1 %. Es lo que pide el punto 4 de los pendientes.
5. **La lluvia no se puede pronosticar bien con ninguno de los modelos en este periodo seco.**
   - Todos pronostican días de lluvia entre 2,3 y 7 veces más de lo observado.
   - El mejor ETS para ≥ 1 mm es 0,24 (UK Met Office y ARPEGE), igual que la persistencia.
6. **El viento lo sobrestiman todos los modelos,** entre 1 y 2,7 m/s. Es posible que parte se deba a la altura o la exposición de los anemómetros, que el IDEAM no publica.

**Recomendación principal:** reemplazar el GFS solo por la media de ECMWF IFS 9 km, ICON, ARPEGE y GEM, y añadir después la corrección de sesgo con las estaciones del IDEAM (sección 8).

---

## 1. Datos de observación

**Fuente:** datos hidrometeorológicos del IDEAM publicados en datos.gov.co.

| Variable | Conjunto | Sensor |
|---|---|---|
| Temperatura | [Temperatura Ambiente del Aire](https://www.datos.gov.co/resource/sbwg-7ju4.json) (`sbwg-7ju4`) | Temperatura del aire a 2 m (°C) |
| Humedad relativa | [Humedad del Aire](https://www.datos.gov.co/resource/uext-mhny.json) (`uext-mhny`) | Humedad del aire a 2 m (%) |
| Lluvia | [Precipitación](https://www.datos.gov.co/resource/s54a-sgyg.json) (`s54a-sgyg`) | Precipitación (mm) |
| Viento | [Velocidad del Viento](https://www.datos.gov.co/resource/sgfv-3yp8.json) (`sgfv-3yp8`) | Velocidad del viento (m/s); el IDEAM no indica la altura |

**Periodo.** El 23 de noviembre de 2026, los datos de La Guajira en datos.gov.co llegaban solo hasta el 24 de julio de 2026, unos cuatro meses de retraso. Por eso se usó el último periodo completo disponible: del 24 de mayo al 23 de julio de 2026 (61 días). Corresponde al final de la primera temporada de lluvias y al «veranillo», así que llovió poco.

**Hora de las observaciones.** El campo `fechaobservacion` del IDEAM viene en **UTC**, no en hora local. En las 12 estaciones el mínimo de temperatura aparece a las 10–11 y el máximo a las 18–19, que corresponden a las 05–06 y 13–14 hora de Colombia. Se convirtió a hora local (UTC−5). Después de la conversión, el ciclo diario medio tiene el mínimo a las 5:00 (26,4 °C) y el máximo a las 14:00 (34,3 °C). El script vuelve a comprobarlo en cada corrida.

**Control de calidad.**
- Se eliminaron registros duplicados: 4.302 de temperatura, 4.302 de humedad, 10.350 de lluvia y 8.604 de viento.
- Se aplicaron rangos físicos y una prueba de saltos frente a la mediana de ±2 h. Ningún dato quedó fuera por rango ni por salto.
- Temperatura, humedad y viento se promediaron en ventanas de ±30 min alrededor de cada hora. La lluvia se sumó en el intervalo (h−1, h], igual que el acumulado horario del modelo.
- Para los valores diarios (lluvia acumulada, máxima y mínima) se exigieron al menos 22 horas con dato.
- Se usaron las estaciones con al menos el 50 % de las horas del periodo.

**Estaciones utilizadas** (porcentaje de horas con dato):

| Código | Estación | Municipio | Lat. | Lon. | Elevación (m) | Temp. | Humedad | Lluvia | Viento |
|---|---|---|---|---|---|---|---|---|---|
| 0015075501 | Aeropuerto Puerto Bolívar | Uribia | 12,224 | −71,983 | 24 | 96 % | 93 % | 96 % | 94 % |
| 0015070080 | Kauraquimana | Uribia | 12,218 | −71,459 | 42 | 94 % | 91 % | 94 % | 93 % |
| 0015080070 | Sillamana | Uribia | 11,899 | −71,516 | 89 | 94 % | 91 % | 94 % | 93 % |
| 1507500207 | Ipichirrain | Uribia | 11,716 | −72,214 | 32 | 94 % | 91 % | 94 % | 93 % |
| 0015065180 | Aeropuerto Almirante Padilla | Riohacha | 11,528 | −72,918 | 14 | 96 % | 93 % | 96 % | 94 % |
| 0015035020 | Termoguajira | Dibulla | 11,252 | −73,411 | 4 | 96 % | 93 % | 96 % | 94 % |
| 0015065190 | Monguí | Riohacha | 11,227 | −72,821 | 62 | 95 % | 92 % | 95 % | 89 % |
| 0015065501 | La Mina Cerrejón | Albania | 11,138 | −72,616 | 100 | 96 % | 92 % | 96 % | — |
| 0015067020 | El Cercado | Fonseca | 10,908 | −73,008 | 341 | — | — | 95 % | — |
| 0015065040 | La Paulina | Fonseca | 10,898 | −72,828 | 168 | 94 % | 91 % | 94 % | 93 % |
| 0028010200 | El Hatico de los Indios | San Juan del Cesar | 10,860 | −73,114 | 486 | 58 % | 57 % | 61 % | 60 % |
| 0028015070 | Urumita | Urumita | 10,566 | −73,016 | 229 | 95 % | 92 % | 96 % | 94 % |

**Notas sobre las estaciones:**
- **Elevación:** viene del mismo modelo digital de terreno que usa el modelo de 1 km (Terrain Tiles de AWS), porque el IDEAM no la publica en estos conjuntos.
- **Cobertura de altura:** ninguna estación con datos en el periodo supera los 500 m.
- **El Hatico de los Indios:** aparece con dos códigos. El código 2801500078 dejó de reportar el 28 de mayo y no se usó.

## 2. Pronósticos evaluados

**Fuente de los pronósticos.** Se usó la [Previous Runs API de Open-Meteo](https://open-meteo.com/en/docs/previous-runs-api). Según su documentación, la variable `_previous_day1` es «el valor pronosticado 24 horas antes de la hora válida» y `_previous_day2` es el de 48 horas antes. Así se verifica lo que el modelo pronosticaba con 1 y 2 días de anticipación, no un análisis.

**Puntos y unidades.** Se pidió el punto exacto de cada estación, en hora local, con el viento en m/s.

| Modelo (`models=`) | Centro |
|---|---|
| `gfs_seamless` | NOAA/NCEP, EE. UU.: **lo que usa hoy el modelo de 1 km** |
| `ecmwf_ifs` | ECMWF IFS HRES, ≈ 9 km |
| `ecmwf_ifs025` | ECMWF IFS a 0,25° |
| `ecmwf_aifs025_single` | ECMWF AIFS (modelo de inteligencia artificial), 0,25° |
| `icon_seamless` | DWD, Alemania (ICON) |
| `meteofrance_seamless` | Météo-France (ARPEGE) |
| `ukmo_seamless` | UK Met Office |
| `gem_seamless` | Servicio Meteorológico de Canadá (GEM) |
| `best_match` | Selección automática de Open-Meteo. Para La Guajira resultó idéntica a `ecmwf_ifs`, por eso no se repite en las tablas |

**Medias multimodelo.** Promedio simple, por hora, de varios modelos:
- media de 5: GFS, ECMWF IFS, ICON, UKMO y ARPEGE;
- media de 4: ECMWF IFS, ICON, ARPEGE y GEM;
- media de 3: ECMWF IFS, ARPEGE y GEM.

**Persistencia.** Usar como pronóstico lo observado 24 h (o 48 h) antes. Es la referencia mínima: un pronóstico útil debe superarla.

**Variantes de reducción de escala.** Se evaluaron cuatro, para temperatura y humedad:

| Variante | Qué es |
|---|---|
| Sin reducción de escala | `&elevation=nan`. Open-Meteo devuelve el valor de la celda del modelo, con la altura media de la celda y sin ajustes (según su documentación) |
| Sin reducción + gradiente | Lo anterior, corregido hasta la altura de la estación con −6,5 °C/km para la temperatura y −1,8 °C/km para el punto de rocío. Es la corrección de `pipeline/downscale.py` |
| Open-Meteo por defecto | Open-Meteo ajusta el dato a la elevación de un modelo de terreno de 90 m y elige una celda de tierra cercana. Es lo que reciben los 725 puntos de nuestra malla de origen |
| Método de 1 km del proyecto | Réplica exacta de `pipeline/run.py`: 4 puntos vecinos de la malla de 0,1° (con la reducción por defecto de Open-Meteo), interpolación bilineal y corrección por altura hasta la elevación media de la celda de 1 km. Se calculó para GFS y ECMWF IFS |

**Cupo usado.** La verificación consumió unas 1.460 llamadas del cupo gratuito de Open-Meteo.

## 3. Método

Para cada variable, modelo, plazo (día 1 y día 2) y estación se calcularon:
- **Sesgo** (pronóstico − observación);
- **MAE** (error medio absoluto);
- **RMSE** (raíz del error cuadrático medio);
- **r** (correlación de Pearson);
- **n** (número de pares).

Las tablas de la sección 4 agrupan todas las estaciones. Las métricas de cada estación están en `data/validacion/metricas_por_estacion.csv`.

**Temperatura.** Se evaluaron los valores horarios y también la máxima y la mínima de cada día.

**Lluvia.** Se compararon los acumulados diarios (MAE y sesgo) y la ocurrencia de días con al menos 1 mm y al menos 10 mm. Para la ocurrencia se usaron cuatro índices:
- **POD:** probabilidad de detección;
- **FAR:** proporción de falsas alarmas;
- **ETS:** *equitable threat score*, donde 0 equivale al azar y 1 es perfecto;
- **sesgo de frecuencia:** días pronosticados sobre días observados, donde 1 es lo ideal.

**Prueba de corrección de sesgo** (sección 6):
- El sesgo de cada estación se estima con los primeros 30 días.
- Se calcula de dos formas: un valor constante, y un valor distinto para cada hora del día.
- La corrección se aplica a los 31 días siguientes y se mide el error en ese tramo.

## 4. Resultados

#### Temperatura horaria a 2 m

| Modelo | MAE día 1 (°C) | Sesgo día 1 | RMSE día 1 | r día 1 | MAE día 2 (°C) | n día 1 |
|---|---|---|---|---|---|---|
| Media de 4 (ECMWF, ICON, ARPEGE, GEM) | **0,88** | −0,30 | 1,20 | 0,94 | 0,90 | 14.738 |
| Media de 3 (ECMWF, ARPEGE, GEM) | **0,88** | −0,26 | 1,21 | 0,94 | 0,92 | 14.738 |
| Persistencia | **0,94** | +0,04 | 1,53 | 0,90 | 1,09 | 14.019 |
| ARPEGE (Météo-France) | **1,02** | −0,10 | 1,45 | 0,90 | 1,07 | 14.738 |
| Media de 5 (GFS, ECMWF, ICON, UKMO, ARPEGE) | **1,06** | −0,68 | 1,38 | 0,93 | 1,10 | 14.738 |
| GEM (Canadá) | **1,07** | +0,01 | 1,47 | 0,91 | 1,12 | 13.754 |
| ICON (DWD) | **1,14** | −0,44 | 1,56 | 0,90 | 1,13 | 14.738 |
| ECMWF IFS 9 km | **1,15** | −0,66 | 1,52 | 0,91 | 1,20 | 14.738 |
| ECMWF IFS 0,25° | **1,30** | −0,82 | 1,75 | 0,89 | 1,36 | 14.738 |
| UK Met Office | **1,43** | −0,77 | 1,88 | 0,88 | 1,42 | 13.372 |
| ECMWF AIFS (IA) 0,25° | **1,66** | −1,09 | 2,42 | 0,78 | 1,68 | 14.738 |
| **GFS (fuente actual)** | **1,78** | −1,43 | 2,25 | 0,89 | 1,91 | 14.738 |

#### Temperatura máxima diaria

| Modelo | MAE día 1 (°C) | Sesgo día 1 | RMSE día 1 | r día 1 | MAE día 2 (°C) | n día 1 |
|---|---|---|---|---|---|---|
| Media de 3 (ECMWF, ARPEGE, GEM) | **1,26** | −0,72 | 1,65 | 0,78 | 1,32 | 590 |
| Persistencia | **1,28** | +0,10 | 1,71 | 0,73 | 1,60 | 548 |
| Media de 4 (ECMWF, ICON, ARPEGE, GEM) | **1,31** | −0,96 | 1,73 | 0,79 | 1,32 | 590 |
| Media de 5 | **1,32** | −1,03 | 1,73 | 0,80 | 1,40 | 590 |
| GEM (Canadá) | **1,36** | +0,13 | 1,73 | 0,65 | 1,46 | 547 |
| **GFS (fuente actual)** | **1,40** | −0,52 | 1,82 | 0,77 | 1,54 | 590 |
| UK Met Office | **1,53** | −0,37 | 2,05 | 0,60 | 1,67 | 529 |
| ARPEGE (Météo-France) | **1,56** | −0,86 | 2,03 | 0,67 | 1,62 | 590 |
| ECMWF IFS 9 km | **1,62** | −0,92 | 2,06 | 0,68 | 1,68 | 590 |
| ICON (DWD) | **1,85** | −1,52 | 2,26 | 0,70 | 1,77 | 590 |
| ECMWF IFS 0,25° | **2,23** | −1,72 | 2,91 | 0,51 | 2,30 | 590 |
| ECMWF AIFS (IA) 0,25° | **2,64** | −2,28 | 3,62 | 0,38 | 2,65 | 590 |

**El GFS y la máxima del día.** En la máxima diaria el GFS queda en un lugar intermedio. Su sesgo es frío sobre todo de noche, y en la tarde es pequeño (−0,4 °C a las 14:00). En cambio, ECMWF e ICON subestiman la máxima en 0,9–1,5 °C.

#### Temperatura mínima diaria

| Modelo | MAE día 1 (°C) | Sesgo día 1 | RMSE día 1 | r día 1 | MAE día 2 (°C) | n día 1 |
|---|---|---|---|---|---|---|
| Persistencia | **0,59** | +0,02 | 0,79 | 0,84 | 0,68 | 548 |
| Media de 3 (ECMWF, ARPEGE, GEM) | **0,66** | +0,01 | 0,85 | 0,80 | 0,64 | 590 |
| Media de 4 (ECMWF, ICON, ARPEGE, GEM) | **0,66** | +0,08 | 0,87 | 0,79 | 0,64 | 590 |
| Media de 5 | **0,77** | −0,34 | 0,94 | 0,78 | 0,75 | 590 |
| GEM (Canadá) | **0,77** | −0,20 | 0,96 | 0,73 | 0,75 | 547 |
| ICON (DWD) | **0,81** | +0,20 | 1,14 | 0,63 | 0,83 | 590 |
| ECMWF IFS 9 km | **0,84** | −0,53 | 0,99 | 0,81 | 0,87 | 590 |
| ARPEGE (Météo-France) | **0,86** | +0,51 | 1,17 | 0,66 | 0,91 | 590 |
| ECMWF IFS 0,25° | **0,87** | −0,47 | 1,00 | 0,78 | 0,87 | 590 |
| ECMWF AIFS (IA) 0,25° | **1,06** | −0,12 | 1,49 | 0,60 | 1,06 | 590 |
| UK Met Office | **1,25** | −0,89 | 1,55 | 0,61 | 1,14 | 529 |
| **GFS (fuente actual)** | **1,62** | −1,57 | 1,95 | 0,67 | 1,65 | 590 |

#### Humedad relativa horaria

| Modelo | MAE día 1 (%) | Sesgo día 1 | RMSE día 1 | r día 1 | MAE día 2 (%) | n día 1 |
|---|---|---|---|---|---|---|
| Persistencia | **4,70** | −0,07 | 7,47 | 0,86 | 5,15 | 13.275 |
| Media de 4 (ECMWF, ICON, ARPEGE, GEM) | **5,05** | −2,00 | 7,29 | 0,87 | 5,25 | 14.266 |
| Media de 5 | **5,11** | −0,97 | 6,91 | 0,88 | 5,40 | 14.266 |
| Media de 3 (ECMWF, ARPEGE, GEM) | **5,36** | −2,33 | 7,51 | 0,87 | 5,57 | 14.266 |
| ICON (DWD) | **6,14** | −1,03 | 8,88 | 0,78 | 6,25 | 14.266 |
| ARPEGE (Météo-France) | **6,33** | −1,66 | 9,00 | 0,81 | 6,60 | 14.266 |
| ECMWF IFS 9 km | **6,46** | −0,15 | 8,36 | 0,84 | 6,76 | 14.266 |
| ECMWF IFS 0,25° | **6,68** | +0,54 | 8,65 | 0,82 | 6,97 | 14.266 |
| ECMWF AIFS (IA) 0,25° | **6,69** | −0,52 | 8,82 | 0,79 | 6,75 | 14.266 |
| UK Met Office | **7,02** | −2,02 | 9,30 | 0,83 | 7,32 | 12.419 |
| GEM (Canadá) | **7,64** | −5,17 | 10,26 | 0,83 | 7,53 | 14.266 |
| **GFS (fuente actual)** | **7,85** | −0,21 | 10,07 | 0,80 | 8,25 | 14.266 |

#### Velocidad del viento horaria

ARPEGE no entregó viento en la Previous Runs API para estos puntos, así que no aparece en esta tabla.

| Modelo | MAE día 1 (m/s) | Sesgo día 1 | RMSE día 1 | r día 1 | MAE día 2 (m/s) | n día 1 |
|---|---|---|---|---|---|---|
| Persistencia | **0,78** | +0,02 | 1,08 | 0,91 | 0,84 | 12.304 |
| ICON (DWD) | **1,39** | +0,98 | 1,80 | 0,83 | 1,39 | 13.152 |
| Media de 5 | **1,82** | +1,70 | 2,31 | 0,85 | 1,77 | 13.152 |
| ECMWF IFS 9 km | **1,86** | +1,72 | 2,25 | 0,89 | 1,78 | 13.152 |
| ECMWF AIFS (IA) 0,25° | **1,88** | +1,58 | 2,40 | 0,85 | 1,87 | 13.152 |
| Media de 4 (ECMWF, ICON, ARPEGE, GEM) | **1,90** | +1,79 | 2,30 | 0,86 | 1,85 | 13.152 |
| ECMWF IFS 0,25° | **1,93** | +1,72 | 2,39 | 0,84 | 1,85 | 13.152 |
| UK Met Office | **1,96** | +1,73 | 2,74 | 0,70 | 2,05 | 13.152 |
| Media de 3 (ECMWF, ARPEGE, GEM) | **2,28** | +2,19 | 2,69 | 0,86 | 2,23 | 13.152 |
| **GFS (fuente actual)** | **2,66** | +2,34 | 3,44 | 0,78 | 2,60 | 13.152 |
| GEM (Canadá) | **2,81** | +2,67 | 3,34 | 0,78 | 2,79 | 13.152 |

#### Lluvia diaria (día 1)

| Modelo | MAE (mm) | Sesgo (mm) | ETS ≥ 1 mm | POD ≥ 1 mm | FAR ≥ 1 mm | Sesgo de frecuencia ≥ 1 mm | ETS ≥ 10 mm | POD ≥ 10 mm | FAR ≥ 10 mm |
|---|---|---|---|---|---|---|---|---|---|
| UK Met Office | 1,01 | +0,58 | **0,24** | 0,76 | 0,70 | 2,52 | 0,07 | 0,29 | 0,90 |
| Persistencia | 1,71 | −0,01 | **0,24** | 0,43 | 0,56 | 0,98 | 0,13 | 0,25 | 0,75 |
| ARPEGE (Météo-France) | 1,92 | +0,31 | **0,23** | 0,76 | 0,70 | 2,57 | 0,04 | 0,17 | 0,92 |
| GEM (Canadá) | 2,33 | +0,82 | **0,17** | 0,59 | 0,74 | 2,33 | 0,11 | 0,42 | 0,85 |
| ICON (DWD) | 1,94 | +0,42 | **0,16** | 0,69 | 0,77 | 3,00 | 0,10 | 0,33 | 0,85 |
| Media de 4 | 2,03 | +0,61 | **0,15** | 0,83 | 0,78 | 3,86 | 0,10 | 0,33 | 0,85 |
| Media de 3 | 2,10 | +0,67 | **0,15** | 0,83 | 0,79 | 3,90 | 0,07 | 0,25 | 0,89 |
| Media de 5 | 2,15 | +0,73 | **0,15** | 0,93 | 0,79 | 4,50 | 0,06 | 0,25 | 0,90 |
| **GFS (fuente actual)** | 3,15 | +1,66 | **0,11** | 0,81 | 0,83 | 4,69 | 0,04 | 0,25 | 0,93 |
| ECMWF IFS 9 km | 2,18 | +0,88 | **0,11** | 0,95 | 0,83 | 5,76 | 0,12 | 0,42 | 0,84 |
| ECMWF IFS 0,25° | 2,44 | +1,32 | **0,10** | 0,98 | 0,84 | 6,29 | 0,13 | 0,58 | 0,84 |
| ECMWF AIFS (IA) 0,25° | 2,48 | +1,22 | **0,08** | 0,98 | 0,86 | 7,05 | 0,14 | 0,58 | 0,83 |

**Tamaño de la muestra.** Solo hubo 42 días-estación con al menos 1 mm, de 649, y 12 con al menos 10 mm. Con tan pocos casos, las diferencias en lluvia no son concluyentes.

#### Sesgo medio de temperatura por hora del día (°C, día 1)

| Modelo | 0 h | 3 h | 6 h | 9 h | 12 h | 14 h | 15 h | 18 h | 21 h |
|---|---|---|---|---|---|---|---|---|---|
| **GFS (fuente actual)** | −1,9 | −1,6 | −1,4 | −0,9 | −0,7 | −0,4 | −0,8 | −2,2 | −2,2 |
| ECMWF IFS 9 km | −0,7 | −0,7 | −0,5 | −0,1 | −0,3 | −1,1 | −1,3 | −1,1 | −0,6 |
| ARPEGE (Météo-France) | +0,1 | +0,3 | +0,4 | −0,3 | −0,4 | −0,5 | −0,4 | −0,2 | −0,1 |
| GEM (Canadá) | −0,5 | −0,3 | −0,1 | +0,4 | +0,4 | +0,4 | +0,4 | +0,2 | −0,5 |
| Media de 4 (ECMWF, ICON, ARPEGE, GEM) | −0,3 | −0,1 | −0,0 | −0,3 | −0,3 | −0,6 | −0,7 | −0,4 | −0,3 |

**Por qué funciona la media.** Los modelos tienen errores en sentidos opuestos según la hora; por ejemplo, GEM es cálido en la tarde y ECMWF es frío. Al promediarlos, los errores se compensan.

**Errores por estación (GFS frente a la media de 4).** MAE y sesgo de la temperatura horaria, día 1:

| Estación | GFS (fuente actual) | Media de 4 |
|---|---|---|
| La Paulina (Fonseca) | 3,27 / −3,1 | 1,29 / −1,1 |
| La Mina Cerrejón (Albania) | 2,42 / −2,1 | 0,71 / −0,4 |
| El Hatico de los Indios (San Juan del Cesar) | 2,36 / −2,2 | 1,36 / −1,0 |
| Urumita | 2,14 / −1,7 | 1,22 / +0,3 |
| Aeropuerto Almirante Padilla (Riohacha) | 1,81 / −1,2 | 0,76 / +0,0 |
| Aeropuerto Puerto Bolívar (Uribia) | 0,91 / −0,5 | 0,69 / −0,6 |

La media de 4 mejora todas las estaciones. Los mayores errores, con cualquier fuente, están en el valle del sur (Fonseca, San Juan del Cesar y Urumita).

## 5. ¿Ayuda la corrección por altura?

Temperatura horaria, día 1 (MAE / sesgo, °C):

| Modelo | Sin reducción de escala | Sin reducción + −6,5 °C/km | Open-Meteo por defecto | Método de 1 km del proyecto |
|---|---|---|---|---|
| **GFS (fuente actual)** | 2,41 / −2,24 | 2,02 / −1,77 | 1,78 / −1,43 | 1,80 / −1,51 |
| ECMWF IFS 9 km | 1,47 / −1,07 | 1,21 / −0,67 | 1,15 / −0,66 | 1,16 / −0,71 |

Humedad relativa horaria, día 1 (MAE / sesgo, %):

| Modelo | Sin reducción de escala | Sin reducción + rocío −1,8 °C/km | Open-Meteo por defecto | Método de 1 km del proyecto |
|---|---|---|---|---|
| **GFS (fuente actual)** | 7,6 / +1,9 | 7,5 / +0,5 | 7,8 / −0,2 | 7,7 / −0,0 |
| ECMWF IFS 9 km | 6,4 / +0,2 | 6,2 / −1,0 | 6,5 / −0,2 | 6,3 / −0,3 |

**Interpretación:**

1. **El gradiente de −6,5 °C/km funciona** donde la celda del modelo es más alta que la estación. En el GFS:

   | Estación | Diferencia de altura (celda − estación) | MAE sin corrección | MAE con corrección |
   |---|---|---|---|
   | La Paulina | 239 m | 4,66 °C | 3,22 °C |
   | Urumita | 223 m | 3,26 °C | 2,10 °C |
   | El Hatico | 187 m | 3,29 °C | 2,18 °C |
   | Monguí | 117 m | 2,04 °C | 1,57 °C |

   En conjunto, el MAE del GFS baja de 2,41 a 2,02 °C, y el del ECMWF de 1,47 a 1,21 °C.
2. **En la costa el problema es otro.** El GFS asigna a Termoguajira, Riohacha y Puerto Bolívar una celda de mar (altura 0 m), que tiene un ciclo diario amortiguado. El gradiente no lo corrige. Lo corrige la reducción por defecto de Open-Meteo, que elige una celda de tierra: en Puerto Bolívar el MAE baja de 2,52 a 0,91 °C. Nuestra malla de origen ya recibe los datos así, de modo que el modelo de 1 km no tiene este problema.
3. **El paso final a 1 km del proyecto no cambia el resultado en estas estaciones.** Comparado con Open-Meteo por defecto, la diferencia es de 0,0 a 0,1 °C en temperatura y de 0,1 a 0,2 % en humedad. Es lo esperable, porque todas están por debajo de 500 m y a menos de 1 km del punto que usa Open-Meteo. **Donde el método de 1 km debería marcar la diferencia es en la Sierra Nevada y la Serranía del Perijá, y ahí no hay estaciones del IDEAM con datos.** Esa parte del método queda sin verificar.
4. **La humedad** apenas cambia con la corrección, como era de esperar en tierras bajas.

## 6. Corrección de sesgo con las estaciones

El sesgo de cada estación se estima con los primeros 30 días y se aplica a los 31 siguientes (día 1):

| Modelo | Temperatura: MAE sin corregir (°C) | Sesgo constante | Sesgo por hora | Humedad: MAE sin corregir (%) | Sesgo constante | Sesgo por hora |
|---|---|---|---|---|---|---|
| Media de 4 (ECMWF, ICON, ARPEGE, GEM) | 0,83 | 0,70 | **0,58** | 4,9 | 3,8 | **3,1** |
| Media de 3 (ECMWF, ARPEGE, GEM) | 0,84 | 0,74 | **0,59** | 5,3 | 4,1 | **3,2** |
| Media de 5 | 1,03 | 0,68 | **0,62** | 4,8 | 4,0 | **3,1** |
| ECMWF AIFS (IA) 0,25° | 1,64 | 0,89 | **0,66** | 6,8 | 4,6 | **3,7** |
| ECMWF IFS 9 km | 1,04 | 0,88 | **0,67** | 6,2 | 5,2 | **3,9** |
| ECMWF IFS 0,25° | 1,26 | 0,95 | **0,69** | 6,6 | 5,5 | **4,0** |
| ARPEGE (Météo-France) | 0,96 | 0,84 | **0,72** | 5,9 | 4,2 | **3,5** |
| GEM (Canadá) | 1,03 | 0,96 | **0,73** | 7,4 | 5,2 | **4,1** |
| ICON (DWD) | 1,12 | 0,89 | **0,75** | 5,9 | 4,7 | **4,0** |
| UK Met Office | 1,45 | 0,97 | **0,85** | 6,8 | 6,0 | **4,6** |
| **GFS (fuente actual)** | 1,77 | 1,13 | **0,93** | 7,6 | 6,8 | **4,9** |

**Qué muestra la prueba:**
- Con un sesgo distinto para cada hora del día, todos los modelos quedan por debajo de la persistencia, que tiene un MAE de 0,94 °C.
- La media de 4 con esa corrección llega a 0,58 °C en temperatura y 3,1 % en humedad, menos de un tercio del error actual del GFS.
- Es la base de una corrección estadística tipo MOS (*Model Output Statistics*), la que usan los servicios meteorológicos nacionales.

## 7. Limitaciones

1. **Periodo corto y de una sola temporada.** Fueron 61 días, de mayo a julio, y llovió poco. Los resultados de lluvia no son concluyentes (42 días-estación con lluvia). Hay que repetir la verificación en la temporada de lluvias de septiembre a noviembre, cuando el IDEAM publique esos datos.
2. **Retraso de los datos.** En datos.gov.co, los datos del IDEAM para La Guajira van con unos 4 meses de retraso. Eso impide verificar las últimas semanas y complica una corrección de sesgo en tiempo real.
3. **Representatividad.**
   - Son 11 estaciones con temperatura, todas por debajo de 500 m, y 6 de ellas en la costa o la Alta Guajira.
   - No hay estaciones en la Sierra Nevada ni en el Perijá.
   - Los errores agrupados pesan más donde hay más estaciones, en el norte y la costa.
4. **Datos crudos del IDEAM.** Los conjuntos de datos.gov.co son observaciones automáticas sin la validación final del IDEAM. El control de calidad aplicado es básico:
   - Se encontraron muchos registros duplicados.
   - La estación del aeropuerto de Riohacha tiene dos sensores por variable (convencional y GPRS), que se promediaron.
5. **Viento.** El IDEAM no informa la altura ni la exposición del anemómetro, mientras que los modelos dan el viento a 10 m. Parte del sesgo positivo de todos los modelos (+1 a +2,7 m/s) puede venir de ahí. Hay que confirmar con el IDEAM la altura de los sensores.
6. **Selección de las medias multimodelo.** Las medias de 4 y de 3 modelos se definieron después de ver los resultados individuales, así que su ventaja puede estar algo sobrestimada. La media de 5 se definió antes y también supera ampliamente al GFS: 1,06 frente a 1,78 °C. Para confirmar la elección hay que verificar en otro periodo.
7. **Procesamiento de Open-Meteo.** Se evaluaron los modelos tal como los entrega Open-Meteo, con su interpolación, su elección de celda y su ajuste por altura. Un modelo descargado directamente de su centro de origen podría dar resultados algo distintos.
8. **Prueba de corrección de sesgo.** La prueba se hizo dentro de la misma temporada. Con cambios de estación la ganancia real puede ser menor, así que el sesgo debe recalcularse al menos por temporada.

## 8. Recomendaciones

1. **Cambiar la fuente del modelo de 1 km.**
   - Dejar el GFS solo y usar la media de ECMWF IFS 9 km, ICON, ARPEGE y GEM. Se pueden pedir los cuatro en una sola consulta a Open-Meteo con la misma reducción de escala.
   - **Mejora esperada** frente a hoy:

     | Variable | Hoy (GFS) | Media de 4 |
     |---|---|---|
     | Temperatura (MAE) | 1,8 °C | ≈ 0,9 °C |
     | Temperatura mínima (MAE) | 1,6 °C | ≈ 0,7 °C |
     | Humedad relativa (MAE) | 7,8 % | ≈ 5,1 % |
     | Sesgo frío del valle del sur | −3,1 °C | −1,1 °C |
     | Sesgo frío de la noche | −2 °C | ≈ −0,3 °C |

   - **Costo en cupo:** cuatro modelos multiplican por cuatro las llamadas. La malla de origen de 725 puntos pasaría de unas 800 a unas 3.200 llamadas por corrida. Hay que elegir una de estas opciones:
     - bajar a 2 corridas por día;
     - usar una malla de origen de 0,15°, suficiente para modelos de 9 a 15 km;
     - contratar un plan de Open-Meteo.
   - **Sobre NOMADS:** NOMADS solo distribuye el GFS, que es el modelo menos exacto en esta verificación. Si más adelante se quiere descargar de las fuentes primarias, ECMWF, DWD (ICON), Météo-France (ARPEGE) y el Servicio Meteorológico de Canadá (GEM) publican datos abiertos, pero eso implica procesar archivos GRIB2.
2. **Añadir corrección de sesgo con estaciones** (punto 4 de los pendientes).
   - Calcular un sesgo por estación, mes y hora del día con los datos históricos del IDEAM.
   - Extenderlo a la malla de 1 km con una interpolación que tenga en cuenta la altura y la distancia a la costa.
   - Ganancia esperada en temperatura: de 0,9 a ≈ 0,6 °C.
   - Para hacerlo en tiempo real hace falta un acceso más oportuno a los datos del IDEAM (convenio o servicio DHIME).
3. **Mantener la corrección por altura** del método de 1 km. Funciona donde hay desnivel y no empeora nada en tierras bajas. Hay que buscar estaciones de montaña (IDEAM, Corpoguajira o redes privadas) para verificarla en la Sierra Nevada y el Perijá.
4. **Lluvia.**
   - Comunicarla como probabilidad o con rangos, y no como cantidades exactas.
   - Corregir el exceso de días con lluvia, por ejemplo con un umbral mínimo de 1 mm por día.
   - Reevaluar en la temporada de lluvias.
5. **Viento.** Confirmar con el IDEAM la altura de los anemómetros antes de corregir. ICON es el modelo con menor sesgo.
6. **Repetir la verificación** cada temporada con `pipeline/validacion/validar.py`, y publicar en la página un resumen del error comparado con la persistencia. Es la práctica de los servicios meteorológicos y da credibilidad científica al observatorio.

## 9. Reproducibilidad

**Comandos.** Desde la raíz del proyecto:

```
python pipeline/validacion/validar.py                  # últimos 61 días con datos del IDEAM
python pipeline/validacion/validar.py --dias 90
python pipeline/validacion/validar.py --fin 2026-07-23
```

**Requisitos.** Los mismos paquetes del modelo: `numpy` y `requests`, más el mosaico de elevación en `pipeline/cache/`.

**Duración y cupo.** Una corrida completa tarda unos 6 minutos y usa unas 1.400 llamadas del cupo de Open-Meteo, que es de 10.000 al día.

**Descargas intermedias.** Se guardan en `pipeline/validacion/cache/` y se borran al terminar, salvo que se use `--conservar-cache`.

**Archivos de salida** en `data/validacion/`:
- `resumen.json`: métricas agrupadas, ciclo diario, control de calidad y elevaciones;
- `metricas_por_estacion.csv`;
- `estaciones.csv`.

## Fuentes

- IDEAM, datos hidrometeorológicos en datos.gov.co:
  - [Temperatura Ambiente del Aire (`sbwg-7ju4`)](https://www.datos.gov.co/resource/sbwg-7ju4.json)
  - [Humedad del Aire (`uext-mhny`)](https://www.datos.gov.co/resource/uext-mhny.json)
  - [Precipitación (`s54a-sgyg`)](https://www.datos.gov.co/resource/s54a-sgyg.json)
  - [Velocidad del Viento (`sgfv-3yp8`)](https://www.datos.gov.co/resource/sgfv-3yp8.json)
- Open-Meteo:
  - [Previous Runs API](https://open-meteo.com/en/docs/previous-runs-api)
  - [Parámetro `elevation` y reducción de escala estadística](https://open-meteo.com/en/docs)
  - Licencia CC BY 4.0.
- [ECMWF: datos abiertos](https://www.ecmwf.int/en/forecasts/datasets/open-data)
- Wilks, D. S. (2019). *Statistical Methods in the Atmospheric Sciences*, 4.ª ed. Elsevier. Referencia para las métricas de verificación (MAE, RMSE, POD, FAR, ETS).
- Glahn, H. R. y Lowry, D. A. (1972). The use of Model Output Statistics (MOS) in objective weather forecasting. *Journal of Applied Meteorology*, 11, 1203–1211.
