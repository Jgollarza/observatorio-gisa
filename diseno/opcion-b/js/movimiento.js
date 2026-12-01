/* =========================================================
   Opción B · navegación y movimiento mínimo
   - Enlaces internos (la página usa <base href="../../">, así que
     "#seccion" apuntaría a la raíz: se resuelven aquí)
   - Sin animaciones de contenido: cifras, figuras y gráficas se
     muestran completas desde el primer momento
   ========================================================= */
(function () {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Enlaces internos ---------- */
  function goTo(id, push = true) {
    const el = document.getElementById(id);
    if (!el) return false;
    const nav = document.querySelector(".sections");
    const off = (nav ? nav.offsetHeight : 0) + 8;
    const y = el.getBoundingClientRect().top + window.scrollY - off;
    window.scrollTo({ top: Math.max(y, 0), behavior: reduce ? "auto" : "smooth" });
    if (push) history.replaceState(null, "", location.pathname + location.search + "#" + id);
    return true;
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute("href").slice(1);
    if (!id) return;
    if (goTo(id)) e.preventDefault();
  });
  window.addEventListener("load", () => { if (location.hash.length > 1) setTimeout(() => goTo(location.hash.slice(1), false), 300); });

  /* ---------- Sección activa en la barra ---------- */
  document.addEventListener("DOMContentLoaded", () => {
    const links = Array.from(document.querySelectorAll(".sections__links a"));
    const map = new Map(links.map((a) => [a.getAttribute("href").slice(1), a]));
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        links.forEach((l) => l.removeAttribute("aria-current"));
        const a = map.get(en.target.id);
        if (a) {
          a.setAttribute("aria-current", "true");
          const bar = a.parentElement;
          if (bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: a.offsetLeft - 16, behavior: reduce ? "auto" : "smooth" });
        }
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    map.forEach((_a, id) => { const s = document.getElementById(id); if (s) io.observe(s); });

    // Sombra fina de la barra cuando se despega de la cabecera
    const nav = document.querySelector(".sections");
    const sentinel = document.querySelector(".masthead");
    if (nav && sentinel) new IntersectionObserver(([en]) => nav.classList.toggle("is-stuck", !en.isIntersecting)).observe(sentinel);

    // Sin animaciones de aparición: ningún bloque depende de una animación para verse.
  });

  /* ---------- Revisión de desbordes (solo con ?revision en la URL) ---------- */
  if (/[?&]revision\b/.test(location.search)) {
    document.addEventListener("DOMContentLoaded", () => setTimeout(() => {
      const W = document.documentElement.clientWidth, bad = [];
      document.querySelectorAll("body *").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width && r.right > W + 1 && !el.closest(".table-wrap, .daily, .sections__links, .ix-tabs, .leaflet-container")) bad.push(`${el.tagName.toLowerCase()}.${[...el.classList].join(".")}#${el.id} → ${Math.round(r.right)}`);
      });
      const box = document.createElement("pre");
      box.style.cssText = "position:fixed;left:0;top:0;z-index:99999;background:#b3261e;color:#fff;font:11px monospace;padding:6px;max-width:100%;white-space:pre-wrap";
      box.textContent = `ancho ${W}px · desbordes: ${bad.length}\n` + bad.slice(0, 25).join("\n");
      document.body.appendChild(box);
    }, 6000));
  }

  /* ---------- API usada por los demás módulos ---------- */
  window.fx = {
    reduce,
    // Las cifras de datos se escriben SIEMPRE con su valor final, sin contador animado.
    // (Un contador que sube desde 0 puede quedar congelado a mitad de camino si el navegador
    // pausa las animaciones, por ejemplo en una vista previa incrustada o una pestaña oculta,
    // y mostraría una cifra falsa.)
    countTo(el, value, dec = 0, fmt) {
      if (value == null || !el) return;
      el.textContent = fmt ? fmt(value) : Number(value).toFixed(dec).replace(".", ",");
      // Sin animación de la cifra: si el navegador pausa las animaciones, nunca debe quedar oculta ni a medias.
    },
    stagger() { /* sin animación: los elementos se muestran completos de inmediato */ },
    // Las gráficas se dibujan completas, sin animación (si el navegador pausara una
    // animación, la línea quedaría a medio trazar).
    progressive() { return false; },
    // Antes se esperaba a que el bloque entrara en pantalla; ahora se dibuja de inmediato.
    whenVisible(_el, fn) { fn(); },
  };
})();
