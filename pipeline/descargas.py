"""Archivos de descarga (CSV) con los resultados de cada corrida, en data/descargas/.

Formato: UTF-8 con BOM (se abre bien en Excel), separador coma, punto decimal, hora local
de Colombia (UTC−5). Se escriben en una carpeta temporal y luego reemplazan a los anteriores,
para que la página nunca vea archivos a medio escribir.
"""
import csv
import gzip
import io
import json
import shutil

import numpy as np

import config

# (clave en las series, encabezado en español con unidad, decimales)
COLS = [
    ("temp", "temperatura_c", 1), ("rh", "humedad_relativa_pct", 0), ("wind", "viento_ms", 1),
    ("wind_dir", "direccion_viento_grados", 0), ("gusts", "rafagas_ms", 1), ("precip", "precipitacion_mm", 1),
    ("pressure", "presion_hpa", 1), ("radiation", "radiacion_wm2", 0), ("cloud", "nubosidad_pct", 0),
    ("uv", "indice_uv", 1), ("uv_time", "exposicion_sol_min_fototipo3", 0), ("heat_index", "indice_calor_c", 1),
    ("humidex", "humidex", 1), ("thom", "indice_thom_c", 1),
]
GRID_VARS = [("temp", "temperatura_c", 1), ("rh", "humedad_relativa_pct", 0), ("wind", "viento_ms", 1),
             ("wind_dir", "direccion_viento_grados", 0), ("precip", "precipitacion_mm", 1),
             ("pressure", "presion_hpa", 1), ("radiation", "radiacion_wm2", 0), ("uv", "indice_uv", 1),
             ("heat_index", "indice_calor_c", 1), ("humidex", "humidex", 1), ("thom", "indice_thom_c", 1)]
GRID_STEP_H = 3   # la malla se publica cada 3 horas para que el archivo no pase de ~15 MB


def _fmt(v, d):
    return "" if v is None or not np.isfinite(v) else f"{v:.{d}f}"


def _write_csv(path, header, rows, gz=False):
    if gz:
        buf = io.StringIO()
        w = csv.writer(buf, lineterminator="\n")
        w.writerow(header)
        w.writerows(rows)
        with gzip.open(path, "wt", encoding="utf-8-sig", compresslevel=6) as f:
            f.write(buf.getvalue())
    else:
        with open(path, "w", encoding="utf-8-sig", newline="") as f:
            w = csv.writer(f, lineterminator="\n")
            w.writerow(header)
            w.writerows(rows)


