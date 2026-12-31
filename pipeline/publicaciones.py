"""Lista de publicaciones del director desde OpenAlex (base bibliográfica abierta).

Uso:  python pipeline/publicaciones.py      (conviene correrlo una vez por semana)

Lee los identificadores de autor de data/sitio.json ("openalex_author", varios separados
por "|", porque OpenAlex a veces divide a un mismo autor en varios registros) y escribe
data/publicaciones.json, ordenado del más reciente al más antiguo.

Google Scholar no ofrece una forma oficial de consultar sus datos, por eso se usa OpenAlex,
que reúne Crossref, ORCID y los repositorios. Los autores se copian tal como aparecen en
cada publicación: nunca se cambia el orden ni se omiten nombres, salvo el recorte "et al."
en artículos con muchos autores.
"""
import json
import re
import sys
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
SITIO = ROOT / "data" / "sitio.json"
OUT = ROOT / "data" / "publicaciones.json"
API = "https://api.openalex.org/works"
# Dirección genérica para el "polite pool" de OpenAlex (no es un correo personal)
MAILTO = "observatorio.gisa@example.org"
COL_TZ = timezone(timedelta(hours=-5))
MAX_AUTORES = 8          # con más autores se muestran los 6 primeros + "et al."
TIPOS_EXCLUIDOS = {"paratext", "peer-review", "erratum", "retraction", "editorial", "letter", "other"}
PRIORIDAD_TIPO = {"article": 0, "review": 1, "book-chapter": 2, "book": 2, "dissertation": 3,
                  "preprint": 5, "dataset": 6}


def norm_title(t):
    t = unicodedata.normalize("NFD", (t or "").lower())
    t = "".join(c for c in t if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", " ", t).strip()


def autores(w):
    names = [a["author"]["display_name"] for a in w.get("authorships", []) if a.get("author")]
    if len(names) > MAX_AUTORES:
        return ", ".join(names[:6]) + " et al."
    if len(names) <= 1:
        return names[0] if names else ""
    return ", ".join(names[:-1]) + " y " + names[-1]


def item(w):
    doi = (w.get("doi") or "").replace("https://doi.org/", "")
    loc = w.get("primary_location") or {}
    src = (loc.get("source") or {}).get("display_name") or ""
    url = f"https://doi.org/{doi}" if doi else (loc.get("landing_page_url") or w.get("id"))
    return {
        "title": (w.get("display_name") or w.get("title") or "").strip(),
        "year": w.get("publication_year"),
        "venue": src,
        "authors": autores(w),
        "doi": doi,
        "url": url,
        "cited_by": w.get("cited_by_count", 0),
        "type": w.get("type") or "",
    }


def fetch(author_ids):
    works, cursor = [], "*"
    while cursor:
        r = requests.get(API, params={"filter": "author.id:" + "|".join(author_ids), "per-page": 200,
                                      "cursor": cursor, "mailto": MAILTO}, timeout=60)
        r.raise_for_status()
        j = r.json()
        works += j["results"]
        cursor = j["meta"].get("next_cursor") if j["results"] else None
    return works


def main():
    cfg = json.loads(SITIO.read_text(encoding="utf-8"))
    ids = [s.strip().split("/")[-1] for s in (cfg.get("openalex_author") or "").split("|") if s.strip()]
    if not ids:
        sys.exit("Falta 'openalex_author' en data/sitio.json")
    works = [w for w in fetch(ids) if (w.get("type") or "") not in TIPOS_EXCLUIDOS and w.get("display_name")]
    # Quitar duplicados (preprint + artículo, versiones del mismo trabajo): se queda la mejor versión
    best = {}
    for w in works:
        it = item(w)
        k = norm_title(it["title"])
        rank = (PRIORIDAD_TIPO.get(it["type"], 4), 0 if it["doi"] else 1, -(it["cited_by"] or 0))
        if k not in best or rank < best[k][0]:
            best[k] = (rank, it)
    items = sorted((v[1] for v in best.values()), key=lambda x: (-(x["year"] or 0), x["title"]))
    autor = ""
    try:
        a = requests.get(f"https://api.openalex.org/authors/{ids[0]}", params={"mailto": MAILTO}, timeout=30).json()
        autor = a.get("display_name", "")
    except requests.RequestException:
        pass
    out = {"generated": datetime.now(COL_TZ).isoformat(timespec="minutes"), "fuente": "OpenAlex",
           "autor": autor, "orcid": cfg.get("orcid", ""), "scholar_url": cfg.get("scholar_url", ""),
           "items": items}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(items)} publicaciones ({len(works)} registros en OpenAlex) → {OUT}")


if __name__ == "__main__":
    main()
