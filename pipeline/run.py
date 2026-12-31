"""Corrida completa del modelo meteorológico automático de La Guajira.

Uso:  python pipeline/run.py

Produce en data/model/latest/:
  meta.json        definición de la malla, tiempos, variables y rangos
  fields/<var>.png mapas horarios cuantizados a 1 byte por celda (PNG gris, pasos apilados
                   en vertical, norte arriba; 255 = fuera del departamento)
  municipios.json  series horarias y resúmenes diarios de los 15 municipios
  alertas.json     alertas comunitarias generadas por umbrales
  resumenes.json   explicaciones automáticas de cada mapa (resumenes_en.json en inglés)
  resumen_diario.json  resumen de hoy y mañana en español e inglés
y en data/descargas/ los CSV de descarga con su indice.json.
"""
import json
import os
import shutil
import sys
import time
from datetime import datetime, timedelta, timezone

import numpy as np

import config
import explain
import explain_en
import fetch
import grid
import indices as ix
from downscale import Downscaler

COL_TZ = timezone(timedelta(hours=-5))  # Colombia no tiene horario de verano

# Variables de mapa: clave, nombre, unidad, decimales para mostrar, escala de color
MAP_VARS = [
    ("temp", "Temperatura a 2 m", "°C", 1, "temp"),
    ("rh", "Humedad relativa a 2 m", "%", 0, "rh"),
    ("wind", "Viento a 10 m", "m/s", 1, "wind"),
    ("wind_dir", "Dirección del viento", "°", 0, None),
    ("precip", "Precipitación horaria", "mm", 1, "precip"),
    ("precip_acc", "Precipitación acumulada", "mm", 1, "precip_acc"),
    ("pressure", "Presión a nivel del mar", "hPa", 1, "pressure"),
    ("radiation", "Radiación solar en superficie", "W/m²", 0, "radiation"),
    ("uv", "Índice UV", "", 1, "uv"),
    ("uv_time", "Tiempo máximo de exposición al sol (fototipo III)", "min", 0, "uv_time"),
    ("heat_index", "Índice de calor", "°C", 1, "heat_index"),
    ("humidex", "Humidex", "", 1, "humidex"),
    ("thom", "Disconfort térmico de Thom", "°C", 1, "thom"),
]


def log(msg):
    print(f"[{datetime.now(COL_TZ):%H:%M:%S}] {msg}", flush=True)


def quantize(a):
    """Comprime a 1 byte por valor con el rango real de la corrida (255 = sin dato)."""
    a = np.asarray(a, dtype=float)
    vmin = float(np.nanmin(a))
    vmax = float(np.nanmax(a))
    if vmax - vmin < 1e-6:
        vmax = vmin + 1.0
    q = np.round((a - vmin) / (vmax - vmin) * 254.0)
    q = np.where(np.isfinite(q), q, 255).astype(np.uint8)
    return q, vmin, vmax


def save_png(q, tg, path):
    """Guarda los pasos de tiempo apilados en vertical como PNG en escala de grises.

    Cada paso es una imagen nx × ny con el norte arriba; 255 = fuera de La Guajira o sin dato.
    """
    from PIL import Image
    steps = q.shape[0]
    full = np.full((steps, tg["ny"] * tg["nx"]), 255, dtype=np.uint8)
    full[:, tg["idx"]] = q
    full = full.reshape(steps, tg["ny"], tg["nx"])[:, ::-1, :]
    Image.fromarray(full.reshape(steps * tg["ny"], tg["nx"]), mode="L").save(path, optimize=True)


def add_indices(f):
    f["heat_index"] = ix.heat_index(f["temp"], f["rh"])
    f["humidex"] = ix.humidex(f["temp"], f["dewpoint"])
    f["thom"] = ix.thom_discomfort(f["temp"], f["rh"])
    f["uv_time"] = ix.uv_exposure_minutes(f["uv"], "III")
    return f


