"""Reducción de escala estadística: del modelo global (~11 km) a la malla de ~1 km.

Método (ver METODOLOGIA.md):
1. Interpolación bilineal de cada variable desde los 4 puntos vecinos del modelo.
2. Corrección por altura con la diferencia entre la elevación real de la celda
   (DEM de 90 m) y la elevación interpolada del modelo:
     - temperatura: gradiente térmico vertical (−6.5 °C/km)
     - punto de rocío: −1.8 °C/km, y la humedad se recalcula con temperatura y rocío
     - índice UV: +7 % por cada 1000 m
3. El viento se interpola por componentes (u, v) para la dirección y por módulo
   para la velocidad.
"""
import numpy as np

import config
from grid import interp
from indices import rh_from_dewpoint


def wind_to_uv(speed, direction_from):
    rad = np.deg2rad(direction_from)
    return -speed * np.sin(rad), -speed * np.cos(rad)


def uv_to_dir(u, v):
    return (np.rad2deg(np.arctan2(-u, -v)) + 360.0) % 360.0


class Downscaler:
    def __init__(self, corners, weights, z_points, z_src):
        self.c = corners
        self.w = weights
        self.dz = z_points - interp(z_src, corners, weights)

    def scalar(self, field):
        return interp(field, self.c, self.w)

    def temperature(self, t):
        return self.scalar(t) + config.LAPSE_RATE * self.dz

    def humidity(self, t_down, td):
        td_down = np.minimum(self.scalar(td) + config.DEWPOINT_LAPSE * self.dz, t_down)
        return rh_from_dewpoint(t_down, td_down), td_down

    def wind(self, speed, direction):
        u, v = wind_to_uv(speed, direction)
        return np.maximum(self.scalar(speed), 0.0), uv_to_dir(self.scalar(u), self.scalar(v))

    def uv_index(self, uvi):
        return np.maximum(self.scalar(uvi) * (1.0 + config.UV_ALTITUDE_GAIN * self.dz), 0.0)

    def all(self, d):
        """Reduce de escala todas las variables. d: dict de arreglos (n_t, n_src)."""
        t = self.temperature(d["temperature_2m"])
        rh, td = self.humidity(t, d["dew_point_2m"])
        ws, wd = self.wind(d["wind_speed_10m"], d["wind_direction_10m"])
        return {
            "temp": t, "rh": rh, "dewpoint": td, "wind": ws, "wind_dir": wd,
            "gusts": np.maximum(self.scalar(d["wind_gusts_10m"]), 0.0),
            "precip": np.maximum(self.scalar(d["precipitation"]), 0.0),
            "pressure": self.scalar(d["pressure_msl"]),
            "radiation": np.maximum(self.scalar(d["shortwave_radiation"]), 0.0),
            "uv": self.uv_index(d["uv_index"]),
            "cloud": np.clip(self.scalar(d["cloud_cover"]), 0, 100),
        }
