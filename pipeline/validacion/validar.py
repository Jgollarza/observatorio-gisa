"""Verificación de pronósticos contra estaciones del IDEAM en La Guajira.

Compara los pronósticos de varios modelos globales (vía la Previous Runs API de
Open-Meteo, que guarda lo que cada modelo pronosticó 24 h y 48 h antes) con las
observaciones de las estaciones del IDEAM publicadas en datos.gov.co.

Responde dos preguntas:
1. ¿Qué modelo/fuente acierta más en La Guajira, por variable y plazo?
2. ¿La corrección por altura de nuestro modelo de 1 km mejora o empeora el dato?

Uso (desde la raíz del proyecto):
    python pipeline/validacion/validar.py                 # últimos 61 días con datos
    python pipeline/validacion/validar.py --dias 30
    python pipeline/validacion/validar.py --fin 2026-07-24

Salidas en data/validacion/:
    resumen.json                 métricas agregadas (todas las estaciones)
    metricas_por_estacion.csv    métricas por estación
    estaciones.csv               estaciones usadas
Las descargas intermedias se guardan en pipeline/validacion/cache/ y se borran
al terminar (use --conservar-cache para guardarlas).

Fuentes:
    IDEAM, datos.gov.co: Temperatura Ambiente del Aire (sbwg-7ju4), Humedad del
    Aire (uext-mhny), Precipitación (s54a-sgyg), Velocidad del Viento (sgfv-3yp8).
    Open-Meteo Previous Runs API: https://open-meteo.com/en/docs/previous-runs-api
"""
import argparse
import csv
import datetime as dt
import json
import shutil
import sys
import time
import warnings
from pathlib import Path

import numpy as np
import requests

HERE = Path(__file__).resolve().parent
PIPE = HERE.parent
sys.path.insert(0, str(PIPE))

import config  # noqa: E402
import grid  # noqa: E402
from indices import rh_from_dewpoint  # noqa: E402

# ---------------------------------------------------------------------------
# Configuración
# ---------------------------------------------------------------------------
OUT_DIR = config.ROOT / "data" / "validacion"
CACHE = HERE / "cache"

SOCRATA = "https://www.datos.gov.co/resource/{id}.json"
DEPARTAMENTO = "LA GUAJIRA"
DATASETS = {                        # variable -> conjunto del IDEAM en datos.gov.co
    "temp": "sbwg-7ju4",            # Temperatura Ambiente del Aire (°C, 2 m)
    "rh": "uext-mhny",              # Humedad del Aire (%)
    "precip": "s54a-sgyg",          # Precipitación (mm)
    "wind": "sgfv-3yp8",            # Velocidad del Viento (m/s)
}
# Rangos físicos aceptados en La Guajira (control de calidad)
QC_RANGE = {"temp": (5.0, 46.0), "rh": (5.0, 100.0), "precip": (0.0, 120.0), "wind": (0.0, 40.0)}
QC_SPIKE = {"temp": 8.0, "rh": 40.0, "wind": 15.0}   # salto máximo frente a la mediana de ±2 h
MIN_HOURS_DAY = 22                  # horas mínimas con dato para usar un día (acumulados, máx/mín)
# El IDEAM publica `fechaobservacion` en UTC: en todas las estaciones de La Guajira el
# mínimo de temperatura cae a las 10–11 y el máximo a las 18–19 (05–06 y 13–14 hora local).
# Se convierte a hora local de Colombia (UTC−5). El programa vuelve a comprobarlo en cada corrida.
OBS_UTC_OFFSET_H = -5