def write_all(mun_out, mun_times, alerts, F, map_times, tg, z_fine, generated, model_label):
    out_dir = config.ROOT / "data" / "descargas"
    tmp = config.ROOT / "data" / "_descargas_tmp"
    if tmp.exists():
        shutil.rmtree(tmp)
    tmp.mkdir(parents=True)
    files = []

    # 1. Municipios, hora a hora
    times = [str(t).replace("T", " ") for t in mun_times]
    rows = []
    for m in mun_out:
        s = m["series"]
        for i, t in enumerate(times):
            rows.append([m["name"], m.get("dane", ""), m["lat"], m["lon"], m["elevation"], t] +
                        [_fmt(s[k][i], d) for k, _, d in COLS])
    _write_csv(tmp / "municipios_horario.csv",
               ["municipio", "codigo_dane", "latitud", "longitud", "elevacion_m", "fecha_hora_local"] + [h for _, h, _ in COLS], rows)
    files.append(("municipios_horario.csv", len(rows), "Pronóstico hora a hora por municipio", "Hourly forecast by municipality",
                  "Cabeceras de los 15 municipios, desde 24 h antes de la corrida hasta 3 días adelante: variables meteorológicas e índices.",
                  "Town centres of the 15 municipalities, from 24 h before the run to 3 days ahead: weather variables and indices."))

    # 2. Municipios, resumen diario
    days = sorted({t[:10] for t in times})
    t_days = np.array([t[:10] for t in times])
    rows = []
    for m in mun_out:
        s = {k: np.asarray(v, dtype=float) for k, v in m["series"].items()}
        for d in days:
            k = t_days == d
            if k.sum() < 24:      # solo días completos
                continue
            fw = m.get("fwi", {}).get(d, {})
            rows.append([m["name"], m.get("dane", ""), d,
                         _fmt(s["temp"][k].max(), 1), _fmt(s["temp"][k].min(), 1), _fmt(s["rh"][k].min(), 0),
                         _fmt(s["rh"][k].max(), 0), _fmt(s["precip"][k].sum(), 1), _fmt(s["wind"][k].max(), 1),
                         _fmt(s["gusts"][k].max(), 1), _fmt(s["uv"][k].max(), 1), _fmt(s["heat_index"][k].max(), 1),
                         _fmt(s["humidex"][k].max(), 1), _fmt(s["thom"][k].max(), 1)] +
                        [_fmt(fw.get(x), 1) if fw else "" for x in ("fwi", "ffmc", "dmc", "dc", "isi", "bui")])
    _write_csv(tmp / "municipios_diario.csv",
               ["municipio", "codigo_dane", "fecha", "temp_max_c", "temp_min_c", "hr_min_pct", "hr_max_pct",
                "precipitacion_total_mm", "viento_max_ms", "rafaga_max_ms", "uv_max", "indice_calor_max_c",
                "humidex_max", "thom_max_c", "fwi", "ffmc", "dmc", "dc", "isi", "bui"], rows)
    files.append(("municipios_diario.csv", len(rows), "Resumen diario por municipio", "Daily summary by municipality",
                  "Máximas, mínimas, acumulados e índices de cada día completo, con el índice de incendios FWI y sus componentes.",
                  "Daily highs, lows, totals and indices for each full day, with the FWI fire index and its components."))

    # 3. Alertas
    rows = [[a["day"], a["level"], a["key"], a["title"], mu["name"], mu["value"], a["unit"], mu.get("hours") or ""]
            for a in alerts for mu in a["municipios"]]
    _write_csv(tmp / "alertas.csv", ["fecha", "nivel", "variable", "alerta", "municipio", "valor", "unidad", "horas"], rows)
    files.append(("alertas.csv", len(rows), "Alertas comunitarias", "Community alerts",
                  "Alertas de hoy, mañana y pasado mañana por municipio (nivel 1 aviso, 2 alerta, 3 peligro).",
                  "Alerts for today, tomorrow and the day after by municipality (level 1 advisory, 2 warning, 3 danger)."))

    # 4. Malla de 1 km, cada 3 horas
    steps = list(range(0, len(map_times), GRID_STEP_H))
    lat, lon = tg["lat"], tg["lon"]
    rows = []
    for k in steps:
        t = str(map_times[k]).replace("T", " ")
        cols = [np.round(F[v][k], d) for v, _, d in GRID_VARS]
        for i in range(len(lat)):
            rows.append([t, f"{lat[i]:.4f}", f"{lon[i]:.4f}", int(round(z_fine[i]))] + [_fmt(c[i], d) for c, (_, _, d) in zip(cols, GRID_VARS)])
    _write_csv(tmp / "malla_1km.csv.gz",
               ["fecha_hora_local", "latitud", "longitud", "elevacion_m"] + [h for _, h, _ in GRID_VARS], rows, gz=True)
    files.append(("malla_1km.csv.gz", len(rows), "Malla de 1 km (cada 3 horas)", "1 km grid (every 3 hours)",
                  f"Las {len(lat):,} celdas de 1 km de La Guajira para las próximas 48 h, cada {GRID_STEP_H} h. Archivo comprimido (gzip).".replace(",", "."),
                  f"All {len(lat):,} 1 km cells in La Guajira for the next 48 h, every {GRID_STEP_H} h. Compressed file (gzip)."))

    index = {
        "generated": generated,
        "modelo": model_label,
        "licencia": "CC BY 4.0 (datos Open-Meteo/ECMWF/DWD/Météo-France/ECCC/NOAA); productos GISA-Uniguajira",
        "licencia_en": "CC BY 4.0 (data from Open-Meteo/ECMWF/DWD/Météo-France/ECCC/NOAA); GISA-Uniguajira products",
        "formato": "CSV UTF-8 con BOM, separador coma, punto decimal, hora local de Colombia (UTC−5)",
        "files": [{"file": f, "titulo_es": te, "titulo_en": tn, "descripcion_es": de, "descripcion_en": dn,
                   "bytes": (tmp / f).stat().st_size, "filas": n} for f, n, te, tn, de, dn in files],
    }
    (tmp / "indice.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    if out_dir.exists():
        shutil.rmtree(out_dir)
    tmp.rename(out_dir)
    return index