def fwi_series(times, noon_fn, rain_fn, n_points, state_key):
    """FWI diario (al mediodía local) para todos los días disponibles.

    noon_fn(i) -> (temp, rh, wind_kmh) al mediodía del día i
    rain_fn(i) -> lluvia acumulada en las 24 h previas al mediodía del día i
    Usa el estado guardado de la corrida anterior si existe, para no reiniciar los códigos.
    """
    days = np.unique(times.astype("datetime64[D]"))
    noon_idx = []
    for d in days:
        k = np.flatnonzero(times == d + np.timedelta64(12, "h"))
        if len(k):
            noon_idx.append((d, int(k[0])))
    state_path = config.CACHE_DIR / f"fwi_state_{state_key}.npz"
    ffmc = np.full(n_points, ix.FWI_DEFAULTS["ffmc"])
    dmc = np.full(n_points, ix.FWI_DEFAULTS["dmc"])
    dc = np.full(n_points, ix.FWI_DEFAULTS["dc"])
    start = 1  # el primer día no tiene 24 h previas completas
    if state_path.exists():
        st = np.load(state_path)
        if st["ffmc"].shape[0] == n_points:
            saved_day = np.datetime64(str(st["day"]), "D")
            for i, (d, _) in enumerate(noon_idx):
                if d == saved_day:
                    ffmc, dmc, dc = st["ffmc"], st["dmc"], st["dc"]
                    start = i + 1
                    break
    out = {}
    today = np.datetime64(datetime.now(COL_TZ).date())
    save_state = None
    for i in range(start, len(noon_idx)):
        d, k = noon_idx[i]
        t, rh, wk = noon_fn(k)
        rain = rain_fn(k)
        month = int(str(d)[5:7])
        ffmc = ix.ffmc_step(t, rh, wk, rain, ffmc)
        dmc = ix.dmc_step(t, rh, rain, dmc, month)
        dc = ix.dc_step(t, rain, dc)
        isi = ix.isi_calc(ffmc, wk)
        bui = ix.bui_calc(dmc, dc)
        out[str(d)] = {"fwi": ix.fwi_calc(isi, bui), "ffmc": ffmc, "dmc": dmc, "dc": dc, "isi": isi, "bui": bui}
        if d == today - np.timedelta64(1, "D"):
            save_state = (d, ffmc.copy(), dmc.copy(), dc.copy())
    if save_state:
        d, a, b, c = save_state
        np.savez(state_path, day=str(d), ffmc=a, dmc=b, dc=c)
    return out


def model_label(sources):
    names = [config.MODEL_LABELS.get(m, m) for m in sources.get("models", [])]
    txt = ("Media multimodelo (" + ", ".join(names) + ")") if len(names) > 1 else (names[0] if names else "")
    if sources.get("uv"):
        txt += "; índice UV: " + config.MODEL_LABELS.get(sources["uv"], sources["uv"])
    if sources.get("fallback"):
        txt += " (respaldo: falló la descarga multimodelo)"
    return txt + ", vía Open-Meteo"


def download_ensemble(lat, lon):
    """Media de config.MODELS en la malla de origen + índice UV del GFS en malla gruesa.
    Si la descarga multimodelo falla, usa el GFS solo (fuente anterior)."""
    try:
        times, per_model, z_src = fetch.fetch_points(lat, lon, models=config.MODELS)
        data, used = fetch.ensemble_mean(per_model)
        models = [m for m in config.MODELS if any(m in u for u in used.values())]
        sources = {"models": models, "fallback": False}
        # Índice UV: ninguno de los cuatro modelos lo publica en Open-Meteo → GFS en malla de 0,2°
        b = config.BBOX
        ulats = np.arange(b["lat_min"], b["lat_max"] + 1e-9, config.UV_RES)
        ulons = np.arange(b["lon_min"], b["lon_max"] + 1e-9, config.UV_RES)
        ULON, ULAT = np.meshgrid(ulons, ulats)
        log(f"  índice UV: {config.UV_MODEL} en {ULAT.size} puntos de {config.UV_RES}°…")
        t_uv, uv, _ = fetch.fetch_points(ULAT.ravel(), ULON.ravel(), models=[config.UV_MODEL], variables=["uv_index"])
        uv = fetch.fill_gaps(uv[config.UV_MODEL]["uv_index"])
        corners, weights = grid.bilinear_weights(ulats, ulons, lat, lon)
        uv_src = grid.interp(uv, corners, weights)
        idx = {t: k for k, t in enumerate(t_uv)}
        data["uv_index"] = np.stack([uv_src[idx[t]] if t in idx else np.full(lat.size, np.nan) for t in times])
        sources["uv"] = config.UV_MODEL
        return times, data, z_src, sources
    except Exception as e:  # noqa: BLE001 — cualquier fallo de red o de formato
        log(f"  AVISO: falló la descarga multimodelo ({e!r}); se usa {config.FALLBACK_MODEL} solo.")
        times, per_model, z_src = fetch.fetch_points(lat, lon, models=[config.FALLBACK_MODEL])
        return times, per_model[config.FALLBACK_MODEL], z_src, {"models": [config.FALLBACK_MODEL], "fallback": True}


