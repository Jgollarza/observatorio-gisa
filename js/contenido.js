/* =========================================================
   Opción C — contenido editable y archivos generados
   Lee archivos que se actualizan sin tocar el código:
     data/sitio.json                       ajustes del sitio (cuentas, enlaces)
     data/noticias.json                    noticias del formulario de Google
     data/publicaciones.json               artículos (OpenAlex / ORCID)
     data/descargas/indice.json            archivos de datos descargables
     data/model/latest/resumen_diario.json resumen del pronóstico del día
   Si un archivo no existe, la sección muestra un estado vacío.
   Todo el texto que llega de esos archivos se inserta como texto
   (textContent), nunca como HTML.
   ========================================================= */
(function () {
  const GI = window.GI || { ui: "es", loc: "es-CO", L: (a) => a, T: (x) => x, on() {}, ready: Promise.resolve() };
  const L = (a, b) => GI.L(a, b);
  const $ = (s) => document.querySelector(s);
  const getJSON = async (u) => { const r = await fetch(u, { cache: "no-cache" }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
  // Crea un elemento con texto (sin HTML)
  function el(tag, cls, text, attrs) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (attrs) Object.entries(attrs).forEach(([k, v]) => { if (v != null && v !== "") e.setAttribute(k, v); });
    return e;
  }
  // Solo enlaces http(s) o rutas relativas del propio sitio
  const safeURL = (u) => { if (!u) return null; const s = String(u).trim(); return /^https?:\/\//i.test(s) || /^(data|assets)\//.test(s) ? s : null; };
  const fmtDate = (iso) => { const d = new Date(iso.length <= 10 ? iso + "T12:00:00" : iso); return Number.isNaN(+d) ? iso : d.toLocaleDateString(GI.loc, { day: "numeric", month: "long", year: "numeric" }); };
  const fmtBytes = (b) => (b == null ? "" : b < 1024 * 1024 ? `${GI.num ? GI.num(b / 1024, 0) : Math.round(b / 1024)} KB` : `${GI.num ? GI.num(b / 1048576, 1) : (b / 1048576).toFixed(1)} MB`);

  const S = { sitio: {}, news: null, newsFilter: "all", pubs: null, pubQuery: "", dl: null, daily: null };

  /* ---------- Ajustes del sitio y contador de visitas ---------- */
  async function loadSitio() {
    try { S.sitio = await getJSON("data/sitio.json"); } catch (e) { S.sitio = {}; }
    const gc = (S.sitio.goatcounter || "").trim();
    if (/^[a-z0-9-]+$/i.test(gc) && !document.querySelector("script[data-goatcounter]")) {
      const sc = document.createElement("script");
      sc.async = true; sc.src = "https://gc.zgo.at/count.js";
      sc.dataset.goatcounter = `https://${gc}.goatcounter.com/count`;
      document.head.appendChild(sc);
      const a = $("#statsLink");
      if (a) { a.href = `https://${gc}.goatcounter.com`; a.hidden = false; }
    }
    const sch = safeURL(S.sitio.scholar_url);
    if (sch) { const b = $("#scholarBtn"); if (b) { b.href = sch; b.hidden = false; } }
    const orc = ((S.sitio.orcid || "").trim().match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/) || [""])[0];
    if (orc) { const b = $("#orcidBtn"); if (b) { b.href = `https://orcid.org/${orc}`; b.hidden = false; } }
    const mail = (S.sitio.contacto || "").trim();
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) { const c = $("#contactMail"); if (c) { c.textContent = mail; c.hidden = false; } }
    const form = safeURL(S.sitio.formulario_noticias);
    if (form) { const f = $("#newsFormLink"); if (f) { f.href = form; f.hidden = false; } }
  }

  /* ---------- Resumen del pronóstico del día ---------- */
  async function loadDaily() {
    try { S.daily = await getJSON("data/model/latest/resumen_diario.json"); } catch (e) { S.daily = null; }
    renderDaily();
  }
  function renderDaily() {
    const box = $("#dailySummary");
    if (!box) return;
    const d = S.daily && (S.daily[GI.ui] || S.daily.es);
    box.hidden = !d;
    if (!d) return;
    box.querySelector(".ds__title").textContent = d.titulo || "";
    box.querySelector(".ds__text").textContent = d.texto || "";
    const ul = box.querySelector(".ds__points");
    ul.replaceChildren(...(d.puntos || []).map((p) => el("li", null, p)));
    const when = S.daily.generated ? new Date(S.daily.generated).toLocaleString(GI.loc, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";
    box.querySelector(".ds__when").textContent = when ? L(`Corrida del ${when}`, `Model run ${when}`) : "";
  }

  /* ---------- Noticias ---------- */
  async function loadNews() {
    try { S.news = (await getJSON("data/noticias.json")).items || []; } catch (e) { S.news = []; }
    S.news.sort((a, b) => String(b.fecha || "").localeCompare(String(a.fecha || "")));
    renderNews();
  }
  const isResearch = (n) => /investig|research|art[ií]culo/i.test(n.categoria || "");
  function renderNews() {
    const box = $("#newsList");
    if (!box || !S.news) return;
    document.querySelectorAll("#newsFilters button").forEach((b) => { const on = b.dataset.f === S.newsFilter; b.classList.toggle("is-active", on); b.setAttribute("aria-pressed", on); });
    const list = S.news.filter((n) => S.newsFilter === "all" || (S.newsFilter === "research" ? isResearch(n) : !isResearch(n)));
    if (!list.length) {
      const empty = el("div", "news-empty");
      empty.append(el("p", "news-empty__t", S.news.length ? L("No hay publicaciones en esta categoría todavía.", "There are no posts in this category yet.") : L("Pronto publicaremos las primeras noticias del grupo.", "The group's first news will be published soon.")));
      empty.append(el("p", "muted small", L("Los profesores del grupo GISA publican aquí noticias y artículos de investigación cada semana.", "GISA faculty publish news and research articles here every week.")));
      box.replaceChildren(empty);
      return;
    }
    box.replaceChildren(...list.map(newsCard));
  }
  function newsCard(n) {
    const art = el("article", "news");
    const img = safeURL(n.imagen);
    if (img) {
      const fig = el("div", "news__img");
      const im = el("img", null, null, { src: img, alt: "", loading: "lazy", referrerpolicy: "no-referrer" });
      im.addEventListener("error", () => fig.remove());
      fig.append(im); art.append(fig);
    }
    const body = el("div", "news__body");
    const top = el("p", "news__meta");
    if (n.categoria) top.append(el("span", "news__cat", n.categoria));
    if (n.fecha) top.append(el("time", null, fmtDate(n.fecha), { datetime: n.fecha }));
    body.append(top);
    body.append(el("h3", "news__title", n.titulo || ""));
    const who = [n.autor, n.afiliacion].filter(Boolean).join(" · ");
    if (who) body.append(el("p", "news__by", who));
    if (n.resumen) body.append(el("p", "news__sum", n.resumen));
    const link = safeURL(n.enlace);
    if (n.texto) {
      const full = el("div", "news__full"); full.hidden = true;
      String(n.texto).split(/\n{2,}|\r\n\r\n/).forEach((p) => full.append(el("p", null, p.trim())));
      const btn = el("button", "news__more", L("Leer más", "Read more"), { type: "button", "aria-expanded": "false" });
      btn.addEventListener("click", () => { full.hidden = !full.hidden; btn.setAttribute("aria-expanded", !full.hidden); btn.textContent = full.hidden ? L("Leer más", "Read more") : L("Leer menos", "Show less"); });
      body.append(full, btn);
    }
    if (link) {
      const a = el("a", "news__link", n.texto ? L("Fuente o documento completo", "Source or full document") : L("Leer más", "Read more"), { href: link, target: "_blank", rel: "noopener" });
      body.append(a);
    }
    art.append(body);
    return art;
  }

  /* ---------- Publicaciones ---------- */
  async function loadPubs() {
    try { const P = await getJSON("data/publicaciones.json"); S.pubs = P; } catch (e) { S.pubs = null; }
    if (!S.pubs || !(S.pubs.items || []).length) return; // se queda la lista de js/data.js (app.js)
    window.__pubsFromJSON = true;
    const sch = safeURL(S.pubs.scholar_url);
    if (sch) { const b = $("#scholarBtn"); if (b) { b.href = sch; b.hidden = false; } }
    $("#pubFilters").replaceChildren();
    const tools = $("#pubTools"); if (tools) tools.hidden = false;
    renderPubs();
  }
  function renderPubs() {
    if (!S.pubs) return;
    const q = S.pubQuery.trim().toLowerCase();
    const items = (S.pubs.items || []).filter((p) => !q || [p.title, p.venue, p.authors, String(p.year || "")].join(" ").toLowerCase().includes(q))
      .sort((a, b) => (b.year || 0) - (a.year || 0) || (b.cited_by || 0) - (a.cited_by || 0));
    const ol = $("#pubList");
    if (!items.length) { ol.replaceChildren(el("li", "muted", L("Ningún artículo coincide con la búsqueda.", "No article matches the search."))); }
    else ol.replaceChildren(...items.map((p) => {
      const li = el("li", "pub");
      li.append(el("div", "pub__year", p.year ? String(p.year) : L("s. f.", "n.d.")));
      const d = el("div");
      const t = el("div", "pub__title");
      const url = safeURL(p.url) || (p.doi ? `https://doi.org/${String(p.doi).replace(/^https?:\/\/doi\.org\//, "")}` : null);
      if (url) t.append(el("a", null, p.title || "", { href: url, target: "_blank", rel: "noopener" })); else t.textContent = p.title || "";
      d.append(t);
      const meta = el("div", "pub__meta");
      if (p.authors) meta.append(document.createTextNode(p.authors));
      if (p.venue) { if (p.authors) meta.append(document.createTextNode(" · ")); meta.append(el("em", null, p.venue)); }
      d.append(meta);
      const extra = [];
      if (p.cited_by != null) extra.push(L(`${p.cited_by} citas`, `${p.cited_by} citations`));
      if (p.doi) extra.push(`DOI ${String(p.doi).replace(/^https?:\/\/doi\.org\//, "")}`);
      if (extra.length) d.append(el("div", "pub__extra", extra.join(" · ")));
      li.append(d);
      return li;
    }));
    const src = $("#pubSource");
    if (src) {
      const when = S.pubs.generated ? fmtDate(S.pubs.generated.slice(0, 10)) : "";
      src.textContent = L(`${items.length} de ${(S.pubs.items || []).length} artículos. Lista actualizada automáticamente desde ${S.pubs.fuente || "OpenAlex"}${when ? ` el ${when}` : ""}.`,
        `${items.length} of ${(S.pubs.items || []).length} articles. List updated automatically from ${S.pubs.fuente || "OpenAlex"}${when ? ` on ${when}` : ""}.`);
    }
  }

  /* ---------- Descargas de datos ---------- */
  async function loadDownloads() {
    try { S.dl = await getJSON("data/descargas/indice.json"); } catch (e) { S.dl = null; }
    renderDownloads();
  }
  function renderDownloads() {
    const box = $("#dlList");
    if (!box) return;
    if (!S.dl || !(S.dl.files || []).length) {
      box.replaceChildren(el("p", "muted", L("Los archivos de datos estarán disponibles después de la próxima corrida del modelo.", "Data files will be available after the next model run.")));
      return;
    }
    const en = GI.ui === "en";
    box.replaceChildren(...S.dl.files.map((f) => {
      const row = el("div", "dl");
      const txt = el("div", "dl__txt");
      txt.append(el("h3", null, (en ? f.titulo_en : f.titulo_es) || f.file));
      const desc = en ? f.descripcion_en : f.descripcion_es;
      if (desc) txt.append(el("p", "muted small", desc));
      const meta = [String(f.file).split(".").pop().toUpperCase(), fmtBytes(f.bytes), f.filas != null ? L(`${f.filas.toLocaleString("es-CO")} filas`, `${f.filas.toLocaleString("en-US")} rows`) : ""].filter(Boolean).join(" · ");
      txt.append(el("p", "dl__meta", meta));
      const safe = String(f.file).replace(/[^\w.\-/]/g, "");
      const a = el("a", "btn btn--sand", L("Descargar", "Download"), { href: `data/descargas/${safe}`, download: safe.split("/").pop() });
      row.append(txt, a);
      return row;
    }));
    const run = S.dl.generated ? new Date(S.dl.generated).toLocaleString(GI.loc, { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";
    const lic = $("#dlLicense");
    if (lic) lic.textContent = (GI.ui === "en" ? S.dl.licencia_en : S.dl.licencia) || L("Datos abiertos con fines académicos, licencia CC BY 4.0.", "Open data for academic use, CC BY 4.0 licence.");
    const cite = $("#dlCite");
    if (cite) cite.textContent = L(`GISA-Uniguajira, Observatorio Atmosférico de La Guajira, modelo de 1 km, corrida del ${run}.`, `GISA-Uniguajira, La Guajira Atmospheric Observatory, 1 km model, run of ${run}.`);
  }

  /* ---------- Inicio ---------- */
  document.addEventListener("DOMContentLoaded", async () => {
    await GI.ready;
    document.querySelectorAll("#newsFilters button").forEach((b) => b.addEventListener("click", () => { S.newsFilter = b.dataset.f; renderNews(); }));
    const q = $("#pubSearch");
    if (q) q.addEventListener("input", (e) => { S.pubQuery = e.target.value; renderPubs(); });
    loadSitio(); loadDaily(); loadNews(); loadPubs(); loadDownloads();
    GI.on(() => { renderDaily(); renderNews(); renderPubs(); renderDownloads(); });
  });
})();
