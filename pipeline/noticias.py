"""Noticias semanales desde un Formulario de Google.

Uso:  python pipeline/noticias.py      (se corre en cada actualización del sitio)

Los profesores llenan un Formulario de Google; las respuestas caen en una hoja de cálculo.
El director marca la columna "Publicar" (Sí / X) en las que aprueba, y la hoja se publica
en la web como CSV. Este programa lee ese CSV (URL en data/sitio.json → "noticias_csv"),
toma solo las filas aprobadas, limpia el texto y escribe data/noticias.json.

Artículo de la semana: si el director marca la columna "Artículo de la semana" (Sí / X / casilla)
en una fila, ese envío pasa al recuadro destacado de la sección Ciencia y Academia
(data/semana.json). La semana es la del día en que el sistema ve la marca por primera vez,
y queda guardada en data/semana_estado.json para que no cambie en las corridas siguientes.

La guía paso a paso está en pipeline/README.md y en documentos/.
Si no hay URL configurada, se escribe una lista vacía: el programa nunca inventa noticias.
"""
import csv
import hashlib
import html
import io
import json
import re
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
SITIO = ROOT / "data" / "sitio.json"
OUT = ROOT / "data" / "noticias.json"
OUT_SEMANA = ROOT / "data" / "semana.json"
ESTADO_SEMANA = ROOT / "data" / "semana_estado.json"
MAX_SEMANAS = 12
COL_TZ = timezone(timedelta(hours=-5))
MAX_ITEMS = 60

# Encabezados aceptados (sin tildes ni mayúsculas) → campo de salida
CAMPOS = {
    "marca temporal": "marca", "timestamp": "marca",
    "titulo": "titulo", "titular": "titulo",
    "resumen": "resumen", "resumen corto": "resumen", "entradilla": "resumen",
    "texto": "texto", "texto completo": "texto", "contenido": "texto", "cuerpo": "texto",
    "autor": "autor", "nombre del autor": "autor", "autor o autores": "autor", "autores": "autor",
    "afiliacion": "afiliacion", "programa o dependencia": "afiliacion", "dependencia": "afiliacion",
    "tipo de publicacion": "categoria", "categoria": "categoria", "tipo": "categoria",
    "enlace": "enlace", "enlace externo": "enlace", "enlace al articulo": "enlace", "url": "enlace",
    "imagen": "imagen", "imagen de portada": "imagen", "foto": "imagen",
    "fecha de publicacion": "fecha", "fecha": "fecha",
    "publicar": "publicar", "aprobado": "publicar",
    "revista": "revista", "revista o editorial": "revista",
    "ano": "anio", "ano del articulo": "anio", "ano de publicacion del articulo": "anio",
    "palabras clave": "temas", "temas": "temas",
    "articulo de la semana": "semana", "destacar": "semana",
}
SI = {"si", "sí", "x", "true", "verdadero", "1", "yes", "aprobado", "publicar"}


def norm(s):
    s = unicodedata.normalize("NFD", (s or "").strip().lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]+", " ", s)).strip()


def campo(header):
    h = norm(header)
    if h in CAMPOS:
        return CAMPOS[h]
    for k, v in CAMPOS.items():      # p. ej. "Título de la noticia" → titulo
        if h.startswith(k + " "):
            return v
    return None


def limpio(s, max_len=None):
    s = html.unescape(re.sub(r"<[^>]+>", " ", s or ""))
    s = re.sub(r"[ \t]+", " ", s.replace("\r", "")).strip()
    s = re.sub(r"\n{3,}", "\n\n", s)
    if max_len and len(s) > max_len:
        s = s[:max_len].rsplit(" ", 1)[0] + "…"
    return s


def url_segura(u):
    u = (u or "").strip()
    return u if re.match(r"^https?://", u, re.I) else ""


def imagen(u):
    """Acepta URL directa o enlace de Google Drive (se convierte a miniatura pública)."""
    u = url_segura(u.split(",")[0] if u else "")
    m = re.search(r"drive\.google\.com/(?:file/d/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{20,})", u)
    if m:
        return f"https://drive.google.com/thumbnail?id={m.group(1)}&sz=w1200"
    return u


def fecha_iso(s):
    s = (s or "").strip()
    for fmt in ("%d/%m/%Y %H:%M:%S", "%d/%m/%Y", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d", "%m/%d/%Y %H:%M:%S", "%m/%d/%Y"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            pass
    return ""


def categoria(s):
    return "Artículo de investigación" if "investig" in norm(s) or "articulo" in norm(s) else "Noticia"


MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
         "septiembre", "octubre", "noviembre", "diciembre"]
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
          "September", "October", "November", "December"]


