"""Alertas comunitarias generadas por umbrales sobre el pronóstico de cada municipio.

Criterio (2026-11-22): parámetros de la OMS donde la OMS los define (índice UV,
OMS 2002) y, para el calor, las categorías estándar de cada índice, como
recomienda la guía OMS/OMM de sistemas de alerta por calor (2015) mientras no
haya umbrales calibrados localmente: NWS (índice de calor), Environment Canada
(Humidex), Giles et al. 1990 (Thom) y Servicio Forestal Canadiense (FWI).
Lluvia: intensidad horaria del IDEAM y corte de 50 mm/24 h de su informe diario.
Ráfagas: escala Beaufort de la OMM (el IDEAM no publica umbrales de viento).
El índice UV se compara redondeado al entero, como lo publica la OMS.
El grupo GISA puede ajustar los umbrales en la lista RULES.
"""
import numpy as np

from explain import hour_label
from explain_en import hour_label as hour_label_en

# nivel: 1 = aviso (amarillo), 2 = alerta (naranja), 3 = peligro (rojo)
RULES = [
    # clave, función de resumen diario, umbral, nivel, título, recomendación
    ("heat_index", "max", 54, 3, "Peligro extremo por calor",
     "Evite actividades al aire libre entre las 10 a. m. y las 4 p. m. Busque sombra, hidrátese y vigile a niños, adultos mayores y trabajadores al sol."),
    ("heat_index", "max", 41, 3, "Peligro por calor",
     "Limite el esfuerzo físico al sol, tome agua con frecuencia y descanse en lugares frescos."),
    ("heat_index", "max", 32, 2, "Precaución extrema por calor",
     "Hidrátese, use ropa ligera y evite la exposición prolongada al sol del mediodía."),
    ("heat_index", "max", 27, 1, "Precaución por calor",
     "La actividad física prolongada puede causar fatiga. Tome agua con frecuencia."),
    ("uv", "max", 11, 3, "Radiación UV extrema",
     "Use protector solar FPS 50, gorra, gafas y busque sombra entre las 10 a. m. y las 3 p. m."),
    ("uv", "max", 8, 2, "Radiación UV muy alta",
     "Protección extra (OMS): evite el sol entre las 10 a. m. y las 3 p. m.; use camisa, sombrero, gafas y protector solar FPS 30 o más."),
    ("uv", "max", 6, 1, "Radiación UV alta",
     "Protección necesaria (OMS): busque sombra al mediodía y use camisa, sombrero y protector solar."),
    ("humidex", "max", 55, 3, "Humidex: golpe de calor inminente",
     "Riesgo de golpe de calor. Suspenda toda actividad física al aire libre y busque un lugar fresco."),
    ("humidex", "max", 46, 3, "Humidex peligroso",
     "El cuerpo pierde capacidad de enfriarse. Suspenda trabajos pesados al aire libre en las horas de más calor."),
    ("humidex", "max", 40, 2, "Humidex: gran incomodidad",
     "Evite esfuerzos físicos intensos en las horas de más calor."),
    ("thom", "max", 32, 3, "Emergencia por calor (Thom)",
     "Estado de emergencia médica según el índice de Thom. Evite el esfuerzo físico y atienda a personas vulnerables."),
    ("thom", "max", 29, 2, "Estrés térmico severo (Thom)",
     "La mayoría de la población sentirá malestar térmico. Ventile los espacios y procure descansos frecuentes."),
    ("fwi", "fwi", 30, 3, "Riesgo extremo de incendios forestales",
     "No haga quemas ni fogatas. Reporte cualquier humo a los bomberos o a la línea 123."),
    ("fwi", "fwi", 20, 2, "Riesgo muy alto de incendios forestales",
     "Evite quemas agrícolas y de basuras. La vegetación seca arde con facilidad."),
    # Lluvia por hora: clasificación de intensidad sugerida por el IDEAM (citada por
    # Cenicafé, 2024): moderada a fuerte 20,1–40; fuerte 40,1–60; torrencial > 60 mm/h.
    ("precip", "max", 60, 3, "Lluvia torrencial",
     "Riesgo alto de inundaciones y crecientes súbitas. No cruce arroyos ni cauces; aléjese de zonas bajas."),
    ("precip", "max", 40, 2, "Lluvia fuerte",
     "Posibles crecientes súbitas en arroyos. No cruce cauces con corriente y asegure techos y canales."),
    ("precip", "max", 20, 1, "Lluvia moderada a fuerte",
     "Atención a arroyos y vías destapadas; evite cruzar cauces durante el aguacero."),
    # Lluvia en 24 h: corte de 50 mm que el IDEAM destaca en su informe técnico diario.
    ("precip_24h", "sum", 50, 2, "Lluvia acumulada alta (50 mm o más en el día)",
     "Suelos saturados: más riesgo de encharcamientos, crecientes y deslizamientos en zonas de ladera."),
    # Ráfagas: escala Beaufort (OMM). El IDEAM no publica umbrales de viento en tierra.
    ("gusts", "max", 24.5, 3, "Ráfagas de temporal (Beaufort 10)",
     "Peligro de caída de árboles, techos y postes. Permanezca en lugares seguros y suspenda la navegación."),
    ("gusts", "max", 17.2, 2, "Ráfagas muy fuertes (Beaufort 8)",
     "Asegure techos livianos y objetos sueltos; no navegue en embarcaciones pequeñas."),
    ("gusts", "max", 13.9, 1, "Ráfagas fuertes (Beaufort 7)",
     "Asegure objetos sueltos; precaución en la navegación artesanal y en vías abiertas."),
]

