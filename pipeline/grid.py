"""Mallas, máscara del departamento, elevación e interpolación bilineal."""
import json
import time

import numpy as np
import requests

import config


# ---------------------------------------------------------------------------
# Mallas
# ---------------------------------------------------------------------------
def source_grid():
    """Malla regular del modelo global (lat, lon) sobre la caja de La Guajira."""
    b = config.BBOX
    lats = np.round(np.arange(b["lat_min"], b["lat_max"] + 1e-9, config.SRC_RES), 4)
    lons = np.round(np.arange(b["lon_min"], b["lon_max"] + 1e-9, config.SRC_RES), 4)
    return lats, lons


def guajira_polygon():
    gj = json.loads(config.GUAJIRA_GEOJSON.read_text(encoding="utf8"))
    geom = gj["features"][0]["geometry"]
    rings = geom["coordinates"] if geom["type"] == "Polygon" else [r for p in geom["coordinates"] for r in p]
    return [np.asarray(r, dtype=float) for r in rings]


def points_in_polygon(lon, lat, rings):
    """Prueba de punto en polígono (par-impar) vectorizada. Admite huecos."""
    inside = np.zeros(lon.shape, dtype=bool)
    for ring in rings:
        x0, y0 = ring[:-1, 0], ring[:-1, 1]
        x1, y1 = ring[1:, 0], ring[1:, 1]
        for xa, ya, xb, yb in zip(x0, y0, x1, y1):
            cond = (ya > lat) != (yb > lat)
            with np.errstate(divide="ignore", invalid="ignore"):
                xint = xa + (lat - ya) * (xb - xa) / (yb - ya)
            inside ^= cond & (lon < xint)
    return inside


def target_grid():
    """Malla fina (≈1 km) limitada al departamento.

    Devuelve un diccionario con la definición de la malla rectangular y los
    índices de las celdas que caen dentro de La Guajira.
    """
    rings = guajira_polygon()
    allpts = np.concatenate(rings)
    lon_min, lat_min = allpts.min(axis=0)
    lon_max, lat_max = allpts.max(axis=0)
    r = config.DST_RES
    lon0 = np.floor(lon_min / r) * r
    lat0 = np.floor(lat_min / r) * r
    nx = int(np.ceil((lon_max - lon0) / r)) + 1
    ny = int(np.ceil((lat_max - lat0) / r)) + 1
    lons = lon0 + (np.arange(nx) + 0.5) * r       # centros de celda
    lats = lat0 + (np.arange(ny) + 0.5) * r
    LON, LAT = np.meshgrid(lons, lats)              # forma (ny, nx), fila 0 = sur
    mask = points_in_polygon(LON, LAT, rings)
    idx = np.flatnonzero(mask.ravel())
    return {
        "lon0": float(lon0), "lat0": float(lat0), "res": r, "nx": nx, "ny": ny,
        "idx": idx, "lon": LON.ravel()[idx], "lat": LAT.ravel()[idx],
    }


# ---------------------------------------------------------------------------
# Elevación desde las teselas públicas "Terrain Tiles" de AWS (formato Terrarium,
# basadas en SRTM y otros DEM). Zoom 10 ≈ 150 m por píxel en La Guajira.
# El mosaico se descarga una sola vez y se guarda en caché.
# ---------------------------------------------------------------------------
TERRAIN_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
TERRAIN_Z = 10


def _tile_xy(lat, lon, z):
    n = 2 ** z
    x = (lon + 180.0) / 360.0 * n
    lr = np.deg2rad(lat)
    y = (1.0 - np.log(np.tan(lr) + 1.0 / np.cos(lr)) / np.pi) / 2.0 * n
    return x, y


