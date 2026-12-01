/* =========================================================
   Idiomas: español (base) y wayuunaiki (código ISO 639-3: guc)
   Los textos traducibles llevan el atributo data-i18n="clave".
   Las traducciones viven en i18n/guc.json; una clave sin traducir
   se muestra en español. Las traducciones deben hacerlas hablantes
   nativos o traductores certificados de wayuunaiki.
   ========================================================= */
(function () {
  const KEY = "obs-lang";
  let dict = null;

  function store(v) { try { localStorage.setItem(KEY, v); } catch (e) { /* sin almacenamiento */ } }
  function read() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }

  async function loadDict() {
    if (dict) return dict;
    try { dict = (await (await fetch("i18n/guc.json", { cache: "no-cache" })).json()).textos || {}; }
    catch (e) { dict = {}; }
    return dict;
  }

  function notice(done, total) {
    document.querySelector(".lang-notice")?.remove();
    const el = document.createElement("div");
    el.className = "lang-notice";
    el.setAttribute("role", "status");
    el.innerHTML = done === 0
      ? `<b>Wayuunaiki en preparación.</b> Esta versión se publicará cuando la traducción, hecha por hablantes de la lengua, esté lista. Mientras tanto la página se muestra en español.<br><button type="button">Entendido</button>`
      : `<b>Wayuunaiki:</b> ${done} de ${total} textos traducidos. Los demás se muestran en español.<br><button type="button">Entendido</button>`;
    el.querySelector("button").addEventListener("click", () => el.remove());
    document.body.appendChild(el);
  }

  async function apply(lang) {
    const els = document.querySelectorAll("[data-i18n]");
    els.forEach((el) => { if (!el.dataset.es) el.dataset.es = el.textContent; });
    document.querySelectorAll(".lang button").forEach((b) => {
      const on = b.dataset.lang === lang;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on);
    });
    if (lang === "guc") {
      const d = await loadDict();
      let done = 0;
      els.forEach((el) => {
        const t = d[el.dataset.i18n]?.guc;
        if (t) { el.textContent = t; done++; } else el.textContent = el.dataset.es;
      });
      document.documentElement.lang = done ? "guc" : "es";
      notice(done, els.length);
    } else {
      els.forEach((el) => (el.textContent = el.dataset.es));
      document.documentElement.lang = "es";
      document.querySelector(".lang-notice")?.remove();
    }
    store(lang);
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => apply(b.dataset.lang)));
    if (read() === "guc") apply("guc");
  });
})();
