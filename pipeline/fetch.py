"""Descarga del pronóstico (vía Open-Meteo) para la malla de origen.

Se piden varios modelos en la misma consulta y se combinan en una media
multimodelo (ver config.MODELS y VALIDACION.md).

Los datos crudos no se guardan en disco: se procesan en memoria y solo se
escriben los productos finales (acuerdo de la reunión del 2 nov 2026 para
ahorrar espacio de almacenamiento).
"""
import time
import warnings

import numpy as np
import requests

import config

API = "https://api.open-meteo.com/v1/forecast"


def _get(params):
    for attempt in range(5):
        try:
            r = requests.get(API, params=params, timeout=90)
            if r.status_code == 429:
                time.sleep(20 * (attempt + 1))
                continue
            r.raise_for_status()
            return r.json()
        except requests.RequestException:
            if attempt == 4:
                raise
            time.sleep(5 * (attempt + 1))


def fetch_points(lats, lons, models=None, variables=None, chunk=100):
    """Descarga uno o varios modelos para una lista de puntos.

    Devuelve (times, data, elevation), con data[modelo][variable] = arreglo (n_tiempos, n_puntos).
    """
    models = list(models or [config.FALLBACK_MODEL])
    variables = list(variables or config.HOURLY_VARS)
    multi = len(models) > 1
    series = {m: {v: [] for v in variables} for m in models}
    elev = []
    times = None
    for i in range(0, len(lats), chunk):
        params = {
            "latitude": ",".join(f"{v:.4f}" for v in lats[i:i + chunk]),
            "longitude": ",".join(f"{v:.4f}" for v in lons[i:i + chunk]),
            "hourly": ",".join(variables),
            "models": ",".join(models),
            "timezone": config.TIMEZONE,
            "past_days": config.PAST_DAYS,
            "forecast_days": config.FORECAST_DAYS,
            "wind_speed_unit": "ms",
        }
        res = _get(params)
        res = res if isinstance(res, list) else [res]
        for loc in res:
            h = loc["hourly"]
            if times is None:
                times = np.array(h["time"], dtype="datetime64[m]")
            for m in models:
                for v in variables:
                    key = f"{v}_{m}" if multi else v
                    vals = h.get(key) or [None] * len(h["time"])
                    series[m][v].append(np.array([np.nan if x is None else x for x in vals], dtype=float))
            elev.append(loc.get("elevation", 0.0))
        time.sleep(0.3)
    data = {m: {v: np.stack(series[m][v], axis=1) for v in variables} for m in models}
    return times, data, np.array(elev, dtype=float)


def ensemble_mean(per_model):
    """Media multimodelo. La dirección del viento se promedia por componentes (u, v);
    la velocidad se promedia como escalar para no subestimarla."""
    models = list(per_model)
    variables = per_model[models[0]].keys()
    out, used = {}, {}
    for v in variables:
        stack = np.stack([per_model[m][v] for m in models])          # (modelos, t, puntos)
        used[v] = [m for k, m in enumerate(models) if np.isfinite(stack[k]).any()]
        with np.errstate(invalid="ignore"), warnings.catch_warnings():
            warnings.simplefilter("ignore", category=RuntimeWarning)   # columnas sin ningún modelo → NaN
            if v == "wind_direction_10m":
                rad = np.deg2rad(stack)
                u = np.nanmean(-np.sin(rad), axis=0)
                w = np.nanmean(-np.cos(rad), axis=0)
                out[v] = (np.rad2deg(np.arctan2(-u, -w)) + 360) % 360
            else:
                out[v] = np.nanmean(stack, axis=0)
    return out, used


def fill_gaps(a):
    """Rellena huecos (NaN) en el tiempo con el último valor válido y luego el siguiente."""
    a = a.copy()
    for t in range(1, a.shape[0]):
        m = np.isnan(a[t])
        a[t][m] = a[t - 1][m]
    for t in range(a.shape[0] - 2, -1, -1):
        m = np.isnan(a[t])
        a[t][m] = a[t + 1][m]
    return a