OPEN_METEO = "https://previous-runs-api.open-meteo.com/v1/forecast"
MODELS = [
    "gfs_seamless",          # NOAA GFS (lo que usa hoy el modelo de 1 km)
    "ecmwf_ifs",             # ECMWF IFS HRES ~9 km
    "ecmwf_ifs025",          # ECMWF IFS 0,25°
    "ecmwf_aifs025_single",  # ECMWF AIFS (inteligencia artificial) 0,25°
    "icon_seamless",         # DWD ICON
    "meteofrance_seamless",  # Météo-France ARPEGE
    "ukmo_seamless",         # UK Met Office
    "gem_seamless",          # Canadá GEM
    "best_match",            # selección automática de Open-Meteo
]
MODELS_REPLICA = ["gfs_seamless", "ecmwf_ifs"]   # se reproduce el método de 1 km completo
ENSEMBLES = {   # medias multimodelo que se evalúan (promedio simple, sin pesos)
    "media_multimodelo": ["gfs_seamless", "ecmwf_ifs", "icon_seamless", "ukmo_seamless", "meteofrance_seamless"],
    "media_sin_gfs": ["ecmwf_ifs", "icon_seamless", "meteofrance_seamless", "gem_seamless"],
    "media_ecmwf_mf_gem": ["ecmwf_ifs", "meteofrance_seamless", "gem_seamless"],
}
LEADS = [1, 2]                      # días de anticipación (24 h y 48 h)
BASE_VARS = ["temperature_2m", "relative_humidity_2m", "dew_point_2m", "precipitation", "wind_speed_10m"]
SLEEP = 8.0                         # segundos entre peticiones (límite por minuto de Open-Meteo)

CALLS = {"n": 0.0}                  # contador aproximado del cupo de Open-Meteo


def log(msg):
    print(f"[{dt.datetime.now():%H:%M:%S}] {msg}", flush=True)


# ---------------------------------------------------------------------------
# 1. Observaciones del IDEAM
# ---------------------------------------------------------------------------
def socrata(ds, params, timeout=300):
    for attempt in range(5):
        try:
            r = requests.get(SOCRATA.format(id=ds), params=params, timeout=timeout)
            if r.status_code == 200:
                return r.json()
            log(f"  datos.gov.co {r.status_code}: {r.text[:120]}")
        except requests.RequestException as e:
            log(f"  datos.gov.co error {type(e).__name__}")
        time.sleep(10 * (attempt + 1))
    raise RuntimeError(f"No se pudo consultar {ds}")


def last_obs_date(ds):
    rows = socrata(ds, {"$where": f"departamento='{DEPARTAMENTO}' AND fechaobservacion > '2025-01-01T00:00:00'",
                        "$select": "max(fechaobservacion) as fin"})
    return dt.date.fromisoformat(rows[0]["fin"][:10])


def fetch_obs(var, start, end):
    """Registros crudos del IDEAM entre start y end (fechas locales, inclusive)."""
    cache = CACHE / f"obs_{var}_{start}_{end}.json"
    if cache.exists():
        return json.loads(cache.read_text(encoding="utf-8"))
    ds = DATASETS[var]
    h0 = -OBS_UTC_OFFSET_H              # medianoche local = 05:00 UTC
    where = (f"departamento='{DEPARTAMENTO}' AND fechaobservacion >= '{start}T{h0 - 1:02d}:00:00' "
             f"AND fechaobservacion < '{end + dt.timedelta(days=1)}T{h0 + 1:02d}:00:00'")
    rows, off = [], 0
    while True:
        page = socrata(ds, {"$where": where, "$limit": 50000, "$offset": off, "$order": ":id",
                            "$select": "codigoestacion,nombreestacion,municipio,latitud,longitud,"
                                       "fechaobservacion,valorobservado,descripcionsensor,unidadmedida"})
        rows += page
        log(f"  {var}: {len(rows)} registros")
        if len(page) < 50000:
            break
        off += 50000
    CACHE.mkdir(parents=True, exist_ok=True)
    cache.write_text(json.dumps(rows), encoding="utf-8")
    return rows


