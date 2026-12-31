"""Índices biometeorológicos y de incendios.

Todas las funciones trabajan con arreglos de numpy (cualquier forma) y
devuelven arreglos de la misma forma. Las referencias de cada ecuación están
en el documento METODOLOGIA.md.
"""
import numpy as np


# ---------------------------------------------------------------------------
# Humedad
# ---------------------------------------------------------------------------
def saturation_vapor_pressure(t_c):
    """Presión de vapor de saturación (hPa), fórmula de Magnus (Alduchov y Eskridge, 1996)."""
    return 6.1094 * np.exp(17.625 * t_c / (t_c + 243.04))


def dewpoint_from_rh(t_c, rh):
    """Punto de rocío (°C) a partir de temperatura (°C) y humedad relativa (%)."""
    rh = np.clip(rh, 1.0, 100.0)
    g = np.log(rh / 100.0) + 17.625 * t_c / (243.04 + t_c)
    return 243.04 * g / (17.625 - g)


def rh_from_dewpoint(t_c, td_c):
    """Humedad relativa (%) a partir de temperatura y punto de rocío (°C)."""
    rh = 100.0 * saturation_vapor_pressure(td_c) / saturation_vapor_pressure(t_c)
    return np.clip(rh, 1.0, 100.0)


# ---------------------------------------------------------------------------
# Índice de calor (NWS / Rothfusz, 1990, con los ajustes del NWS)
# ---------------------------------------------------------------------------
def heat_index(t_c, rh):
    """Índice de calor en °C (temperatura aparente por calor y humedad)."""
    t = np.asarray(t_c, dtype=float) * 9.0 / 5.0 + 32.0
    rh = np.clip(np.asarray(rh, dtype=float), 0.0, 100.0)
    simple = 0.5 * (t + 61.0 + (t - 68.0) * 1.2 + rh * 0.094)
    hi = (-42.379 + 2.04901523 * t + 10.14333127 * rh - 0.22475541 * t * rh
          - 0.00683783 * t ** 2 - 0.05481717 * rh ** 2 + 0.00122874 * t ** 2 * rh
          + 0.00085282 * t * rh ** 2 - 0.00000199 * t ** 2 * rh ** 2)
    # Ajuste por humedad baja
    low = (rh < 13) & (t >= 80) & (t <= 112)
    adj_low = ((13 - rh) / 4.0) * np.sqrt(np.clip((17 - np.abs(t - 95.0)) / 17.0, 0, None))
    hi = np.where(low, hi - adj_low, hi)
    # Ajuste por humedad alta
    high = (rh > 85) & (t >= 80) & (t <= 87)
    hi = np.where(high, hi + ((rh - 85) / 10.0) * ((87 - t) / 5.0), hi)
    # Por debajo de 80 °F se usa la fórmula simple de Steadman
    use_simple = 0.5 * (simple + t) < 80
    hi = np.where(use_simple, simple, hi)
    hi_c = (hi - 32.0) * 5.0 / 9.0
    # El índice de calor solo tiene sentido con calor: por debajo de 20 °C se usa la temperatura del aire
    return np.where(np.asarray(t_c) < 20.0, t_c, hi_c)


HEAT_INDEX_CATS = [  # NWS (°C)
    (27, "Sin riesgo"), (32, "Precaución"), (41, "Precaución extrema"), (54, "Peligro"), (np.inf, "Peligro extremo"),
]


# ---------------------------------------------------------------------------
# Humidex (Masterton y Richardson, 1979; Environment Canada)
# ---------------------------------------------------------------------------
def humidex(t_c, td_c):
    e = 6.11 * np.exp(5417.7530 * ((1.0 / 273.16) - (1.0 / (273.15 + td_c))))
    return t_c + 0.5555 * (e - 10.0)


HUMIDEX_CATS = [  # Environment Canada: < 30; 30–39; 40–45; 46–54; 55 o más
    (30, "Sin incomodidad"), (40, "Algo de incomodidad"), (46, "Gran incomodidad"),
    (55, "Peligroso"), (np.inf, "Golpe de calor inminente"),
]


