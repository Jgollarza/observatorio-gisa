/* =========================================================
   Opción C — idioma (ES / EN / WAY) y tema (claro / oscuro)
   Se carga en <head>, antes que el resto, para aplicar el tema
   sin parpadeo. Expone window.GI para los demás scripts:
     GI.lang      "es" | "en" | "guc" (elegido por el visitante)
     GI.ui        "es" | "en"  (idioma en que se muestra la interfaz;
                  wayuunaiki usa el español hasta que haya traducción)
     GI.T(s)      traduce un texto fijo (clave = texto en español)
     GI.L(es,en)  elige entre dos versiones según el idioma
     GI.loc       "es-CO" | "en-US" para Intl / toLocaleString
     GI.num(v,d)  número con el separador decimal del idioma
     GI.on(fn)    avisa cuando cambia el idioma
     GI.theme     "dark" | "light";  GI.onTheme(fn)
   Traducciones: i18n/en.json ("strings": texto en español → inglés).
   El wayuunaiki NO se traduce automáticamente: i18n/guc.json guarda
   cada texto con su versión en español e inglés y un campo "guc"
   vacío para que lo completen hablantes de la lengua.
   ========================================================= */
(function () {
  const KL = "obs-lang", KT = "obs-theme";
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } };
  const root = document.documentElement;

  /* ---------- Tema ---------- */
  const sysLight = window.matchMedia && matchMedia("(prefers-color-scheme: light)").matches;
  let theme = get(KT) || (sysLight ? "light" : "dark");
  root.dataset.theme = theme;
  const themeFns = [];

  /* ---------- Idioma ---------- */
  const qLang = new URLSearchParams(location.search).get("lang");
  let lang = ["es", "en", "guc"].includes(qLang) ? qLang : (get(KL) || ((navigator.language || "es").startsWith("es") ? "es" : "es"));
  if (!["es", "en", "guc"].includes(lang)) lang = "es";
  let EN = {}, PAT = [], GUC = {};
  const langFns = [];

  const GI = {
    get lang() { return lang; },
    get ui() { return lang === "en" ? "en" : "es"; },
    get loc() { return lang === "en" ? "en-US" : "es-CO"; },
    get theme() { return theme; },
    T(s) {
      if (lang === "en") return EN[s] ?? s;
      if (lang === "guc") return GUC[s] || s;
      return s;
    },
    L(es, en) { return lang === "en" ? en : es; },
    num(v, d = 1) {
      if (v == null || Number.isNaN(v)) return "--";
      const s = Number(v).toFixed(d);
      return lang === "en" ? s : s.replace(".", ",");
    },
    on(fn) { langFns.push(fn); },
    onTheme(fn) { themeFns.push(fn); },
    setTheme(t) {
      theme = t; root.dataset.theme = t; put(KT, t);
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "light" ? "#f3eee4" : "#0a1418");
      syncThemeBtn();
      themeFns.forEach((f) => { try { f(t); } catch (e) { console.error(e); } });
    },
    setLang(l) { apply(l, true); },
  };
  window.GI = GI;

  // Diccionarios
  GI.ready = Promise.all([
    fetch("i18n/en.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
    fetch("i18n/guc.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ]).then(([en, guc]) => {
    EN = en.strings || {};
    PAT = (en.patterns || []).map(([re, rep]) => [new RegExp(re), rep]);
    const t = guc.textos || {};
    Object.values(t).forEach((x) => { if (x && x.es && x.guc) GUC[x.es] = x.guc; });
  });

  /* ---------- Traducción de textos ya escritos en la página ---------- */
  // Guarda el original de cada nodo traducido para poder volver al español
  const ORIG = new Map();
  const ATTRS = ["aria-label", "title", "placeholder", "alt"];
  const SKIP = "script,style,code,[data-no-tr],.probe__m,.mlab__n,.pub__title,.pub__meta,.news__body,.news__title,.news__meta,.paper";
  function trText(s) {
    const t = s.trim();
    if (!t) return null;
    let out = GI.T(t);
    if (out === t && lang === "en") {
      for (const [re, rep] of PAT) if (re.test(t)) { out = t.replace(re, rep); break; }
    }
    return out === t ? null : s.replace(t, out);
  }
  function walk(node) {
    if (lang === "es") return;
    if (node.nodeType === 3) {
      const p = node.parentElement;
      if (!p || p.closest(SKIP)) return;
      const tr = trText(node.nodeValue);
      if (tr != null) { if (!ORIG.has(node)) ORIG.set(node, node.nodeValue); node.nodeValue = tr; }
      return;
    }
    if (node.nodeType !== 1 || node.matches(SKIP)) return;
    ATTRS.forEach((a) => {
      const v = node.getAttribute(a);
      if (!v) return;
      const tr = trText(v);
      if (tr != null) { const key = `${a}`; node.__orig = node.__orig || {}; if (!(key in node.__orig)) node.__orig[key] = v; node.setAttribute(a, tr); ORIG.set(node, null); }
    });
    node.childNodes.forEach(walk);
  }
  function restore() {
    ORIG.forEach((v, node) => {
      if (node.nodeType === 3) { if (node.isConnected) node.nodeValue = v; }
      else if (node.__orig) { Object.entries(node.__orig).forEach(([a, val]) => node.setAttribute(a, val)); node.__orig = null; }
    });
    ORIG.clear();
  }
  let mo = null;
  function observe() {
    if (mo || !window.MutationObserver) return;
    mo = new MutationObserver((recs) => {
      if (lang === "es") return;
      mo.disconnect();
      recs.forEach((r) => r.addedNodes.forEach(walk));
      mo.observe(document.body, { childList: true, subtree: true });
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  /* ---------- Aviso de wayuunaiki ---------- */
  function gucNotice(show) {
    document.querySelector(".lang-notice")?.remove();
    if (!show) return;
    const el = document.createElement("div");
    el.className = "lang-notice"; el.setAttribute("role", "status");
    const n = Object.keys(GUC).length;
    el.innerHTML = n
      ? `<b>Wayuunaiki:</b> ${n} textos traducidos; los demás se muestran en español.<button type="button" aria-label="Cerrar aviso">×</button>`
      : `<b>Wayuunaiki.</b> Traducción al wayuunaiki en preparación por hablantes de la lengua. Mientras tanto la página se muestra en español.<button type="button" aria-label="Cerrar aviso">×</button>`;
    el.querySelector("button").addEventListener("click", () => el.remove());
    document.body.appendChild(el);
  }

  function syncLangBtns() {
    document.querySelectorAll(".lang button[data-lang]").forEach((b) => {
      const on = b.dataset.lang === lang;
      b.classList.toggle("is-active", on); b.setAttribute("aria-pressed", on);
    });
  }
  function syncThemeBtn() {
    const b = document.getElementById("themeBtn");
    if (!b) return;
    const light = theme === "light";
    b.setAttribute("aria-pressed", light);
    b.setAttribute("aria-label", lang === "en" ? (light ? "Switch to dark mode" : "Switch to light mode") : (light ? "Cambiar a modo oscuro" : "Cambiar a modo claro"));
    b.title = b.getAttribute("aria-label");
  }

  async function apply(l, user) {
    await GI.ready;
    const changed = l !== lang;
    restore();
    lang = l;
    if (user) put(KL, l);
    root.lang = lang === "en" ? "en" : "es";
    syncLangBtns(); syncThemeBtn();
    if (lang !== "es") walk(document.body);
    gucNotice(lang === "guc" && user);
    if (changed || !user) langFns.forEach((f) => { try { f(lang); } catch (e) { console.error(e); } });
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".lang button[data-lang]").forEach((b) => b.addEventListener("click", () => apply(b.dataset.lang, true)));
    const tb = document.getElementById("themeBtn");
    if (tb) tb.addEventListener("click", () => GI.setTheme(theme === "light" ? "dark" : "light"));
    syncLangBtns(); syncThemeBtn();
    observe();
    if (lang !== "es") apply(lang, false);
    // si el visitante no ha elegido tema, seguir al sistema
    if (!get(KT) && window.matchMedia) matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", (e) => { if (!get(KT)) { theme = e.matches ? "light" : "dark"; root.dataset.theme = theme; syncThemeBtn(); themeFns.forEach((f) => f(theme)); } });
  });
})();
