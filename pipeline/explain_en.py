"""English versions of the automatic explanations (same rules and numbers as explain.py).

Written as natural English, not word-for-word translations. SI units throughout.
"""
import numpy as np

import explain as es
from indices import (FWI_CATS, HEAT_INDEX_CATS, HUMIDEX_CATS, THOM_CATS, UV_CATS, category)

DIRS = ["north", "north-northeast", "northeast", "east-northeast", "east", "east-southeast", "southeast",
        "south-southeast", "south", "south-southwest", "southwest", "west-southwest", "west", "west-northwest",
        "northwest", "north-northwest"]

CAT_EN = {
    # índice de calor (NWS)
    "Sin riesgo": "no risk", "Precaución": "caution", "Precaución extrema": "extreme caution",
    "Peligro": "danger", "Peligro extremo": "extreme danger",
    # Humidex
    "Sin incomodidad": "no discomfort", "Algo de incomodidad": "some discomfort", "Gran incomodidad": "great discomfort",
    "Peligroso": "dangerous", "Golpe de calor inminente": "heat stroke imminent",
    # Thom
    "Sin disconfort": "no discomfort", "Menos de la mitad siente disconfort": "under half the population feels discomfort",
    "Más de la mitad siente disconfort": "over half the population feels discomfort",
    "La mayoría siente disconfort": "most people feel discomfort", "Estrés térmico severo": "severe heat stress",
    "Emergencia médica": "medical emergency",
    # UV y FWI
    "Bajo": "low", "Moderado": "moderate", "Alto": "high", "Muy alto": "very high", "Extremo": "extreme",
}


def cat_en(value, cats):
    c = category(value, cats)
    return CAT_EN.get(c, c.lower())


def dir_name(deg):
    return DIRS[int(round((deg % 360) / 22.5)) % 16]


def hour_label(t):
    h = int(str(t)[11:13])
    return f"{h % 12 or 12} {'a.m.' if h < 12 else 'p.m.'}"


def day_label(t, today):
    d = np.datetime64(str(t)[:10], "D")
    diff = int((d - today) / np.timedelta64(1, "D"))
    return {0: "today", 1: "tomorrow", 2: "the day after tomorrow"}.get(diff, str(d))


def where(lat, lon, municipios, i=None):
    name, km = es.nearest_name(lat, lon, municipios)
    if es.ELEV is not None and i is not None and es.ELEV[i] > 1200:
        valley_lon = -73.10 + 0.667 * (lat - 10.5)
        sierra = "the Serranía del Perijá" if (lon > valley_lon and lat < 11.3) else "the Sierra Nevada de Santa Marta"
        return f"in {sierra} ({int(round(es.ELEV[i])):,} m, near {name})"
    if km < 8:
        return f"in {name}"
    return f"near {name}"


