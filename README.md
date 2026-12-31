# Observatorio Atmosférico de La Guajira

Pronóstico del tiempo a 1 km, alertas comunitarias, índices de confort y calidad del aire para el departamento de La Guajira (Colombia).

Proyecto académico del **Grupo de Investigación GISA** de la Universidad de La Guajira.
Director: Dr. Heli Alfonso Arregocés Reinoso. Colaborador: Roberto Rojano Alvarado.

## Contenido

- **Modelo de 1 km.** Media de cuatro modelos globales y regionales (ECMWF IFS, DWD ICON, Météo-France ARPEGE y GEM), reducida a una malla de 21.483 celdas de 1 km con corrección por altura. Se actualiza 4 veces al día. Método: [`METODOLOGIA.md`](METODOLOGIA.md). Verificación contra estaciones del IDEAM: [`VALIDACION.md`](VALIDACION.md).
- **Alertas comunitarias** por calor, radiación UV, Humidex, índice de Thom, incendios (FWI), lluvia y ráfagas.
- **Pronóstico por municipio**, resumen diario automático y descargas en CSV.
- **Noticias**, artículo semanal de Ciencia y Academia y publicaciones del grupo.
- Español, inglés y wayuunaiki; modo claro y oscuro.

## Administración

Ver [`ADMINISTRACION.md`](ADMINISTRACION.md). El modelo y su operación están documentados en [`pipeline/README.md`](pipeline/README.md).

## Ver el sitio en un computador

Desde la carpeta del repositorio:

```
python -m http.server 8000
```

y abrir `http://localhost:8000/`.

## Fuentes y licencia

Datos meteorológicos de [Open-Meteo](https://open-meteo.com) (CC BY 4.0), a partir de ECMWF, DWD, Météo-France, ECCC y NOAA. Límites y relieve: DANE, OpenStreetMap y AWS Terrain Tiles. Íconos meteorológicos: Meteocons (MIT). Los productos derivados se publican con licencia CC BY 4.0, citando al Grupo GISA, Universidad de La Guajira.
