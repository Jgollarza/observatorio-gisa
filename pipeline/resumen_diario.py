"""Resumen diario del pronóstico en español e inglés, generado por reglas.

No usa un modelo de lenguaje: cada frase sale de las cifras del modelo para las 15 cabeceras
municipales y de las alertas de la corrida. Habla de hoy y mañana; si la corrida es de la
noche (quedan menos de 8 horas del día), habla de mañana y pasado mañana.
Algunas frases tienen varias redacciones y se elige una según la fecha (la misma para el
mismo día, así el texto es reproducible).
"""
import numpy as np

import explain as es
import explain_en as en
from indices import FWI_CATS, HEAT_INDEX_CATS, UV_CATS, category

LABEL = {"es": {0: "hoy", 1: "mañana", 2: "pasado mañana"}, "en": {0: "today", 1: "tomorrow", 2: "the day after tomorrow"}}
FRAG = {
    "es": {"fwi": "riesgo de incendios", "heat_index": "calor intenso", "humidex": "calor húmedo", "thom": "estrés térmico",
           "uv": "radiación UV alta", "precip": "lluvias fuertes", "precip_24h": "lluvias abundantes", "gusts": "vientos fuertes"},
    "en": {"fwi": "wildfire risk", "heat_index": "intense heat", "humidex": "humid heat", "thom": "heat stress",
           "uv": "high UV", "precip": "heavy rain", "precip_24h": "heavy rainfall", "gusts": "strong winds"},
}


def _pick(options, seed):
    return options[seed % len(options)]


def _day_stats(muns, times, day, now=None):
    m = times.astype("datetime64[D]") == day
    if now is not None:
        m &= times >= now
    if not m.any():
        return None
    tt = times[m]
    rows = []
    for mu in muns:
        s = {k: np.asarray(v, dtype=float)[m] for k, v in mu["series"].items()}
        it = int(np.argmax(s["temp"]))
        rows.append({
            "name": mu["name"], "tmax": float(s["temp"][it]), "tmax_t": tt[it], "tmin": float(np.min(s["temp"])),
            "hi": float(np.max(s["heat_index"])), "uv": float(np.max(s["uv"])), "rain": float(np.sum(s["precip"])),
            "gust": float(np.max(s["gusts"])) * 3.6, "fwi": (mu.get("fwi", {}).get(str(day), {}) or {}).get("fwi"),
        })
    return rows


def _top(rows, key, low=False):
    return sorted(rows, key=lambda x: x[key], reverse=not low)[0]


def _names(lst, lang):
    lst = list(lst)
    if len(lst) <= 1:
        return "".join(lst)
    return ", ".join(lst[:-1]) + (" y " if lang == "es" else " and ") + lst[-1]