def main():
    t0 = time.time()
    config.CACHE_DIR.mkdir(parents=True, exist_ok=True)
    now = datetime.now(COL_TZ).replace(minute=0, second=0, microsecond=0, tzinfo=None)
    now64 = np.datetime64(now, "m")
    today = np.datetime64(now.date())

    # 1. Malla de origen y descarga del GFS
    slats, slons = grid.source_grid()
    SLON, SLAT = np.meshgrid(slons, slats)
    log(f"Descargando {len(config.MODELS)} modelos ({', '.join(config.MODELS)}) para {SLAT.size} puntos de {config.SRC_RES}°…")
    dev = config.CACHE_DIR / "dev_raw.npz"
    if os.environ.get("GISA_DEV") and dev.exists() and time.time() - dev.stat().st_mtime < 6 * 3600:
        z = np.load(dev)
        times, z_src = z["times"], z["z_src"]
        data = {k: z[k] for k in config.HOURLY_VARS}
        sources = json.loads(str(z["sources"])) if "sources" in z else {"models": config.MODELS}
        log("  (modo desarrollo: usando la descarga guardada)")
    else:
        times, data, z_src, sources = download_ensemble(SLAT.ravel(), SLON.ravel())
        if os.environ.get("GISA_DEV"):
            np.savez_compressed(dev, times=times, z_src=z_src, sources=json.dumps(sources), **data)
    for k in data:
        data[k] = fetch.fill_gaps(data[k])
    log(f"  {len(times)} horas, de {times[0]} a {times[-1]}")

    # 2. Malla fina y elevación
    tg = grid.target_grid()
    n = len(tg["idx"])
    log(f"Malla fina: {tg['nx']}×{tg['ny']} ({config.DST_RES}°), {n} celdas dentro de La Guajira")
    z_fine = grid.terrain_elevation(tg["lat"], tg["lon"], cell=config.DST_RES)
    mlat = np.array([m["lat"] for m in config.MUNICIPIOS])
    mlon = np.array([m["lon"] for m in config.MUNICIPIOS])
    z_mun = grid.terrain_elevation(mlat, mlon)
    log(f"  elevación: {z_fine.min():.0f} a {z_fine.max():.0f} m")

    c_f, w_f = grid.bilinear_weights(slats, slons, tg["lat"], tg["lon"])
    c_m, w_m = grid.bilinear_weights(slats, slons, mlat, mlon)
    ds_f = Downscaler(c_f, w_f, z_fine, z_src)
    ds_m = Downscaler(c_m, w_m, z_mun, z_src)

    # 3. Ventana de mapas: desde la hora actual
    i0 = int(np.searchsorted(times, now64))
    i1 = min(i0 + config.MAP_HOURS, len(times))
    win = {k: v[i0:i1] for k, v in data.items()}
    log(f"Reduciendo escala {i1 - i0} horas a 1 km…")
    F = add_indices(ds_f.all(win))
    F["precip_acc"] = np.cumsum(F["precip"], axis=0)
    map_times = times[i0:i1]

    # 4. FWI diario en la malla fina
    def noon_fine(k):
        sl = {kk: data[kk][k:k + 1] for kk in ("temperature_2m", "dew_point_2m", "wind_speed_10m", "wind_direction_10m")}
        t = ds_f.temperature(sl["temperature_2m"])
        rh, _ = ds_f.humidity(t, sl["dew_point_2m"])
        ws, _ = ds_f.wind(sl["wind_speed_10m"], sl["wind_direction_10m"])
        return t[0], rh[0], ws[0] * 3.6

    def rain_fine(k):
        acc = data["precipitation"][max(k - 23, 0):k + 1].sum(axis=0, keepdims=True)
        return np.maximum(ds_f.scalar(acc)[0], 0.0)

    log("Calculando FWI diario…")
    fwi_f = fwi_series(times, noon_fine, rain_fine, n, "malla")
    fwi_days = [d for d in sorted(fwi_f) if np.datetime64(d) >= today][:3]

    # 5. Municipios: series completas
    M = add_indices(ds_m.all(data))

    def noon_mun(k):
        return M["temp"][k], M["rh"][k], M["wind"][k] * 3.6

    def rain_mun(k):
        return M["precip"][max(k - 23, 0):k + 1].sum(axis=0)

    fwi_m = fwi_series(times, noon_mun, rain_mun, len(mlat), "municipios")

    # 6. Escritura de resultados (en carpeta temporal y luego se reemplaza "latest")
    tmp = config.OUT_DIR / "_tmp"
    if tmp.exists():
        shutil.rmtree(tmp)
    (tmp / "fields").mkdir(parents=True)

    variables = []
    for key, name, unit, dec, scale in MAP_VARS:
        q, vmin, vmax = quantize(F[key])
        save_png(q, tg, tmp / "fields" / f"{key}.png")
        variables.append({"key": key, "name": name, "unit": unit, "decimals": dec, "scale": scale,
                          "min": vmin, "max": vmax, "steps": int(q.shape[0]), "kind": "hourly"})
    fwi_stack = np.stack([fwi_f[d]["fwi"] for d in fwi_days]) if fwi_days else np.zeros((0, n))
    if len(fwi_days):
        q, vmin, vmax = quantize(fwi_stack)
        save_png(q, tg, tmp / "fields" / "fwi.png")
        variables.append({"key": "fwi", "name": "Índice meteorológico de incendios (FWI)", "unit": "", "decimals": 1,
                          "scale": "fwi", "min": vmin, "max": vmax, "steps": len(fwi_days), "kind": "daily",
                          "days": fwi_days})
    q, vmin, vmax = quantize(z_fine[None, :])
    save_png(q, tg, tmp / "fields" / "elev.png")
    variables.append({"key": "elev", "name": "Elevación del terreno", "unit": "m", "decimals": 0, "scale": "elev",
                      "min": vmin, "max": vmax, "steps": 1, "kind": "static"})

    meta = {
        "generated": datetime.now(COL_TZ).isoformat(timespec="minutes"),
        "model": model_label(sources),
        "sources": sources,
        "method": "Interpolación bilineal + corrección por elevación (DEM 90 m)",
        "grid": {"lon0": tg["lon0"], "lat0": tg["lat0"], "res": tg["res"], "nx": tg["nx"], "ny": tg["ny"], "cells": n},
        "format": "png-stack",
        "source_res": config.SRC_RES,
        "times": [str(t) for t in map_times],
        "variables": variables,
    }
    (tmp / "meta.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf8")

    # Municipios: desde 24 h antes de la hora actual hasta el final del pronóstico
    j0 = max(i0 - 24, 0)
    mun_out = []
    for i, m in enumerate(config.MUNICIPIOS):
        s = {k: np.round(M[k][j0:, i], 2).tolist() for k in
             ("temp", "rh", "wind", "wind_dir", "gusts", "precip", "pressure", "radiation", "uv", "uv_time",
              "heat_index", "humidex", "thom", "cloud")}
        fw = {d: {kk: round(float(v[kk][i]), 1) for kk in ("fwi", "ffmc", "dmc", "dc", "isi", "bui")}
              for d, v in fwi_m.items() if np.datetime64(d) >= today}
        mun_out.append({**m, "elevation": round(float(z_mun[i])), "series": s, "fwi": fw,
                        "summary": explain.clean(explain.municipio_summary(m["name"], {k: M[k][:, i] for k in M}, times, today)),
                        "summary_en": explain.clean(explain_en.municipio_summary(m["name"], {k: M[k][:, i] for k in M}, times, today))})
    (tmp / "municipios.json").write_text(json.dumps({
        "generated": meta["generated"], "times": [str(t) for t in times[j0:]], "now": str(now64),
        "municipios": mun_out}, ensure_ascii=False), encoding="utf8")

    # Resúmenes de mapas
    explain.ELEV = z_fine
    resum = {k: explain.clean(explain.map_summary(k, F, map_times, tg["lat"], tg["lon"], config.MUNICIPIOS, today))
             for k, *_ in MAP_VARS if k != "wind_dir"}
    if fwi_days:
        resum["fwi"] = explain.clean(explain.fwi_summary(fwi_stack, fwi_days, tg["lat"], tg["lon"], config.MUNICIPIOS))
    resum["elev"] = ("Relieve usado para corregir la temperatura, la humedad y el índice UV en cada celda de 1 km. "
                     "Al suroeste se levanta la Sierra Nevada de Santa Marta y al sureste la Serranía del Perijá; "
                     "la Alta Guajira es una llanura casi al nivel del mar.")
    (tmp / "resumenes.json").write_text(json.dumps(resum, ensure_ascii=False), encoding="utf8")
    resum_en = {k: explain.clean(explain_en.map_summary(k, F, map_times, tg["lat"], tg["lon"], config.MUNICIPIOS, today))
                for k, *_ in MAP_VARS if k != "wind_dir"}
    if fwi_days:
        resum_en["fwi"] = explain.clean(explain_en.fwi_summary(fwi_stack, fwi_days, tg["lat"], tg["lon"], config.MUNICIPIOS))
    resum_en["elev"] = explain_en.ELEV_TEXT
    (tmp / "resumenes_en.json").write_text(json.dumps(resum_en, ensure_ascii=False), encoding="utf8")

    # Alertas comunitarias
    import alerts
    al = alerts.build(mun_out, times[j0:], today)
    (tmp / "alertas.json").write_text(json.dumps({"generated": meta["generated"], "alertas": al},
                                                 ensure_ascii=False), encoding="utf8")

    # Resumen diario (hoy y mañana) en español e inglés, por reglas
    import resumen_diario
    rd = resumen_diario.build(mun_out, times[j0:], today, al, now64)
    (tmp / "resumen_diario.json").write_text(json.dumps({"generated": meta["generated"], **rd},
                                                        ensure_ascii=False), encoding="utf8")

    # Archivos de descarga (CSV) en data/descargas/
    import descargas
    descargas.write_all(mun_out, times[j0:], al, F, map_times, tg, z_fine, meta["generated"], meta["model"])

    latest = config.OUT_DIR / "latest"
    prev = config.OUT_DIR / "previous"
    if prev.exists():
        shutil.rmtree(prev)
    if latest.exists():
        latest.rename(prev)
    tmp.rename(latest)
    size = sum(p.stat().st_size for p in latest.rglob("*") if p.is_file()) / 1e6
    # Noticias del Formulario de Google (si está configurado); un fallo aquí no detiene el modelo
    try:
        import noticias
        noticias.main()
    except Exception as e:  # noqa: BLE001
        log(f"  AVISO: no se pudieron actualizar las noticias ({e!r})")
    log(f"Listo en {time.time() - t0:.0f} s. Resultados en {latest} ({size:.1f} MB), {len(al)} alertas.")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # noqa: BLE001
        log(f"ERROR: {e}")
        raise
        sys.exit(1)
