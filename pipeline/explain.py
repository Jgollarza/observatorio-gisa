"""Explicaciones automáticas en lenguaje sencillo para cada mapa, gráfica y alerta.

Se generan con reglas a partir de los números del pronóstico (no con un modelo de
lenguaje), así que no inventan datos. Más adelante se pueden reemplazar o
complementar con un modelo de IA revisado por el grupo.
"""
import numpy as np

from indices import (FWI_CATS, HEAT_INDEX_CATS, HUMIDEX_CATS, THOM_CATS, UV_CATS, category)

DIRS = ["norte", "nor-noreste", "noreste", "este-noreste", "este", "este-sureste", "sureste", "sur-sureste",
        "sur", "sur-suroeste", "suroeste", "oeste-suroeste", "oeste", "oeste-noroeste", "noroeste", "nor-noroeste"]


def dir_name(deg):
    return DIRS[int(round((deg % 360) / 22.5)) % 16]


def hour_label(t):
    h = int(str(t)[11:13])
    return f"{h % 12 or 12}:00 {'a. m.' if h < 12 else 'p. m.'}"


def day_label(t, today):
    d = np.datetime64(str(t)[:10], "D")
    diff = int((d - today) / np.timedelta64(1, "D"))
    if diff == 0:
        return "hoy"
    if diff == 1:
        return "mañana"
    if diff == 2:
        return "pasado mañana"
    return str(d)


def nearest_name(lat, lon, municipios):
    d = [(m["lat"] - lat) ** 2 + (m["lon"] - lon) ** 2 for m in municipios]
    m = municipios[int(np.argmin(d))]
    return m["name"], np.sqrt(min(d)) * 111


ELEV = None  # elevación de cada celda; la asigna run.py


def where(lat, lon, municipios, i=None):
    name, km = nearest_name(lat, lon, municipios)
    if ELEV is not None and i is not None and ELEV[i] > 1200:
        # El valle de los ríos Ranchería y Cesar separa la Sierra Nevada (al oeste) del Perijá (al este)
        valley_lon = -73.10 + 0.667 * (lat - 10.5)
        sierra = "la Serranía del Perijá" if (lon > valley_lon and lat < 11.3) else "la Sierra Nevada de Santa Marta"
        alt = f"{int(round(ELEV[i])):,}".replace(",", ".")
        return f"en {sierra} ({alt} m, cerca de {name})"
    if km < 8:
        return f"en {name}"
    return f"cerca de {name}"


def clean(text):
    """Quita dobles puntos que aparecen después de «a. m.» o «p. m.»."""
    return text.replace("m..", "m.").replace("..", ".").replace(") (", ", ")