def _terrain_mosaic():
    from io import BytesIO
    from PIL import Image

    path = config.CACHE_DIR / f"terrain_z{TERRAIN_Z}.npz"
    if path.exists():
        d = np.load(path)
        return d["elev"], int(d["x0"]), int(d["y0"])
    b = config.BBOX
    xa, ya = _tile_xy(b["lat_max"], b["lon_min"], TERRAIN_Z)
    xb, yb = _tile_xy(b["lat_min"], b["lon_max"], TERRAIN_Z)
    x0, x1, y0, y1 = int(xa), int(xb), int(ya), int(yb)
    mosaic = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), dtype=np.float32)
    for ty in range(y0, y1 + 1):
        for tx in range(x0, x1 + 1):
            for attempt in range(4):
                try:
                    r = requests.get(TERRAIN_URL.format(z=TERRAIN_Z, x=tx, y=ty), timeout=60)
                    r.raise_for_status()
                    break
                except requests.RequestException:
                    if attempt == 3:
                        raise
                    time.sleep(3)
            rgb = np.asarray(Image.open(BytesIO(r.content)).convert("RGB"), dtype=np.float32)
            elev = rgb[..., 0] * 256.0 + rgb[..., 1] + rgb[..., 2] / 256.0 - 32768.0
            mosaic[(ty - y0) * 256:(ty - y0 + 1) * 256, (tx - x0) * 256:(tx - x0 + 1) * 256] = elev
    np.savez_compressed(path, elev=mosaic, x0=x0, y0=y0)
    return mosaic, x0, y0


def terrain_elevation(lats, lons, cell=None):
    """Elevación (m) en cada punto; si se da `cell` (grados), promedia 3×3 subpuntos de la celda."""
    mosaic, x0, y0 = _terrain_mosaic()
    offs = [0.0] if cell is None else [-cell / 3, 0.0, cell / 3]
    acc = np.zeros(len(lats))
    for dy in offs:
        for dx in offs:
            x, y = _tile_xy(lats + dy, lons + dx, TERRAIN_Z)
            px = np.clip(((x - x0) * 256).astype(int), 0, mosaic.shape[1] - 1)
            py = np.clip(((y - y0) * 256).astype(int), 0, mosaic.shape[0] - 1)
            acc += mosaic[py, px]
    elev = acc / (len(offs) ** 2)
    return np.maximum(elev, 0.0)   # el mar queda en 0 m


# Método anterior (API de elevación de Open-Meteo). Se conserva para puntos sueltos;
# su plan gratuito limita las consultas por minuto, por eso no se usa para la malla.
def fetch_elevation(lats, lons, cache_name):
    config.CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path = config.CACHE_DIR / f"{cache_name}.npy"
    key_path = config.CACHE_DIR / f"{cache_name}.key"
    key = f"{len(lats)}:{float(np.sum(lats)):.4f}:{float(np.sum(lons)):.4f}"
    if path.exists() and key_path.exists() and key_path.read_text() == key:
        return np.load(path)
    out = np.empty(len(lats))
    for i in range(0, len(lats), 100):
        la = ",".join(f"{v:.4f}" for v in lats[i:i + 100])
        lo = ",".join(f"{v:.4f}" for v in lons[i:i + 100])
        for attempt in range(5):
            try:
                r = requests.get("https://api.open-meteo.com/v1/elevation",
                                 params={"latitude": la, "longitude": lo}, timeout=60)
                r.raise_for_status()
                out[i:i + 100] = r.json()["elevation"]
                break
            except Exception:
                if attempt == 4:
                    raise
                time.sleep(3 * (attempt + 1))
        time.sleep(0.15)
    out = np.where(np.isfinite(out), out, 0.0)
    np.save(path, out)
    key_path.write_text(key)
    return out


# ---------------------------------------------------------------------------
# Interpolación bilineal de la malla de origen a puntos arbitrarios
# ---------------------------------------------------------------------------
def bilinear_weights(src_lats, src_lons, lat, lon):
    """Índices y pesos para interpolar de una malla regular (lat, lon) a los puntos dados."""
    dlat = src_lats[1] - src_lats[0]
    dlon = src_lons[1] - src_lons[0]
    fy = np.clip((lat - src_lats[0]) / dlat, 0, len(src_lats) - 1.000001)
    fx = np.clip((lon - src_lons[0]) / dlon, 0, len(src_lons) - 1.000001)
    j0 = np.floor(fy).astype(int)
    i0 = np.floor(fx).astype(int)
    wy = fy - j0
    wx = fx - i0
    nx = len(src_lons)
    corners = [j0 * nx + i0, j0 * nx + i0 + 1, (j0 + 1) * nx + i0, (j0 + 1) * nx + i0 + 1]
    weights = [(1 - wy) * (1 - wx), (1 - wy) * wx, wy * (1 - wx), wy * wx]
    return corners, weights


def interp(field, corners, weights):
    """field: (..., n_src) → (..., n_pts)."""
    out = 0.0
    for c, w in zip(corners, weights):
        out = out + field[..., c] * w
    return out