def map_summary(key, fields, times, lat, lon, municipios, today):
    f = fields[key][:24]
    if f.size == 0:
        return ""
    tmax, imax = np.unravel_index(np.nanargmax(f), f.shape)
    tmin, imin = np.unravel_index(np.nanargmin(f), f.shape)
    vmax, vmin = f[tmax, imax], f[tmin, imin]
    wmax, wmin = where(lat[imax], lon[imax], municipios, imax), where(lat[imin], lon[imin], municipios, imin)
    when_max = f"{day_label(times[tmax], today)} at {hour_label(times[tmax])}"
    when_min = f"{day_label(times[tmin], today)} at {hour_label(times[tmin])}"

    if key == "temp":
        return (f"Over the next 24 hours the highest temperature in the department will be {vmax:.0f} °C {wmax}, "
                f"{when_max}. The lowest, {vmin:.0f} °C, is expected {wmin} ({when_min}). Air cools by about 6.5 °C "
                f"per kilometre of altitude; on the coast and in the Alta Guajira nights stay warm.")
    if key == "rh":
        return (f"Relative humidity will range from {vmin:.0f} % to {vmax:.0f} %. The lowest value is expected {wmin} "
                f"({when_min}) and the highest {wmax} ({when_max}). On the coast humidity rises at night and drops "
                f"around midday, when the sun is strongest.")
    if key == "wind":
        dirs = fields["wind_dir"][:24]
        mean_dir = np.rad2deg(np.arctan2(np.nanmean(np.sin(np.deg2rad(dirs))), np.nanmean(np.cos(np.deg2rad(dirs)))))
        return (f"Winds will blow mostly from the {dir_name(mean_dir)}. The top speed will be {vmax:.1f} m/s "
                f"({vmax * 3.6:.0f} km/h) {wmax}, {when_max}. The trade winds are strongest over the Alta and Media Guajira.")
    if key == "precip_acc":
        acc = fields["precip_acc"]
        total = acc[min(23, acc.shape[0] - 1)]
        wet = np.mean(total >= 1.0) * 100
        if np.nanmax(total) < 1:
            return "No significant rain is expected in the department over the next 24 hours (less than 1 mm)."
        i = int(np.nanargmax(total))
        return (f"Over the next 24 hours 1 mm or more of rain will fall on {wet:.0f} % of the territory. "
                f"The largest total, {total[i]:.0f} mm, is expected {where(lat[i], lon[i], municipios, i)}.")
    if key == "precip":
        if vmax < 0.5:
            return "No showers are expected over the next 24 hours."
        return f"The heaviest rain will be {vmax:.1f} mm in one hour {wmax}, {when_max}."
    if key == "pressure":
        return (f"Sea-level pressure will range from {vmin:.0f} to {vmax:.0f} hPa, with the usual tropical daily cycle "
                f"(peaks around 10 in the morning and 10 at night).")
    if key == "radiation":
        return (f"Solar radiation will reach {vmax:.0f} W/m² {wmax} ({when_max}). It helps estimate evaporation, "
                f"ground heating and solar power potential.")
    if key == "uv":
        return (f"The maximum UV index will be {vmax:.0f} ({cat_en(vmax, UV_CATS)}) {wmax}, {when_max}. "
                f"Between 10 a.m. and 3 p.m. use sunscreen, a hat and shade.")
    if key == "uv_time":
        return (f"Under the strongest sun, unprotected skin of phototype III (light brown) can burn in about "
                f"{vmin:.0f} minutes {wmin} ({when_min}).")
    if key == "heat_index":
        return (f"The heat index will reach {vmax:.0f} °C ({cat_en(vmax, HEAT_INDEX_CATS)}) {wmax}, {when_max}. "
                f"At these values, drink water often and avoid physical effort around midday.")
    if key == "humidex":
        return f"The maximum Humidex will be {vmax:.0f} ({cat_en(vmax, HUMIDEX_CATS)}) {wmax}, {when_max}."
    if key == "thom":
        return f"Thom's discomfort index will reach {vmax:.1f} °C {wmax}: {cat_en(vmax, THOM_CATS)}."
    return ""


def fwi_summary(fwi_days, day_dates, lat, lon, municipios):
    parts = []
    for i, d in enumerate(day_dates[:2]):
        f = fwi_days[i]
        j = int(np.nanargmax(f))
        high = np.mean(f >= 20) * 100
        label = "Today" if i == 0 else "Tomorrow"
        parts.append(f"{label} the highest FWI will be {f[j]:.0f} ({cat_en(f[j], FWI_CATS)}) "
                     f"{where(lat[j], lon[j], municipios, j)}; {high:.0f} % of the territory will be at high risk or above.")
    return " ".join(parts) + " Fire risk rises after several dry days with strong wind and low humidity."


ELEV_TEXT = ("Terrain used to correct temperature, humidity and the UV index in each 1 km cell. The Sierra Nevada de "
             "Santa Marta rises to the southwest and the Serranía del Perijá to the southeast; the Alta Guajira is a "
             "plain almost at sea level.")


def municipio_summary(name, s, times, today):
    tomorrow = today + np.timedelta64(1, "D")
    m = times.astype("datetime64[D]") == tomorrow
    if not m.any():
        return ""
    t, rh, ws, wd, pr, hi = (np.asarray(s[k])[m] for k in ("temp", "rh", "wind", "wind_dir", "precip", "heat_index"))
    tt = times[m]
    imax, imin = int(np.argmax(t)), int(np.argmin(t))
    mean_dir = np.rad2deg(np.arctan2(np.mean(np.sin(np.deg2rad(wd))), np.mean(np.cos(np.deg2rad(wd)))))
    rain = float(np.sum(pr))
    rain_txt = "no rain" if rain < 0.5 else f"{rain:.0f} mm of rain"
    hi_max = float(np.max(hi))
    return (f"Tomorrow in {name}: high of {t[imax]:.0f} °C around {hour_label(tt[imax])} and low of {t[imin]:.0f} °C "
            f"before dawn. Humidity between {rh.min():.0f} % and {rh.max():.0f} %, {rain_txt}. "
            f"Wind from the {dir_name(mean_dir)} up to {ws.max():.1f} m/s. "
            f"Highest heat index {hi_max:.0f} °C ({cat_en(hi_max, HEAT_INDEX_CATS)}).")