def hourly_obs(var, rows, hours):
    """Agrega a valores horarios por estación con control de calidad.

    temp, rh, wind: promedio de los registros a ±30 min de la hora (las estaciones
    automáticas reportan cada 1–10 min; las convencionales, cada hora).
    precip: suma de los registros en (h-1, h], igual que el acumulado horario del modelo.
    hours: arreglo datetime64[h] (hora local). Devuelve {codigo: arreglo}, info.
    """
    lo, hi = QC_RANGE[var]
    t0 = hours[0]
    n = len(hours)
    acc, cnt, info, sensors = {}, {}, {}, {}
    seen = set()
    rejected = {"rango": 0, "duplicado": 0, "salto": 0}
    for r in rows:
        try:
            v = float(r["valorobservado"])
        except (KeyError, ValueError, TypeError):
            continue
        code = r["codigoestacion"]
        key = (code, r["fechaobservacion"], r.get("descripcionsensor"))
        if key in seen:
            rejected["duplicado"] += 1
            continue
        seen.add(key)
        if not (lo <= v <= hi):
            rejected["rango"] += 1
            continue
        ts = np.datetime64(r["fechaobservacion"][:16], "m") + np.timedelta64(OBS_UTC_OFFSET_H, "h")  # UTC -> local
        if var == "precip":   # (h-1, h] -> hora h
            k = int(np.ceil((ts - t0.astype("datetime64[m]")) / np.timedelta64(60, "m")))
        else:                 # hora más cercana
            k = int(np.round((ts - t0.astype("datetime64[m]")) / np.timedelta64(60, "m")))
        if not (0 <= k < n):
            continue
        if code not in acc:
            acc[code], cnt[code] = np.zeros(n), np.zeros(n)
            info[code] = {"codigo": code, "nombre": r["nombreestacion"].strip(), "municipio": r["municipio"],
                          "lat": float(r["latitud"]), "lon": float(r["longitud"])}
            sensors[code] = set()
        sensors[code].add(f'{r.get("descripcionsensor", "")} ({r.get("unidadmedida", "")})')
        acc[code][k] += v
        cnt[code][k] += 1
    out = {}
    for code in acc:
        with np.errstate(invalid="ignore", divide="ignore"):
            s = acc[code] if var == "precip" else acc[code] / cnt[code]
        s = np.where(cnt[code] > 0, s, np.nan)
        if var in QC_SPIKE:   # saltos: diferencia con la mediana de la ventana ±2 h
            pad = np.pad(s, 2, constant_values=np.nan)
            win = np.stack([pad[i:i + n] for i in range(5)])
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                med = np.nanmedian(win, axis=0)
            bad = np.abs(s - med) > QC_SPIKE[var]
            rejected["salto"] += int(np.nansum(bad))
            s = np.where(bad, np.nan, s)
        out[code] = s
        info[code]["sensores"] = sorted(sensors[code])
        info[code]["horas_con_dato"] = int(np.sum(~np.isnan(s)))
    return out, info, rejected


# ---------------------------------------------------------------------------
# 2. Pronósticos (Open-Meteo Previous Runs API)
# ---------------------------------------------------------------------------
def om_weight(n_loc, n_vars, n_days):
    """Llamadas que cuenta Open-Meteo: >10 variables o >14 días cuentan como varias."""
    return n_loc * max(1.0, n_vars / 10.0) * max(1.0, n_days / 14.0)