# ---------------------------------------------------------------------------
# Índice de disconfort térmico de Thom (1959)
# ---------------------------------------------------------------------------
def thom_discomfort(t_c, rh):
    return t_c - 0.55 * (1.0 - 0.01 * rh) * (t_c - 14.5)


THOM_CATS = [  # Giles et al. (1990)
    (21, "Sin disconfort"), (24, "Menos de la mitad siente disconfort"), (27, "Más de la mitad siente disconfort"),
    (29, "La mayoría siente disconfort"), (32, "Estrés térmico severo"), (np.inf, "Emergencia médica"),
]


# ---------------------------------------------------------------------------
# Índice UV y tiempo máximo de exposición
# ---------------------------------------------------------------------------
# Dosis eritemática mínima (MED, J/m² efectivos) por fototipo de Fitzpatrick.
# La OMS (EHC 160, 1994) da un rango de 150 a 2000 J/m² según el tipo de piel y usa
# 200 J/m² como 1 MED para piel sensible (fototipo I). Para II–VI se toma el límite
# inferior del rango de cada fototipo (Fitzpatrick, 1988): criterio conservador.
MED_BY_PHOTOTYPE = {"I": 200, "II": 250, "III": 300, "IV": 450, "V": 600, "VI": 1000}


def uv_exposure_minutes(uvi, phototype="III", cap=240):
    """Minutos hasta la quemadura solar sin protección. 1 unidad de UVI = 0.025 W/m² eritémicos."""
    med = MED_BY_PHOTOTYPE[phototype]
    uvi = np.asarray(uvi, dtype=float)
    with np.errstate(divide="ignore", invalid="ignore"):
        t = med / (uvi * 0.025 * 60.0)
    return np.where(uvi > 0.05, np.minimum(t, cap), cap)


UV_CATS = [  # OMS
    (2.5, "Bajo"), (5.5, "Moderado"), (7.5, "Alto"), (10.5, "Muy alto"), (np.inf, "Extremo"),
]


# ---------------------------------------------------------------------------
# Sistema canadiense del Índice Meteorológico de Incendios (FWI), Van Wagner (1987)
# Factores de duración del día ajustados para latitudes tropicales (Lawson y Armitage, 2008).
# ---------------------------------------------------------------------------
DMC_DAYLENGTH_10_30N = [7.9, 8.4, 8.9, 9.5, 9.9, 10.2, 10.1, 9.7, 9.1, 8.6, 8.1, 7.8]
DC_DAYLENGTH_EQUATOR = 1.4  # |latitud| ≤ 20°

FWI_DEFAULTS = {"ffmc": 85.0, "dmc": 6.0, "dc": 15.0}


def ffmc_step(temp, rh, ws_kmh, rain, ffmc0):
    rh = np.clip(rh, 0, 100)
    mo = 147.2 * (101.0 - ffmc0) / (59.5 + ffmc0)
    rf = np.maximum(rain - 0.5, 0.0)
    wet = rain > 0.5
    with np.errstate(divide="ignore", invalid="ignore", over="ignore"):
        add = 42.5 * rf * np.exp(-100.0 / (251.0 - mo)) * (1.0 - np.exp(-6.93 / np.where(rf > 0, rf, 1)))
        add = np.where(mo > 150, add + 0.0015 * (mo - 150.0) ** 2 * np.sqrt(rf), add)
    mo = np.where(wet, np.minimum(mo + add, 250.0), mo)

    ed = 0.942 * rh ** 0.679 + 11.0 * np.exp((rh - 100.0) / 10.0) + 0.18 * (21.1 - temp) * (1.0 - np.exp(-0.115 * rh))
    ew = 0.618 * rh ** 0.753 + 10.0 * np.exp((rh - 100.0) / 10.0) + 0.18 * (21.1 - temp) * (1.0 - np.exp(-0.115 * rh))
    ko = 0.424 * (1.0 - (rh / 100.0) ** 1.7) + 0.0694 * np.sqrt(ws_kmh) * (1.0 - (rh / 100.0) ** 8)
    kd = ko * 0.581 * np.exp(0.0365 * temp)
    k1 = 0.424 * (1.0 - ((100.0 - rh) / 100.0) ** 1.7) + 0.0694 * np.sqrt(ws_kmh) * (1.0 - ((100.0 - rh) / 100.0) ** 8)
    kw = k1 * 0.581 * np.exp(0.0365 * temp)
    m = np.where(mo > ed, ed + (mo - ed) * 10.0 ** (-kd),
                 np.where(mo < ew, ew - (ew - mo) * 10.0 ** (-kw), mo))
    return np.clip(59.5 * (250.0 - m) / (147.2 + m), 0.0, 101.0)


