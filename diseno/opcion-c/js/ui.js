/* =========================================================
   Opción C (Territorio) — comportamiento de la barra superior
   ========================================================= */
(function () {
  const bar = document.querySelector(".appbar");
  const links = [...document.querySelectorAll(".nav a")];
  const secs = links.map((a) => document.querySelector(a.getAttribute("href"))).filter(Boolean);
  const onScroll = () => {
    bar.classList.toggle("is-solid", scrollY > 8);
    let cur = secs[0];
    for (const s of secs) if (s.getBoundingClientRect().top < innerHeight * 0.35) cur = s;
    links.forEach((a) => a.classList.toggle("is-current", a.getAttribute("href") === "#" + cur.id));
  };
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();
})();