def open_meteo(lats, lons, model, variables, start, end, elevation=None):
    cache = CACHE / f"om_{model}_{'nan' if elevation else 'dem'}_{len(lats)}_{len(variables)}_{start}_{end}.json"
    if cache.exists():   # se reutiliza solo si corresponde a los mismos puntos
        res = json.loads(cache.read_text(encoding="utf-8"))
        if len(res) == len(lats) and all(abs(r["latitude"] - la) < 0.3 and abs(r["longitude"] - lo) < 0.3
                                         for r, la, lo in zip(res, lats, lons)):
            return res
    params = {
        "latitude": ",".join(f"{v:.5f}" for v in lats),
        "longitude": ",".join(f"{v:.5f}" for v in lons),
        "hourly": ",".join(variables), "models": model, "timezone": config.TIMEZONE,
        "start_date": str(start), "end_date": str(end), "wind_speed_unit": "ms",
    }
    if elevation is not None:
        params["elevation"] = ",".join([elevation] * len(lats))
    for attempt in range(6):
        try:
            r = requests.get(OPEN_METEO, params=params, timeout=180)
            if r.status_code == 200:
                res = r.json()
                res = res if isinstance(res, list) else [res]
                CALLS["n"] += om_weight(len(lats), len(variables), (end - start).days + 1)
                CACHE.mkdir(parents=True, exist_ok=True)
                cache.write_text(json.dumps(res), encoding="utf-8")
                time.sleep(SLEEP)
                return res
            if r.status_code == 429:
                log("  Open-Meteo 429: esperando 65 s")
                time.sleep(65)
                continue
            log(f"  Open-Meteo {r.status_code}: {r.text[:200]}")
            return None
        except requests.RequestException as e:
            log(f"  Open-Meteo error {type(e).__name__}")
            time.sleep(15)
    return None


def lead_vars(bases):
    return [f"{b}_previous_day{d}" for b in bases for d in LEADS]


def to_array(h, key, n):
    a = np.array([np.nan if x is None else x for x in h.get(key, [None] * n)], dtype=float)
    return a[:n] if len(a) >= n else np.pad(a, (0, n - len(a)), constant_values=np.nan)


# ---------------------------------------------------------------------------
# 3. Métricas
# ---------------------------------------------------------------------------
def cont_metrics(f, o):
    m = ~(np.isnan(f) | np.isnan(o))
    n = int(m.sum())
    if n < 24:
        return {"n": n}
    e = f[m] - o[m]
    r = float(np.corrcoef(f[m], o[m])[0, 1]) if np.std(f[m]) > 0 and np.std(o[m]) > 0 else None
    return {"n": n, "sesgo": round(float(e.mean()), 3), "mae": round(float(np.abs(e).mean()), 3),
            "rmse": round(float(np.sqrt((e ** 2).mean())), 3), "r": None if r is None else round(r, 3)}


def cat_metrics(f, o, thr):
    m = ~(np.isnan(f) | np.isnan(o))
    fy, oy = f[m] >= thr, o[m] >= thr
    a = int(np.sum(fy & oy)); b = int(np.sum(fy & ~oy)); c = int(np.sum(~fy & oy)); d = int(np.sum(~fy & ~oy))
    n = a + b + c + d
    out = {"n": n, "aciertos": a, "falsas_alarmas": b, "fallos": c, "negativos_correctos": d}
    if n == 0:
        return out
    ar = (a + b) * (a + c) / n
    out["pod"] = round(a / (a + c), 3) if a + c else None
    out["far"] = round(b / (a + b), 3) if a + b else None
    out["csi"] = round(a / (a + b + c), 3) if a + b + c else None
    out["ets"] = round((a - ar) / (a + b + c - ar), 3) if (a + b + c - ar) else None
    out["sesgo_frecuencia"] = round((a + b) / (a + c), 3) if a + c else None
    return out


def daily(x, how, n_days):
    """Agrega una serie horaria (hora local 00–23) a diaria si hay MIN_HOURS_DAY horas con dato."""
    x = x[: n_days * 24].reshape(n_days, 24)
    ok = np.sum(~np.isnan(x), axis=1) >= MIN_HOURS_DAY
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        v = {"sum": np.nansum, "max": np.nanmax, "min": np.nanmin}[how](x, axis=1)
    return np.where(ok, v, np.nan)


def pooled(fdict, odict, codes, fn=cont_metrics, **kw):
    f = np.concatenate([fdict[c] for c in codes])
    o = np.concatenate([odict[c] for c in codes])
    return fn(f, o, **kw)