def map_summary(key, fields, times, lat, lon, municipios, today):
    """Texto para el mapa de una variable en las próximas 24 horas."""
    f = fields[key][:24]
    if f.size == 0:
        return ""
    tmax, imax = np.unravel_index(np.nanargmax(f), f.shape)
    tmin, imin = np.unravel_index(np.nanargmin(f), f.shape)
    vmax, vmin = f[tmax, imax], f[tmin, imin]
    wmax, wmin = where(lat[imax], lon[imax], municipios, imax), where(lat[imin], lon[imin], municipios, imin)
    when_max = f"{day_label(times[tmax], today)} a las {hour_label(times[tmax])}"
    when_min = f"{day_label(times[tmin], today)} a las {hour_label(times[tmin])}"

    if key == "temp":
        return (f"En las próximas 24 horas la temperatura más alta del departamento será de {vmax:.0f} °C {wmax}, "
                f"{when_max}. La más baja, {vmin:.0f} °C, se espera {wmin} ({when_min}). La altura enfría el aire "
                f"unos 6,5 °C por cada kilómetro; en la costa y la Alta Guajira las noches siguen cálidas.")
    if key == "rh":
        return (f"La humedad relativa variará entre {vmin:.0f} % y {vmax:.0f} %. El valor más bajo se espera "
                f"{wmin} ({when_min}) y el más alto {wmax} ({when_max}). En la costa la humedad sube de noche y baja "
                f"al mediodía, cuando más calienta el sol.")
    if key == "wind":
        dirs = fields["wind_dir"][:24]
        mean_dir = np.rad2deg(np.arctan2(np.nanmean(np.sin(np.deg2rad(dirs))), np.nanmean(np.cos(np.deg2rad(dirs)))))
        return (f"Predomina el viento del {dir_name(mean_dir)}. La velocidad máxima será de {vmax:.1f} m/s "
                f"({vmax * 3.6:.0f} km/h) {wmax}, {when_max}. En la Alta y Media Guajira los alisios soplan con más fuerza.")
    if key == "precip_acc":
        acc = fields["precip_acc"]
        idx = min(23, acc.shape[0] - 1)
        total = acc[idx]
        wet = np.mean(total >= 1.0) * 100
        if np.nanmax(total) < 1:
            return "No se espera lluvia significativa en el departamento en las próximas 24 horas (menos de 1 mm)."
        i = int(np.nanargmax(total))
        return (f"En las próximas 24 horas lloverá 1 mm o más en el {wet:.0f} % del territorio. "
                f"El mayor acumulado, {total[i]:.0f} mm, se espera {where(lat[i], lon[i], municipios, i)}.")
    if key == "precip":
        if vmax < 0.5:
            return "No se esperan aguaceros en las próximas 24 horas."
        return f"La lluvia más intensa será de {vmax:.1f} mm en una hora {wmax}, {when_max}."
    if key == "pressure":
        return (f"La presión a nivel del mar estará entre {vmin:.0f} y {vmax:.0f} hPa, con la oscilación diaria "
                f"típica del trópico (máximos hacia las 10 de la mañana y de la noche).")
    if key == "radiation":
        return (f"La radiación solar llegará a {vmax:.0f} W/m² {wmax} ({when_max}). Es útil para estimar la "
                f"evaporación, el calentamiento del suelo y el potencial de energía solar.")
    if key == "uv":
        cat = category(vmax, UV_CATS)
        return (f"El índice UV máximo será {vmax:.0f} ({cat.lower()}) {wmax}, {when_max}. "
                f"Entre las 10 de la mañana y las 3 de la tarde conviene usar protector, gorra y sombra.")
    if key == "uv_time":
        return (f"Con el sol más fuerte, una piel de fototipo III (morena clara) puede quemarse en unos {vmin:.0f} minutos "
                f"{wmin} ({when_min}) si no tiene protección.")
    if key == "heat_index":
        cat = category(vmax, HEAT_INDEX_CATS)
        return (f"La sensación térmica por calor y humedad llegará a {vmax:.0f} °C ({cat.lower()}) {wmax}, "
                f"{when_max}. Con estos valores se recomienda hidratarse y evitar el esfuerzo físico al mediodía.")
    if key == "humidex":
        cat = category(vmax, HUMIDEX_CATS)
        return f"El Humidex máximo será {vmax:.0f} ({cat.lower()}) {wmax}, {when_max}."
    if key == "thom":
        cat = category(vmax, THOM_CATS)
        return f"El índice de disconfort de Thom llegará a {vmax:.1f} °C {wmax}: {cat.lower()}."
    return ""


def fwi_summary(fwi_days, day_dates, lat, lon, municipios):
    parts = []
    for i, d in enumerate(day_dates[:2]):
        f = fwi_days[i]
        j = int(np.nanargmax(f))
        high = np.mean(f >= 20) * 100
        label = "Hoy" if i == 0 else "Mañana"
        parts.append(f"{label} el FWI máximo será {f[j]:.0f} ({category(f[j], FWI_CATS).lower()}) "
                     f"{where(lat[j], lon[j], municipios, j)}; el {high:.0f} % del territorio estará en riesgo alto o mayor.")
    return " ".join(parts) + " El riesgo sube con varios días secos, viento fuerte y humedad baja."


def municipio_summary(name, s, times, today):
    """Resumen del día siguiente para un municipio."""
    tomorrow = today + np.timedelta64(1, "D")
    days = times.astype("datetime64[D]")
    m = days == tomorrow
    if not m.any():
        return ""
    t, rh, ws, wd, pr, hi = (np.asarray(s[k])[m] for k in ("temp", "rh", "wind", "wind_dir", "precip", "heat_index"))
    tt = times[m]
    imax, imin = int(np.argmax(t)), int(np.argmin(t))
    mean_dir = np.rad2deg(np.arctan2(np.mean(np.sin(np.deg2rad(wd))), np.mean(np.cos(np.deg2rad(wd)))))
    rain = float(np.sum(pr))
    rain_txt = "sin lluvia" if rain < 0.5 else f"con {rain:.0f} mm de lluvia"
    hi_max = float(np.max(hi))
    return (f"Mañana en {name}: máxima de {t[imax]:.0f} °C hacia las {hour_label(tt[imax])} y mínima de {t[imin]:.0f} °C "
            f"en la madrugada. Humedad entre {rh.min():.0f} % y {rh.max():.0f} %, {rain_txt}. "
            f"Viento del {dir_name(mean_dir)} de hasta {ws.max():.1f} m/s. "
            f"Sensación térmica máxima de {hi_max:.0f} °C ({category(hi_max, HEAT_INDEX_CATS).lower()}).")
