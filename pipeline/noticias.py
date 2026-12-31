"""Noticias semanales desde un Formulario de Google.

Uso:  python pipeline/noticias.py      (se corre en cada actualización del sitio)

Los profesores llenan un Formulario de Google; las respuestas caen en una hoja de cálculo.
El director marca la columna "Publicar" (Sí / X) en las que aprueba, y la hoja se publica
en la web como CSV. Este programa lee ese CSV (URL en data/sitio.json → "noticias_csv"),
toma solo las filas aprobadas, limpia el texto y escribe data/noticias.json.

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
        if h.startswith(k + " ") or h.startswith(k):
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


def main():
    cfg = json.loads(SITIO.read_text(encoding="utf-8")) if SITIO.exists() else {}
    url = (cfg.get("noticias_csv") or "").strip()
    items = []
    if url:
        r = requests.get(url, timeout=60)
        r.raise_for_status()
        r.encoding = "utf-8"
        rows = list(csv.reader(io.StringIO(r.text)))
        if rows:
            cols = [campo(h) for h in rows[0]]
            for row in rows[1:]:
                d = {}
                for c, v in zip(cols, row):
                    if c and v.strip() and c not in d:
                        d[c] = v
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
    out = {"generated": datetime.now(COL_TZ).isoformat(timespec="minutes"), "items": items}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(items)} noticias publicadas → {OUT}" + ("" if url else " (sin URL configurada en data/sitio.json)"))


if __name__ == "__main__":
    main()