def bias_correction_test(f, o, hours_of_day):
    """Corrección de sesgo simple: se estima en la primera mitad del periodo y se aplica
    a la segunda. Devuelve el MAE de la segunda mitad sin corregir, con sesgo constante y
    con sesgo por hora del día. Muestra cuánto se gana calibrando con estaciones (punto 4)."""
    n = len(f)
    half = n // 2
    tr, te = slice(0, half), slice(half, n)
    e_tr = f[tr] - o[tr]
    if np.sum(~np.isnan(e_tr)) < 48:
        return None
    b0 = np.nanmean(e_tr)
    bh = np.array([np.nanmean(e_tr[hours_of_day[tr] == h]) if np.any(~np.isnan(e_tr[hours_of_day[tr] == h])) else b0
                   for h in range(24)])
    ft, ot, hh = f[te], o[te], hours_of_day[te]
    m = ~(np.isnan(ft) | np.isnan(ot))
    if m.sum() < 24:
        return None
    return {"n_prueba": int(m.sum()),
            "mae_sin_corregir": float(np.abs(ft[m] - ot[m]).mean()),
            "mae_sesgo_constante": float(np.abs(ft[m] - b0 - ot[m]).mean()),
            "mae_sesgo_por_hora": float(np.abs(ft[m] - bh[hh[m]] - ot[m]).mean())}