UNITS = {"heat_index": "°C", "uv": "", "humidex": "", "thom": "°C", "fwi": "", "precip": "mm/h", "precip_24h": "mm", "gusts": "km/h"}
SERIES = {"precip_24h": "precip"}   # reglas que leen la serie de otra variable
DISPLAY = {"gusts": 3.6}            # factor para mostrar el valor (m/s → km/h)
DAY_NAMES = {0: "Hoy", 1: "Mañana", 2: "Pasado mañana"}
DAY_NAMES_EN = {0: "Today", 1: "Tomorrow", 2: "Day after tomorrow"}

# Versión en inglés de cada regla: (clave, umbral) -> (título, recomendación)
RULES_EN = {
    ("heat_index", 54): ("Extreme heat danger", "Avoid outdoor activities between 10 a.m. and 4 p.m. Seek shade, drink water and watch over children, older adults and outdoor workers."),
    ("heat_index", 41): ("Heat danger", "Limit physical effort in the sun, drink water often and rest in cool places."),
    ("heat_index", 32): ("Extreme caution: heat", "Stay hydrated, wear light clothing and avoid long exposure to the midday sun."),
    ("heat_index", 27): ("Caution: heat", "Prolonged physical activity may cause fatigue. Drink water often."),
    ("uv", 11): ("Extreme UV radiation", "Use SPF 50 sunscreen, a cap and sunglasses, and seek shade between 10 a.m. and 3 p.m."),
    ("uv", 8): ("Very high UV radiation", "Extra protection (WHO): avoid the sun between 10 a.m. and 3 p.m.; wear a shirt, hat, sunglasses and SPF 30+ sunscreen."),
    ("uv", 6): ("High UV radiation", "Protection required (WHO): seek shade around midday and wear a shirt, hat and sunscreen."),
    ("humidex", 55): ("Humidex: heat stroke imminent", "Risk of heat stroke. Stop all outdoor physical activity and find a cool place."),
    ("humidex", 46): ("Dangerous Humidex", "The body struggles to cool down. Stop heavy outdoor work during the hottest hours."),
    ("humidex", 40): ("Humidex: great discomfort", "Avoid intense physical effort during the hottest hours."),
    ("thom", 32): ("Heat emergency (Thom)", "Medical emergency level on Thom's index. Avoid physical effort and look after vulnerable people."),
    ("thom", 29): ("Severe heat stress (Thom)", "Most people will feel heat discomfort. Ventilate rooms and take frequent breaks."),
    ("fwi", 30): ("Extreme wildfire risk", "Do not burn anything or light campfires. Report any smoke to the fire department or call 123."),
    ("fwi", 20): ("Very high wildfire risk", "Avoid burning crops or rubbish. Dry vegetation catches fire easily."),
    ("precip", 60): ("Torrential rain", "High risk of floods and flash floods. Do not cross streams or riverbeds; stay away from low-lying areas."),
    ("precip", 40): ("Heavy rain", "Flash floods possible in streams. Do not cross flowing channels and secure roofs and gutters."),
    ("precip", 20): ("Moderate to heavy rain", "Watch out for streams and dirt roads; avoid crossing channels during downpours."),
    ("precip_24h", 50): ("High daily rainfall (50 mm or more)", "Saturated soils: higher risk of flooding, flash floods and landslides on slopes."),
    ("gusts", 24.5): ("Storm-force gusts (Beaufort 10)", "Danger of falling trees, roofs and poles. Stay in safe places and suspend boating."),
    ("gusts", 17.2): ("Gale-force gusts (Beaufort 8)", "Secure light roofs and loose objects; do not sail small boats."),
    ("gusts", 13.9): ("Strong gusts (Beaufort 7)", "Secure loose objects; take care when fishing in small boats and on open roads."),
}


def build(municipios, times, today):
    times = np.array(times, dtype="datetime64[m]")
    days = times.astype("datetime64[D]")
    out = []
    for offset in (0, 1, 2):
        d = today + np.timedelta64(offset, "D")
        m = days == d
        if not m.any():
            continue
        used = set()  # (clave, municipio) ya cubiertos por una regla de mayor nivel
        for key, how, thr, level, title, advice in RULES:
            hits = []
            for mun in municipios:
                if (key, mun["id"]) in used:
                    continue
                if how == "fwi":
                    v = mun["fwi"].get(str(d), {}).get("fwi")
                    hours = hours_en = None
                else:
                    arr = np.asarray(mun["series"][SERIES.get(key, key)], dtype=float)[m]
                    if key == "uv":
                        arr = np.floor(arr + 0.5)  # la OMS publica el índice UV como entero
                    v = float(arr.sum() if how == "sum" else arr.max())
                    hours = hours_en = None
                    if how == "max":
                        above = np.flatnonzero(arr >= thr)
                        if len(above):
                            tt = times[m]
                            hours = f"{hour_label(tt[above[0]])} a {hour_label(tt[above[-1]])}"
                            hours_en = f"{hour_label_en(tt[above[0]])} to {hour_label_en(tt[above[-1]])}"
                if v is not None and v >= thr:
                    hits.append({"id": mun["id"], "name": mun["name"], "value": round(float(v) * DISPLAY.get(key, 1), 1), "hours": hours, "hours_en": hours_en})
                    used.add((key, mun["id"]))
            if hits:
                hits.sort(key=lambda h: -h["value"])
                out.append({
                    "key": key, "level": level, "title": title, "day": str(d), "day_label": DAY_NAMES[offset],
                    "threshold": round(thr * DISPLAY.get(key, 1), 1), "unit": UNITS[key], "municipios": hits, "advice": advice,
                    "title_en": RULES_EN[(key, thr)][0], "advice_en": RULES_EN[(key, thr)][1], "day_label_en": DAY_NAMES_EN[offset],
                })
    out.sort(key=lambda a: (a["day"], -a["level"]))
    return out