def semana_texto(lunes):
    """Rango lunes–domingo en español e inglés: '28 de diciembre de 2026 al 3 de enero de 2027'."""
    d = lunes + timedelta(days=6)
    if lunes.year != d.year:
        es = f"{lunes.day} de {MESES[lunes.month-1]} de {lunes.year} al {d.day} de {MESES[d.month-1]} de {d.year}"
        en = f"{MONTHS[lunes.month-1]} {lunes.day}, {lunes.year} – {MONTHS[d.month-1]} {d.day}, {d.year}"
    elif lunes.month != d.month:
        es = f"{lunes.day} de {MESES[lunes.month-1]} al {d.day} de {MESES[d.month-1]} de {d.year}"
        en = f"{MONTHS[lunes.month-1]} {lunes.day} – {MONTHS[d.month-1]} {d.day}, {d.year}"
    else:
        es = f"{lunes.day} al {d.day} de {MESES[d.month-1]} de {d.year}"
        en = f"{MONTHS[d.month-1]} {lunes.day}–{d.day}, {d.year}"
    return es, en


def anio(*textos):
    for t in textos:
        m = re.search(r"\b(19[5-9]\d|20\d\d)\b", t or "")
        if m:
            return int(m.group(1))
    return None


def temas(s):
    partes = [limpio(t, 40) for t in re.split(r"[,;\n]", s or "")]
    return [t for t in partes if t][:5]


def articulos_semana(filas, hoy):
    """Filas marcadas en "Artículo de la semana" → lista para el recuadro destacado (más reciente primero)."""
    estado = {}
    if ESTADO_SEMANA.exists():
        try:
            estado = json.loads(ESTADO_SEMANA.read_text(encoding="utf-8"))
        except ValueError:
            estado = {}
    items, vistos = [], {}
    for orden, d in enumerate(filas):
        if norm(d.get("semana", "")) not in {norm(x) for x in SI}:
            continue
        titulo = limpio(d.get("titulo"), 200)
        resumen = limpio(d.get("resumen"), 900) or limpio(d.get("texto"), 600)
        if not titulo or not resumen:
            continue
        f = fecha_iso(d.get("fecha")) or fecha_iso(d.get("marca"))
        key = hashlib.sha1((titulo + f).encode("utf-8")).hexdigest()[:10]
        visto = estado.get(key) or hoy.isoformat()
        vistos[key] = visto
        lunes = datetime.strptime(visto, "%Y-%m-%d").date()
        lunes -= timedelta(days=lunes.weekday())
        es, en = semana_texto(lunes)
        revista = limpio(d.get("revista"), 200)
        items.append({
            "id": key, "inicio": lunes.isoformat(), "orden": orden,
            "semana": es, "semana_en": en,
            "titulo": titulo,
            "autores": limpio(d.get("autor"), 300),
            "revista": revista,
            "anio": anio(d.get("anio"), revista),
            "url": url_segura(d.get("enlace")),
            "resumen": resumen,
            "temas": temas(d.get("temas")),
        })
    # Si se desmarca una fila, se olvida su semana; si se vuelve a marcar, cuenta desde ese día.
    ESTADO_SEMANA.write_text(json.dumps(vistos, ensure_ascii=False, indent=1), encoding="utf-8")
    items.sort(key=lambda x: (x["inicio"], x["orden"]), reverse=True)
    for x in items:
        del x["orden"]
    return items[:MAX_SEMANAS]


def main():
    cfg = json.loads(SITIO.read_text(encoding="utf-8")) if SITIO.exists() else {}
    url = (cfg.get("noticias_csv") or "").strip()
    items, semana = [], []
    if url:
        r = requests.get(url, timeout=60)
        r.raise_for_status()
        r.encoding = "utf-8"
        rows = list(csv.reader(io.StringIO(r.text)))
        if rows:
            cols = [campo(h) for h in rows[0]]
            filas = []
            for row in rows[1:]:
                d = {}
                for c, v in zip(cols, row):
                    if c and v.strip() and c not in d:
                        d[c] = v
                filas.append(d)
            semana = articulos_semana(filas, datetime.now(COL_TZ).date())
            for d in filas:
                if norm(d.get("publicar", "")) not in {norm(x) for x in SI}:
                    continue
                titulo = limpio(d.get("titulo"), 200)
                texto = limpio(d.get("texto"), 8000)
                if not titulo or not texto:
                    continue
                f = fecha_iso(d.get("fecha")) or fecha_iso(d.get("marca"))
                items.append({
                    "id": hashlib.sha1((titulo + f).encode("utf-8")).hexdigest()[:10],
                    "fecha": f,
                    "titulo": titulo,
                    "resumen": limpio(d.get("resumen"), 400) or limpio(texto, 280),
                    "texto": texto,
                    "autor": limpio(d.get("autor"), 200),
                    "afiliacion": limpio(d.get("afiliacion"), 200),
                    "categoria": categoria(d.get("categoria")),
                    "enlace": url_segura(d.get("enlace")),
                    "imagen": imagen(d.get("imagen")),
                })
        items.sort(key=lambda x: x["fecha"], reverse=True)
        items = items[:MAX_ITEMS]
    gen = datetime.now(COL_TZ).isoformat(timespec="minutes")
    OUT.write_text(json.dumps({"generated": gen, "items": items}, ensure_ascii=False, indent=1), encoding="utf-8")
    OUT_SEMANA.write_text(json.dumps({"generated": gen, "items": semana}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(items)} noticias publicadas y {len(semana)} artículos de la semana → {OUT.parent}" + ("" if url else " (sin URL configurada en data/sitio.json)"))


if __name__ == "__main__":
    main()