# ---------------------------------------------------------------------------
# Programa principal
# ---------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dias", type=int, default=61, help="días del periodo de verificación")
    ap.add_argument("--fin", type=str, default=None, help="último día (AAAA-MM-DD); por defecto, el último con datos del IDEAM")
    ap.add_argument("--conservar-cache", action="store_true")
    args = ap.parse_args()

    t_start = time.time()
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # --- Periodo -----------------------------------------------------------
    end = dt.date.fromisoformat(args.fin) if args.fin else last_obs_date(DATASETS["temp"]) - dt.timedelta(days=1)
    start = end - dt.timedelta(days=args.dias - 1)
    n_days = args.dias
    hours = np.arange(np.datetime64(f"{start}T00", "h"), np.datetime64(f"{end + dt.timedelta(days=1)}T00", "h"))
    hod = (hours - hours.astype("datetime64[D]")).astype(int)
    log(f"Periodo {start} a {end} ({n_days} días, {len(hours)} horas, hora local)")

    # --- Observaciones -----------------------------------------------------
    OBS, INFO, QC = {}, {}, {}
    for var in DATASETS:
        rows = fetch_obs(var, start, end)
        OBS[var], info, QC[var] = hourly_obs(var, rows, hours)
        for code, i in info.items():
            INFO.setdefault(code, {k: i[k] for k in ("codigo", "nombre", "municipio", "lat", "lon")})
            INFO[code].setdefault("variables", {})[var] = {"horas": i["horas_con_dato"], "sensores": i["sensores"]}
        log(f"  {var}: {len(info)} estaciones; rechazados {QC[var]}")

    # Estaciones con al menos 50 % de horas de temperatura, humedad, lluvia o viento
    min_h = 0.5 * len(hours)
    codes_all = sorted(c for c in INFO if any(v["horas"] >= min_h for v in INFO[c]["variables"].values()))
    log(f"Estaciones utilizables: {len(codes_all)}")
    lats = np.array([INFO[c]["lat"] for c in codes_all])
    lons = np.array([INFO[c]["lon"] for c in codes_all])
    z_est = grid.terrain_elevation(lats, lons)                       # punto exacto
    z_cell = grid.terrain_elevation(lats, lons, cell=config.DST_RES)  # celda de 1 km
    for i, c in enumerate(codes_all):
        INFO[c]["elev_dem_m"] = round(float(z_est[i]), 1)
        INFO[c]["elev_celda_1km_m"] = round(float(z_cell[i]), 1)

    # Ciclo diario observado (para verificar que la hora del IDEAM es local)
    with np.errstate(all="ignore"):
        T = np.nanmean(np.stack([OBS["temp"][c] for c in OBS["temp"]]), axis=0)
    cyc = [float(np.nanmean(T[hod == h])) for h in range(24)]
    hour_tmax = int(np.nanargmax(cyc))
    hour_tmin = int(np.nanargmin(cyc))
    log(f"Ciclo diario observado (hora local): mínimo a las {hour_tmin}:00, máximo a las {hour_tmax}:00")
    if not (11 <= hour_tmax <= 16 and 3 <= hour_tmin <= 8):
        log("  ADVERTENCIA: el ciclo diario no es el esperado; revise la zona horaria del IDEAM (OBS_UTC_OFFSET_H)")

    # --- Pronósticos -------------------------------------------------------
    n = len(hours)
    FC = {}          # FC[(model, variante, var, lead)][code] = arreglo horario
    ELEV_MODEL = {}  # elevación de la celda del modelo (sin reducción de escala)
    ELEV_OM = {}

    def store(model, variant, res, bases):
        for k, loc in enumerate(res):
            h = loc["hourly"]
            for b in bases:
                for d in LEADS:
                    FC.setdefault((model, variant, b, d), {})[codes_all[k]] = to_array(h, f"{b}_previous_day{d}", n)

    for model in MODELS:
        log(f"Modelo {model}")
        res = open_meteo(lats, lons, model, lead_vars(BASE_VARS), start, end)
        if not res:
            log(f"  sin datos para {model}")
            continue
        store(model, "om_auto", res, BASE_VARS)
        ELEV_OM[model] = [loc.get("elevation") for loc in res]
        raw = open_meteo(lats, lons, model, lead_vars(["temperature_2m", "dew_point_2m"]), start, end, elevation="nan")
        if raw:
            store(model, "crudo", raw, ["temperature_2m", "dew_point_2m"])
            ELEV_MODEL[model] = np.array([loc.get("elevation", np.nan) for loc in raw], dtype=float)

    # Réplica del método de 1 km: 4 puntos vecinos de la malla de 0,1° con la reducción
    # de escala por defecto de Open-Meteo (como en fetch.py), interpolación bilineal y
    # corrección por altura hasta la elevación media de la celda de 1 km.
    src_lats, src_lons = grid.source_grid()
    corners, weights = grid.bilinear_weights(src_lats, src_lons, lats, lons)
    uniq = np.unique(np.concatenate(corners))
    nx = len(src_lons)
    p_lat, p_lon = src_lats[uniq // nx], src_lons[uniq % nx]
    pos = {int(u): i for i, u in enumerate(uniq)}
    loc_c = [np.array([pos[int(u)] for u in c]) for c in corners]
    rep_bases = ["temperature_2m", "dew_point_2m", "precipitation", "wind_speed_10m"]
    for model in MODELS_REPLICA:
        log(f"Réplica 1 km con {model} ({len(uniq)} puntos de malla)")
        res = open_meteo(p_lat, p_lon, model, lead_vars(rep_bases), start, end)
        if not res:
            continue
        z_src = np.array([loc.get("elevation", 0.0) for loc in res], dtype=float)
        dz = z_cell - grid.interp(z_src, loc_c, weights)
        for d in LEADS:
            F = {b: np.stack([to_array(loc["hourly"], f"{b}_previous_day{d}", n) for loc in res], axis=1) for b in rep_bases}
            t = grid.interp(F["temperature_2m"], loc_c, weights) + config.LAPSE_RATE * dz
            td = np.minimum(grid.interp(F["dew_point_2m"], loc_c, weights) + config.DEWPOINT_LAPSE * dz, t)
            rh = rh_from_dewpoint(t, td)
            for k, c in enumerate(codes_all):
                FC.setdefault((model, "replica_1km", "temperature_2m", d), {})[c] = t[:, k]
                FC.setdefault((model, "replica_1km", "relative_humidity_2m", d), {})[c] = rh[:, k]
                FC.setdefault((model, "replica_1km", "precipitation", d), {})[c] = np.maximum(grid.interp(F["precipitation"], loc_c, weights)[:, k], 0)
                FC.setdefault((model, "replica_1km", "wind_speed_10m", d), {})[c] = np.maximum(grid.interp(F["wind_speed_10m"], loc_c, weights)[:, k], 0)

    # Variante "crudo + gradiente": dato sin reducción de escala corregido con −6,5 °C/km
    for model, zm in ELEV_MODEL.items():
        dzs = z_est - zm
        for d in LEADS:
            for k, c in enumerate(codes_all):
                t0 = FC[(model, "crudo", "temperature_2m", d)][c]
                td0 = FC[(model, "crudo", "dew_point_2m", d)][c]
                t = t0 + config.LAPSE_RATE * dzs[k]
                td = np.minimum(td0 + config.DEWPOINT_LAPSE * dzs[k], t)
                FC.setdefault((model, "crudo_gradiente", "temperature_2m", d), {})[c] = t
                FC.setdefault((model, "crudo_gradiente", "relative_humidity_2m", d), {})[c] = rh_from_dewpoint(t, td)
                FC.setdefault((model, "crudo", "relative_humidity_2m", d), {})[c] = rh_from_dewpoint(t0, np.minimum(td0, t0))

    # Medias multimodelo (con la reducción de escala por defecto de Open-Meteo).
    # Si a un modelo le falta un dato, la media usa los demás.
    ens_used = {}
    for name, members in ENSEMBLES.items():
        ens = [m for m in members if (m, "om_auto", "temperature_2m", 1) in FC]
        ens_used[name] = ens
        for b in BASE_VARS:
            for d in LEADS:
                for c in codes_all:
                    stack = np.stack([FC[(m, "om_auto", b, d)][c] for m in ens])
                    with warnings.catch_warnings():
                        warnings.simplefilter("ignore")
                        FC.setdefault((name, "om_auto", b, d), {})[c] = np.nanmean(stack, axis=0)

    # Persistencia: el valor observado 24 h / 48 h antes
    VARMAP = {"temp": "temperature_2m", "rh": "relative_humidity_2m", "precip": "precipitation", "wind": "wind_speed_10m"}
    for var, b in VARMAP.items():
        for d in LEADS:
            FC[("persistencia", "obs", b, d)] = {c: np.concatenate([np.full(24 * d, np.nan), OBS[var][c][:-24 * d]]) for c in OBS[var]}

    # --- Métricas ----------------------------------------------------------
    log("Calculando métricas")
    results, rows_csv = [], []
    for (model, variant, b, d), fdict in FC.items():
        var = {v: k for k, v in VARMAP.items()}.get(b)
        if var is None:
            continue
        codes = [c for c in codes_all if c in OBS[var] and c in fdict and INFO[c]["variables"].get(var, {}).get("horas", 0) >= min_h]
        if not codes:
            continue
        entry = {"variable": var, "modelo": model, "variante": variant, "plazo_dias": d, "estaciones": len(codes)}
        if var == "precip":
            fd = {c: daily(fdict[c], "sum", n_days) for c in codes}
            od = {c: daily(OBS[var][c], "sum", n_days) for c in codes}
            entry["diaria"] = pooled(fd, od, codes)
            entry["umbral_1mm"] = pooled(fd, od, codes, cat_metrics, thr=1.0)
            entry["umbral_10mm"] = pooled(fd, od, codes, cat_metrics, thr=10.0)
            per = {c: cont_metrics(fd[c], od[c]) for c in codes}
        else:
            entry["horaria"] = pooled(fdict, OBS[var], codes)
            per = {c: cont_metrics(fdict[c], OBS[var][c]) for c in codes}
            if var == "temp":
                for how, name in (("max", "tmax"), ("min", "tmin")):
                    fd = {c: daily(fdict[c], how, n_days) for c in codes}
                    od = {c: daily(OBS[var][c], how, n_days) for c in codes}
                    entry[name] = pooled(fd, od, codes)
            if var in ("temp", "rh") and model != "persistencia":
                bc = [bias_correction_test(fdict[c], OBS[var][c], hod) for c in codes]
                bc = [x for x in bc if x]
                if bc:
                    w = np.array([x["n_prueba"] for x in bc], dtype=float)
                    entry["correccion_sesgo"] = {k: round(float(np.average([x[k] for x in bc], weights=w)), 3)
                                                 for k in ("mae_sin_corregir", "mae_sesgo_constante", "mae_sesgo_por_hora")}
                # Sesgo medio por hora del día (todas las estaciones)
                e = np.stack([fdict[c] - OBS[var][c] for c in codes])
                with np.errstate(all="ignore"):
                    entry["sesgo_por_hora"] = [None if np.isnan(v) else round(float(v), 2)
                                               for v in (np.nanmean(e[:, hod == h]) for h in range(24))]
        results.append(entry)
        for c, mtr in per.items():
            rows_csv.append({"variable": var, "modelo": model, "variante": variant, "plazo_dias": d,
                             "codigo": c, "estacion": INFO[c]["nombre"], **mtr})

    # --- Salidas -----------------------------------------------------------
    stations = []
    for c in codes_all:
        i = INFO[c]
        stations.append({"codigo": c, "nombre": i["nombre"], "municipio": i["municipio"], "lat": i["lat"], "lon": i["lon"],
                         "elev_dem_m": i["elev_dem_m"], "elev_celda_1km_m": i["elev_celda_1km_m"],
                         **{f"horas_{v}": i["variables"].get(v, {}).get("horas", 0) for v in DATASETS},
                         "sensores": "; ".join(s for v in i["variables"].values() for s in v["sensores"])})
    with open(OUT_DIR / "estaciones.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=list(stations[0].keys()))
        w.writeheader(); w.writerows(stations)
    keys = ["variable", "modelo", "variante", "plazo_dias", "codigo", "estacion", "n", "sesgo", "mae", "rmse", "r"]
    with open(OUT_DIR / "metricas_por_estacion.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=keys, extrasaction="ignore")
        w.writeheader(); w.writerows(rows_csv)

    resumen = {
        "generado": dt.datetime.now().isoformat(timespec="minutes"),
        "periodo": {"inicio": str(start), "fin": str(end), "dias": n_days, "zona_horaria": config.TIMEZONE},
        "fuentes": {"observaciones": {v: f"https://www.datos.gov.co/resource/{d}.json" for v, d in DATASETS.items()},
                    "pronosticos": OPEN_METEO},
        "control_calidad": {"rangos": QC_RANGE, "saltos": QC_SPIKE, "rechazados": QC, "min_horas_dia": MIN_HOURS_DAY},
        "hora_max_temperatura_observada": hour_tmax, "hora_min_temperatura_observada": hour_tmin,
        "nota_hora_ideam": "fechaobservacion del IDEAM viene en UTC; se convirtió a hora local (UTC-5)",
        "ciclo_diario_observado_temp": [round(v, 2) for v in cyc],
        "estaciones": stations,
        "elevacion_modelo_m": {m: [None if np.isnan(z) else round(float(z)) for z in ELEV_MODEL[m]] for m in ELEV_MODEL},
        "elevacion_open_meteo_dem_m": ELEV_OM,
        "modelos": MODELS, "medias_multimodelo": ens_used,
        "llamadas_open_meteo_aprox": round(CALLS["n"]),
        "resultados": results,
        "duracion_s": round(time.time() - t_start),
    }
    (OUT_DIR / "resumen.json").write_text(json.dumps(resumen, ensure_ascii=False, indent=1), encoding="utf-8")
    log(f"Listo: {len(results)} combinaciones, ~{round(CALLS['n'])} llamadas a Open-Meteo. Resultados en {OUT_DIR}")

    if not args.conservar_cache:
        shutil.rmtree(CACHE, ignore_errors=True)


if __name__ == "__main__":
    main()