def dmc_step(temp, rh, rain, dmc0, month):
    el = DMC_DAYLENGTH_10_30N[month - 1]
    t = np.maximum(temp, -1.1)
    rk = 1.894 * (t + 1.1) * (100.0 - np.clip(rh, 0, 100)) * el * 1e-4
    rw = 0.92 * rain - 1.27
    wmi = 20.0 + 280.0 / np.exp(0.023 * dmc0)
    with np.errstate(divide="ignore", invalid="ignore"):
        b = np.where(dmc0 <= 33, 100.0 / (0.5 + 0.3 * dmc0),
                     np.where(dmc0 <= 65, 14.0 - 1.3 * np.log(np.maximum(dmc0, 1e-6)),
                              6.2 * np.log(np.maximum(dmc0, 1e-6)) - 17.2))
        wmr = wmi + 1000.0 * rw / (48.77 + b * rw)
        pr = 43.43 * (5.6348 - np.log(np.maximum(wmr - 20.0, 1e-6)))
    pr = np.where(rain > 1.5, np.maximum(pr, 0.0), dmc0)
    return np.maximum(pr + rk, 0.0)


def dc_step(temp, rain, dc0):
    t = np.maximum(temp, -2.8)
    pe = np.maximum((0.36 * (t + 2.8) + DC_DAYLENGTH_EQUATOR) / 2.0, 0.0)
    rw = 0.83 * rain - 1.27
    smi = 800.0 * np.exp(-dc0 / 400.0)
    with np.errstate(divide="ignore", invalid="ignore"):
        dr = dc0 - 400.0 * np.log(1.0 + 3.937 * np.maximum(rw, 0) / smi)
    dr = np.where(rain > 2.8, np.maximum(dr, 0.0), dc0)
    return np.maximum(dr + pe, 0.0)


def isi_calc(ffmc, ws_kmh):
    fm = 147.2 * (101.0 - ffmc) / (59.5 + ffmc)
    sf = 19.115 * np.exp(-0.1386 * fm) * (1.0 + fm ** 5.31 / 4.93e7)
    return sf * np.exp(0.05039 * ws_kmh)


def bui_calc(dmc, dc):
    with np.errstate(divide="ignore", invalid="ignore"):
        a = 0.8 * dc * dmc / (dmc + 0.4 * dc)
        b = dmc - (1.0 - 0.8 * dc / (dmc + 0.4 * dc)) * (0.92 + (0.0114 * dmc) ** 1.7)
    bui = np.where(dmc <= 0.4 * dc, a, b)
    return np.where((dmc == 0) & (dc == 0), 0.0, np.maximum(np.nan_to_num(bui), 0.0))


def fwi_calc(isi, bui):
    bb = np.where(bui <= 80, 0.1 * isi * (0.626 * bui ** 0.809 + 2.0),
                  0.1 * isi * (1000.0 / (25.0 + 108.64 * np.exp(-0.023 * bui))))
    with np.errstate(divide="ignore", invalid="ignore"):
        s = np.exp(2.72 * (0.434 * np.log(np.maximum(bb, 1e-9))) ** 0.647)
    return np.where(bb <= 1.0, bb, s)


FWI_CATS = [  # Clases genéricas del Servicio Forestal Canadiense
    (5, "Bajo"), (10, "Moderado"), (20, "Alto"), (30, "Muy alto"), (np.inf, "Extremo"),
]


def category(value, cats):
    """Nombre de la categoría para un valor escalar."""
    if value is None or not np.isfinite(value):
        return "Sin dato"
    for limit, name in cats:
        if value < limit:
            return name
    return cats[-1][1]
