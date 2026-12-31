"""Configuración del modelo meteorológico automático de La Guajira.

Todo lo que el grupo GISA puede querer ajustar está en este archivo:
zona, resolución, municipios, variables y horizonte del pronóstico.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "data" / "model"            # salida que lee la página web
CACHE_DIR = ROOT / "pipeline" / "cache"      # elevaciones y estado del FWI (no son datos crudos)
GUAJIRA_GEOJSON = ROOT / "assets" / "geo" / "guajira.geojson"

TIMEZONE = "America/Bogota"

# ---------------------------------------------------------------------------
# Mallas
# ---------------------------------------------------------------------------
# Malla de origen: puntos donde se consultan los modelos globales vía Open-Meteo.
# 0.15° ≈ 16 km (17 × 20 = 340 puntos). Con 4 modelos son unas 1.700 llamadas por corrida, lo que
# permite 4 corridas al día dentro del cupo gratuito (10.000). Antes era 0.10° (725 puntos, 2 corridas/día).
# Los modelos tienen 9–25 km de resolución nativa; el detalle de 1 km lo da la corrección por relieve.
SRC_RES = 0.15
# Caja que cubre todo el departamento con margen para la interpolación (múltiplos de SRC_RES).
BBOX = {"lat_min": 10.20, "lat_max": 12.60, "lon_min": -73.80, "lon_max": -70.95}

# Malla de destino (reducción de escala estadística): 0.009° ≈ 1 km.
# Es la resolución acordada con el director (Heli A. Arregocés) en la reunión del 2 nov 2026,
# frente a los ~10–25 km de los modelos globales.
DST_RES = 0.009

# ---------------------------------------------------------------------------
# Horizonte
# ---------------------------------------------------------------------------
FORECAST_DAYS = 3        # días de pronóstico
PAST_DAYS = 7            # días previos (sirven para arrancar el FWI cuando no hay estado guardado)
MAP_HOURS = 48           # horas de pronóstico que se guardan como mapas (desde la hora actual)

# Modelos de Open-Meteo. Desde el 2026-11-23 se usa la MEDIA MULTIMODELO de los cuatro
# modelos que mejor verificaron contra 12 estaciones del IDEAM en La Guajira (ver VALIDACION.md):
# con 1 día de anticipación el error medio de la temperatura bajó de 1,78 °C (GFS solo) a 0,88 °C,
# y el de la humedad de 7,8 % a 5,1 %.
MODELS = [
    "ecmwf_ifs",              # ECMWF IFS HRES ≈ 9 km (Europa)
    "icon_seamless",          # DWD ICON (Alemania)
    "meteofrance_seamless",   # Météo-France ARPEGE
    "gem_seamless",           # Servicio Meteorológico de Canadá, GEM
]
# Ninguno de los cuatro publica índice UV en Open-Meteo: el UV se toma del GFS de NOAA, cuya
# resolución nativa es 0,25°, así que se descarga en una malla de 0,2° y se interpola.
UV_MODEL = "gfs_seamless"
UV_RES = 0.20
# Si la descarga multimodelo falla, se usa el GFS solo (fuente anterior) para no dejar la página sin datos.
FALLBACK_MODEL = "gfs_seamless"
MODEL_LABELS = {
    "ecmwf_ifs": "ECMWF IFS 9 km", "icon_seamless": "DWD ICON", "meteofrance_seamless": "Météo-France ARPEGE",
    "gem_seamless": "GEM (Canadá)", "gfs_seamless": "NOAA GFS",
}

# Gradiente térmico vertical para corregir la temperatura por altura (°C por metro).
LAPSE_RATE = -0.0065
# Gradiente del punto de rocío (°C por metro), aproximación para aire no saturado.
DEWPOINT_LAPSE = -0.0018
# Aumento del índice UV con la altura (fracción por metro): ≈ 7 % por cada 1000 m (OMS).
UV_ALTITUDE_GAIN = 0.00007

# ---------------------------------------------------------------------------
# Cabeceras municipales: coordenadas oficiales del DANE (DIVIPOLA, datos.gov.co, conjunto gdxc-w37w),
# consultadas el 2026-11-22. "dane" es el código DIVIPOLA del municipio.
MUNICIPIOS = [
    {"id": "riohacha",        "name": "Riohacha",           "lat": 11.5286, "lon": -72.9118, "dane": "44001"},
    {"id": "albania",         "name": "Albania",            "lat": 11.1516, "lon": -72.6123, "dane": "44035"},
    {"id": "barrancas",       "name": "Barrancas",          "lat": 10.9587, "lon": -72.7936, "dane": "44078"},
    {"id": "dibulla",         "name": "Dibulla",            "lat": 11.2715, "lon": -73.3076, "dane": "44090"},
    {"id": "distraccion",     "name": "Distracción",        "lat": 10.8984, "lon": -72.8874, "dane": "44098"},
    {"id": "el-molino",       "name": "El Molino",          "lat": 10.6535, "lon": -72.9267, "dane": "44110"},
    {"id": "fonseca",         "name": "Fonseca",            "lat": 10.8867, "lon": -72.8463, "dane": "44279"},
    {"id": "hatonuevo",       "name": "Hatonuevo",          "lat": 11.0689, "lon": -72.7590, "dane": "44378"},
    {"id": "la-jagua",        "name": "La Jagua del Pilar",  "lat": 10.5119, "lon": -73.0726, "dane": "44420"},
    {"id": "maicao",          "name": "Maicao",             "lat": 11.3785, "lon": -72.2427, "dane": "44430"},
    {"id": "manaure",         "name": "Manaure",            "lat": 11.7738, "lon": -72.4387, "dane": "44560"},
    {"id": "san-juan",        "name": "San Juan del Cesar", "lat": 10.7695, "lon": -73.0006, "dane": "44650"},
    {"id": "uribia",          "name": "Uribia",             "lat": 11.7119, "lon": -72.2659, "dane": "44847"},
    {"id": "urumita",         "name": "Urumita",            "lat": 10.5602, "lon": -73.0125, "dane": "44855"},
    {"id": "villanueva",      "name": "Villanueva",         "lat": 10.6088, "lon": -72.9776, "dane": "44874"},
]

# Variables horarias que se piden a Open-Meteo
HOURLY_VARS = [
    "temperature_2m", "relative_humidity_2m", "dew_point_2m",
    "wind_speed_10m", "wind_direction_10m", "wind_gusts_10m",
    "precipitation", "pressure_msl", "shortwave_radiation",
    "uv_index", "cloud_cover",
]
