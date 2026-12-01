/* =========================================================
   Efectos visuales: GSAP + ScrollTrigger, Lenis, Globe.gl (3D)
   Todo se desactiva si el usuario prefiere movimiento reducido.
   ========================================================= */
(function () {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isTouch = window.matchMedia("(hover: none)").matches;
  const hasGsap = typeof gsap !== "undefined";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  if (!hasGsap || reduce) {
    document.documentElement.classList.remove("js-anim");
  } else {
    gsap.registerPlugin(ScrollTrigger);
  }
  const animOK = hasGsap && !reduce;

  /* ---------- API pública usada por app.js ---------- */
  window.fx = {
    countTo(el, value, dec = 0) {
      if (value == null || !el) return;
      if (!animOK) { el.textContent = Number(value).toFixed(dec); return; }
      const o = { v: parseFloat(el.textContent) || 0 };
      gsap.to(o, { v: value, duration: 1.4, ease: "power3.out", onUpdate: () => (el.textContent = o.v.toFixed(dec)) });
    },
    stagger(selector) {
      if (!animOK) return;
      gsap.fromTo(selector, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: .7, stagger: .05, ease: "power3.out", overwrite: true });
    },
    refresh(container) {
      if (!animOK) return;
      const cards = $$(".card", container);
      gsap.set(cards, { opacity: 0, y: 40, rotateX: -12 });
      ScrollTrigger.batch(cards, {
        start: "top 92%", once: true,
        onEnter: (b) => gsap.to(b, { opacity: 1, y: 0, rotateX: 0, duration: .9, stagger: .07, ease: "power3.out" }),
      });
      cards.forEach(attachTilt);
      cards.forEach(attachGlow);
      ScrollTrigger.refresh();
    },
    windrose(svg) {
      if (!animOK || !svg) return;
      gsap.fromTo($$("path", svg), { scale: 0, opacity: 0 }, {
        scale: 1, opacity: 1, duration: .9, ease: "back.out(1.4)", stagger: { each: .008, from: "random" },
        scrollTrigger: { trigger: svg, start: "top 85%", once: true },
      });
    },
  };

  /* ---------- Inclinación 3D al pasar el mouse ---------- */
  function attachTilt(el) {
    if (!animOK || isTouch || el.dataset.tilt) return;
    el.dataset.tilt = "1";
    gsap.set(el, { transformPerspective: 900 });
    const rx = gsap.quickTo(el, "rotationX", { duration: .5, ease: "power3" });
    const ry = gsap.quickTo(el, "rotationY", { duration: .5, ease: "power3" });
    el.addEventListener("mousemove", (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - .5, py = (e.clientY - r.top) / r.height - .5;
      rx(-py * 10); ry(px * 12);
    });
    el.addEventListener("mouseleave", () => { rx(0); ry(0); });
  }
  function attachGlow(el) {
    el.addEventListener("mousemove", (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  }

  /* ---------- Botones magnéticos ---------- */
  function magnetic() {
    if (!animOK || isTouch) return;
    $$(".magnetic").forEach((b) => {
      const x = gsap.quickTo(b, "x", { duration: .4, ease: "power3" });
      const y = gsap.quickTo(b, "y", { duration: .4, ease: "power3" });
      b.addEventListener("mousemove", (e) => {
        const r = b.getBoundingClientRect();
        x((e.clientX - r.left - r.width / 2) * .25); y((e.clientY - r.top - r.height / 2) * .35);
      });
      b.addEventListener("mouseleave", () => { x(0); y(0); });
    });
  }

  /* ---------- Desplazamiento suave (Lenis) ---------- */
  let lenis = null;
  function smoothScroll() {
    if (!animOK || typeof Lenis === "undefined") return;
    lenis = new Lenis({ duration: 1.15, anchors: { offset: -72 }, smoothWheel: true });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  /* ---------- Barra superior, progreso y sección activa ---------- */
  function chrome() {
    const bar = $(".topbar"), prog = $(".scroll-progress");
    const onScroll = () => {
      const y = window.scrollY, h = document.documentElement.scrollHeight - innerHeight;
      bar.classList.toggle("is-solid", y > innerHeight * .6);
      prog.style.transform = `scaleX(${h > 0 ? y / h : 0})`;
    };
    addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    const links = $$(".nav a");
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) links.forEach((a) => a.classList.toggle("is-current", a.getAttribute("href") === "#" + en.target.id));
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    $$("main section[id]").forEach((s) => io.observe(s));
  }

  /* ---------- Animaciones de entrada ---------- */
  function intro() {
    if (!animOK) return;
    const tl = gsap.timeline({ defaults: { ease: "power4.out" } });
    tl.to(".hero__title .tline > span", { y: 0, duration: 1.2, stagger: .12, delay: .15 })
      .to(".reveal-hero", { opacity: 1, y: 0, duration: 1, stagger: .1 }, "-=0.8")
      .from(".hero__card", { opacity: 0, x: 60, rotateY: -25, transformPerspective: 1200, duration: 1.4 }, "-=1.1")
      .from(".hero__stats > div", { opacity: 0, y: 14, stagger: .08, duration: .6 }, "-=0.7")
      .from(".topbar", { y: -70, opacity: 0, duration: .9 }, 0.1);

    // Parallax suave del contenido del hero al bajar
    gsap.to(".hero__grid", { yPercent: 18, opacity: .2, ease: "none", scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true } });
    gsap.to(".hero__globe", { scale: 1.15, ease: "none", scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true } });

    ScrollTrigger.batch(".reveal", {
      start: "top 88%", once: true,
      onEnter: (b) => gsap.to(b, { opacity: 1, y: 0, duration: 1, stagger: .08, ease: "power3.out" }),
    });

    // Contadores de cifras
    $$("[data-count]").forEach((el) => {
      const end = +el.dataset.count, suf = el.dataset.suffix || "";
      const o = { v: 0 };
      gsap.to(o, { v: end, duration: 2, ease: "power2.out", scrollTrigger: { trigger: el, start: "top 90%", once: true },
        onUpdate: () => (el.textContent = Math.round(o.v) + suf) });
    });

    // Líneas de investigación: el número se desplaza en paralaje
    $$(".line__num").forEach((n) => gsap.from(n, { xPercent: -40, opacity: 0, scrollTrigger: { trigger: n, start: "top 90%", end: "top 55%", scrub: 1 } }));

    $$(".tilt").forEach(attachTilt);
  }

  /* ---------- Globo terráqueo 3D (Globe.gl / Three.js) ---------- */
  function globe() {
    const el = $("#globe");
    if (!el || typeof Globe === "undefined") return;
    try {
      const pts = (typeof STATIONS !== "undefined" ? STATIONS : []).map((s) => ({ ...s, color: s.type === "uni" ? "#f5a524" : s.type === "air" ? "#ff5d5d" : "#4fd1e6" }));
      // Vientos alisios: trayectorias del Atlántico tropical hacia La Guajira (NE → SO)
      const arcs = [
        [17.5, -55], [15.5, -58], [19.5, -60], [14.0, -62], [21.0, -64], [16.5, -66],
      ].map(([lat, lng], i) => ({ startLat: lat, startLng: lng, endLat: 11.3 + (i % 3) * .3, endLng: -72.6 + (i % 2) * .5 }));

      const g = Globe()(el)
        .backgroundColor("rgba(0,0,0,0)")
        .globeImageUrl("assets/globe/earth-blue-marble.jpg")
        .bumpImageUrl("assets/globe/earth-topology.png")
        .showAtmosphere(true).atmosphereColor("#4fd1e6").atmosphereAltitude(.22)
        .pointsData(pts).pointLat("lat").pointLng("lon").pointColor("color")
        .pointAltitude(.035).pointRadius(.12).pointLabel((d) => `<b>${d.name}</b><br>${d.zone}`)
        .ringsData(pts.filter((p) => p.type !== "met")).ringLat("lat").ringLng("lon")
        .ringColor((d) => (t) => d.type === "air" ? `rgba(255,93,93,${1 - t})` : `rgba(245,165,36,${1 - t})`)
        .ringMaxRadius(1.6).ringPropagationSpeed(1.2).ringRepeatPeriod(1400)
        .arcsData(arcs).arcColor(() => ["rgba(79,209,230,0)", "rgba(79,209,230,.9)", "rgba(255,255,255,.95)"])
        .arcAltitude(.06).arcStroke(.35).arcDashLength(.35).arcDashGap(.65).arcDashAnimateTime(2600)
        .labelsData([{ lat: 12.1, lng: -71.4, text: "La Guajira" }]).labelLat("lat").labelLng("lng").labelText("text")
        .labelSize(1.1).labelDotRadius(0).labelColor(() => "rgba(255,255,255,.9)").labelResolution(3)
        .onGlobeReady(() => el.classList.add("is-ready"));

      const size = () => g.width(el.clientWidth).height(el.clientHeight);
      size(); addEventListener("resize", size);

      const ctr = g.controls();
      ctr.enableZoom = false; ctr.autoRotate = false; ctr.autoRotateSpeed = .25;

      // Vista inicial lejana y vuelo hacia La Guajira
      g.pointOfView({ lat: 22, lng: -30, altitude: 3.4 });
      setTimeout(() => {
        g.pointOfView({ lat: -2, lng: -50, altitude: 1.75 }, reduce ? 0 : 3200);
        // Sin autorrotación: la cámara se queda enfocada en La Guajira (se puede arrastrar)
      }, 400);

      // Pausar el render cuando el hero no está en pantalla (rendimiento)
      new IntersectionObserver(([en]) => (en.isIntersecting ? g.resumeAnimation() : g.pauseAnimation())).observe(el);
    } catch (e) {
      console.warn("Globo 3D no disponible:", e);
    }
  }

  /* ---------- Partículas de viento (sección investigación) ---------- */
  function windParticles() {
    const c = $("#particles");
    if (!c || reduce) return;
    const ctx = c.getContext("2d");
    let w, h, parts, running = false;
    const resize = () => {
      w = c.width = c.offsetWidth * devicePixelRatio; h = c.height = c.offsetHeight * devicePixelRatio;
      parts = Array.from({ length: Math.min(180, Math.floor(w * h / 18000)) }, spawn);
    };
    function spawn() { return { x: Math.random() * w, y: Math.random() * h, life: Math.random() * 200, v: .6 + Math.random() * 1.4 }; }
    function step() {
      if (!running) return;
      ctx.fillStyle = "rgba(10,28,40,.12)";
      ctx.fillRect(0, 0, w, h);
      parts.forEach((p) => {
        // Campo de viento NE→SO con ondulación
        const a = Math.PI * .78 + Math.sin(p.y * .004 + p.x * .002) * .35;
        const nx = p.x + Math.cos(a) * p.v * devicePixelRatio * 1.6, ny = p.y + Math.sin(a) * p.v * devicePixelRatio * 1.6;
        ctx.strokeStyle = p.v > 1.5 ? "rgba(245,165,36,.55)" : "rgba(79,209,230,.45)";
        ctx.lineWidth = devicePixelRatio;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(nx, ny); ctx.stroke();
        p.x = nx; p.y = ny; p.life++;
        if (p.x < 0 || p.y > h || p.life > 260) Object.assign(p, spawn(), { x: Math.random() * w, y: Math.random() * h * .3, life: 0 });
      });
      requestAnimationFrame(step);
    }
    resize(); addEventListener("resize", resize);
    new IntersectionObserver(([en]) => {
      running = en.isIntersecting; if (running) requestAnimationFrame(step);
    }).observe(c);
  }

  document.addEventListener("DOMContentLoaded", () => {
    smoothScroll();
    chrome();
    intro();
    magnetic();
    globe();
    windParticles();
  });
})();