def build(muns, times, today, alerts, now=None):
    times = np.asarray(times, dtype="datetime64[m]")
    now = np.datetime64(now, "m") if now is not None else None
    remaining = int(np.sum((times.astype("datetime64[D]") == today) & (times >= now))) if now is not None else 24
    o1 = 0 if remaining >= 8 else 1              # primer día del resumen
    d1, d2 = today + np.timedelta64(o1, "D"), today + np.timedelta64(o1 + 1, "D")
    A = _day_stats(muns, times, d1, now if o1 == 0 else None)
    B = _day_stats(muns, times, d2)
    al1 = [a for a in alerts if a["day"] == str(d1)]
    al2 = [a for a in alerts if a["day"] == str(d2)]
    seed = int(str(today).replace("-", ""))
    out = {}
    for lang in ("es", "en"):
        L = es if lang == "es" else en
        w1, w2 = LABEL[lang][o1], LABEL[lang][o1 + 1]
        W1 = w1[0].upper() + w1[1:]
        txt, pts = [], []

        # Titular: lo más importante entre las alertas del primer día (o del segundo)
        keys = []
        for a in sorted(al1 or al2, key=lambda a: -a["level"]):
            if a["key"] not in keys:
                keys.append(a["key"])
        main = [FRAG[lang][k] for k in keys[:2]]
        if main:
            when = w1 if al1 else w2
            joint = (" y " if lang == "es" else " and ") + main[1] if len(main) > 1 else ""
            titulo = (f"{main[0].capitalize()}{joint} {when} en La Guajira" if lang == "es"
                      else f"{main[0].capitalize()}{joint} in La Guajira {when}")
        else:
            titulo = "Jornada sin alertas en La Guajira" if lang == "es" else "No weather alerts in La Guajira"

        if A:
            hot, cool = _top(A, "tmax"), _top(A, "tmin", low=True)
            hl = L.hour_label(hot["tmax_t"])
            if lang == "es":
                txt.append(_pick([
                    f"{W1} la temperatura más alta de las cabeceras será de {hot['tmax']:.0f} °C en {hot['name']}, hacia las {hl}",
                    f"El lugar más caluroso {w1} será {hot['name']}, con {hot['tmax']:.0f} °C hacia las {hl}",
                    f"{hot['name']} tendrá {w1} la máxima entre las cabeceras: {hot['tmax']:.0f} °C hacia las {hl}",
                ], seed) + f"; la mínima más baja, {cool['tmin']:.0f} °C, será en {cool['name']}.")
            else:
                txt.append(_pick([
                    f"{W1} the hottest town will be {hot['name']}, reaching {hot['tmax']:.0f} °C around {hl}",
                    f"{hot['name']} will see the highest temperature among the towns {w1}, {hot['tmax']:.0f} °C around {hl}",
                    f"Temperatures will peak at {hot['tmax']:.0f} °C in {hot['name']} around {hl} {w1}",
                ], seed) + f"; the coolest low, {cool['tmin']:.0f} °C, will be in {cool['name']}.")
            hi = _top(A, "hi")
            cat = category(hi["hi"], HEAT_INDEX_CATS)
            cat_t = cat.lower() if lang == "es" else en.CAT_EN.get(cat, cat.lower())
            txt.append(f"La sensación térmica llegará a {hi['hi']:.0f} °C en {hi['name']} ({cat_t})." if lang == "es"
                       else f"The heat index will reach {hi['hi']:.0f} °C in {hi['name']} ({cat_t}).")
            uv = _top(A, "uv")
            ucat = category(round(uv["uv"]), UV_CATS)
            pts.append(f"UV máximo {w1}: {round(uv['uv'])} ({ucat.lower()}) en {uv['name']}. Busque sombra entre las 10 a. m. y las 3 p. m."
                       if lang == "es" else
                       f"Peak UV {w1}: {round(uv['uv'])} ({en.CAT_EN.get(ucat, ucat.lower())}) in {uv['name']}. Seek shade between 10 a.m. and 3 p.m.")
            wet = [r for r in A if r["rain"] >= 1]
            if wet:
                wr = _top(wet, "rain")
                pts.append(f"Lluvia {w1} en {len(wet)} de 15 cabeceras; la mayor, {wr['rain']:.0f} mm en {wr['name']}." if lang == "es"
                           else f"Rain {w1} in {len(wet)} of 15 towns; the most, {wr['rain']:.0f} mm in {wr['name']}.")
            else:
                pts.append(f"No se espera lluvia {w1} en las cabeceras." if lang == "es" else f"No rain is expected in the towns {w1}.")
            g = _top(A, "gust")
            if g["gust"] >= 40:
                pts.append(f"Ráfagas de hasta {g['gust']:.0f} km/h en {g['name']}." if lang == "es"
                           else f"Gusts up to {g['gust']:.0f} km/h in {g['name']}.")
            fw = [r for r in A if r["fwi"] is not None]
            if fw:
                f = _top(fw, "fwi")
                if f["fwi"] >= 10:
                    fcat = category(f["fwi"], FWI_CATS)
                    pts.append(f"Riesgo de incendio {fcat.lower()} en {f['name']} (FWI {f['fwi']:.0f}). No haga quemas." if lang == "es"
                               else f"{en.CAT_EN.get(fcat, fcat.lower()).capitalize()} wildfire risk in {f['name']} (FWI {f['fwi']:.0f}). Do not burn anything.")

        if B:
            hot2 = _top(B, "tmax")
            diff = hot2["tmax"] - _top(A, "tmax")["tmax"] if A else 0
            if lang == "es":
                trend = "un poco más caluroso" if diff >= 1 else "algo más fresco" if diff <= -1 else "parecido"
                txt.append(f"{w2[0].upper() + w2[1:]} será {trend}: la máxima llegará a {hot2['tmax']:.0f} °C en {hot2['name']}.")
            else:
                trend = "a little hotter" if diff >= 1 else "slightly cooler" if diff <= -1 else "similar"
                txt.append(f"{w2[0].upper() + w2[1:]} will be {trend}, with a high of {hot2['tmax']:.0f} °C in {hot2['name']}.")
            wet2 = [r["name"] for r in B if r["rain"] >= 1]
            if wet2:
                txt.append(f"Se espera lluvia en {_names(wet2[:4], 'es')}." if lang == "es"
                           else f"Rain is expected in {_names(wet2[:4], 'en')}.")

        if al1:
            n3 = sum(1 for a in al1 if a["level"] == 3)
            if lang == "es":
                txt.append(f"Hay {len(al1)} alertas para {w1}" + (f", {n3} de nivel peligro." if n3 else "."))
            else:
                txt.append(f"There are {len(al1)} alerts for {w1}" + (f", {n3} at danger level." if n3 else "."))

        out[lang] = {"titulo": titulo, "texto": " ".join(es.clean(x) for x in txt[:5]), "puntos": [es.clean(p) for p in pts[:5]],
                     "dias": [str(d1), str(d2)]}
    return out
