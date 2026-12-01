/* =========================================================
   Opción B · Modelo GISA de 1 km
   Portada (parte del tiempo), mapas de 1 km, pronóstico por
   municipio, alertas, índices y Ciencia y Academia.
   Lee los productos de pipeline/run.py en data/model/latest/
   (misma lógica que js/model.js, con otra presentación).
   ========================================================= */
(function () {
  const BASE = "data/model/latest/";
  const M = { meta: null, cells: null, lookup: null, fields: new Map(), summaries: {}, mun: null, alerts: [], varKey: "temp", step: 0, timer: null, nowIdx: 0, nowKey: "" };
  window.__gisaModel = M;

  /* ---------- Utilidades ---------- */
  const $ = (s) => document.querySelector(s);
  const cssv = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  const DIAS_L = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const MESES_L = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const DIRS = ["norte", "nor-noreste", "noreste", "este-noreste", "este", "este-sureste", "sureste", "sur-sureste", "sur", "sur-suroeste", "suroeste", "oeste-suroeste", "oeste", "oeste-noroeste", "noroeste", "nor-noroeste"];
  const DIRS16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];
  const dirLong = (d) => DIRS[Math.round(((d % 360) / 22.5)) % 16];
  const dirShort = (d) => DIRS16[Math.round(((d % 360) / 22.5)) % 16];
  const parseT = (s) => { const [d, h] = s.split("T"); const [y, m, dd] = d.split("-").map(Number); return { y, m, d: dd, h: Number(h.slice(0, 2)), date: d }; };
  const hourTxt = (h) => `${h % 12 || 12}:00 ${h < 12 ? "a. m." : "p. m."}`;
  const hourShort = (h) => `${h % 12 || 12} ${h < 12 ? "a. m." : "p. m."}`;
  const dateObj = (date) => { const [y, m, d] = date.split("-").map(Number); return new Date(y, m - 1, d, 12); };
  const dayName = (date) => { const dt = dateObj(date); return `${DIAS[dt.getDay()]} ${dt.getDate()} ${MESES[dt.getMonth()]}`; };
  const dayLong = (date) => { const dt = dateObj(date); return `${DIAS_L[dt.getDay()]} ${dt.getDate()} de ${MESES_L[dt.getMonth()]}`; };
  const tLabel = (s) => { const p = parseT(s); return `${dayName(p.date)}, ${hourTxt(p.h)}`; };
  const relDay = (date, today) => {
    const n = Math.round((dateObj(date) - dateObj(today)) / 864e5);
    return n === 0 ? "hoy" : n === 1 ? "mañana" : n === 2 ? "pasado mañana" : n === -1 ? "ayer" : dayName(date);
  };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const lcFirst = (s) => (/^[A-ZÁÉÍÓÚ][a-záéíóúñ]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
  const r1 = (v, d = 1) => (v == null || Number.isNaN(v) ? "--" : Number(v).toFixed(d).replace(".", ",").replace(/^-(0(,0+)?)$/, "$1"));
  const listNames = (a) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} y ${a[a.length - 1]}`);

  // Hora actual en Colombia con el mismo formato de las series ("AAAA-MM-DDTHH:00")
  function bogotaKey() {
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    const g = (t) => p.find((x) => x.type === t).value;
    return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:00`;
  }
  function indexFor(times, key, fallback) {
    const i = times.indexOf(key);
    if (i >= 0) return i;
    if (key < times[0]) return fallback ?? 0;
    return times.length - 1;
  }

  async function getJSON(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }
  async function getPNG(url) {
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const blob = await r.blob();
    // Decodificación con respaldo: si createImageBitmap falla o no responde en 4 s
    // (ocurre en algunos navegadores con imágenes muy altas), se usa un <img>.
    const viaBitmap = (async () => {
      try { return await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" }); }
      catch (e) { try { return await createImageBitmap(blob); } catch (e2) { return null; } }
    })();
    const viaImg = () => new Promise((res, rej) => {
      const u = URL.createObjectURL(blob), im = new Image();
      im.onload = () => { URL.revokeObjectURL(u); res(im); };
      im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("No se pudo leer " + url)); };
      im.src = u;
    });
    let bmp = await Promise.race([viaBitmap, new Promise((r2) => setTimeout(() => r2(null), 4000))]);
    if (!bmp) bmp = await viaImg();
    const c = document.createElement("canvas");
    c.width = bmp.naturalWidth || bmp.width; c.height = bmp.naturalHeight || bmp.height;
    const cx = c.getContext("2d", { willReadFrequently: true });
    cx.drawImage(bmp, 0, 0);
    return { px: cx.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
  }
  function unstack(img, steps) {
    const g = M.meta.grid, n = M.cells.length, out = new Uint8Array(steps * n);
    for (let s = 0; s < steps; s++) {
      for (let k = 0; k < n; k++) {
        const idx = M.cells[k], j = Math.floor(idx / g.nx), i = idx - j * g.nx;
        const row = s * g.ny + (g.ny - 1 - j);
        out[s * n + k] = img.px[(row * g.nx + i) * 4];
      }
    }
    return out;
  }

  /* ---------- Escalas de color (iguales a la versión base) ---------- */
  const SCALES = {
    temp: [[-5, "#2c3e9e"], [5, "#4b6fd8"], [15, "#3fa6e0"], [20, "#3cc3a3"], [24, "#9ad04a"], [28, "#f2d43a"], [31, "#f59a2c"], [34, "#e5482d"], [38, "#b4206a"]],
    rh: [[10, "#8c510a"], [30, "#d8b365"], [50, "#f6e8c3"], [65, "#c7eae5"], [80, "#5ab4ac"], [100, "#01665e"]],
    wind: [[0, "#6271b7"], [2, "#3e8fc4"], [4, "#4bb08f"], [6, "#8cc449"], [8, "#e9c53a"], [10, "#e8822f"], [13, "#d8432f"], [16, "#a3245e"]],
    precip: [[0, "#4aa3df00"], [0.1, "#a6d8f0b0"], [1, "#4aa3df"], [5, "#2b6cb0"], [10, "#6b46c1"], [25, "#b83280"], [50, "#e53e3e"]],
    precip_acc: [[0, "#4aa3df00"], [0.5, "#a6d8f0b0"], [5, "#4aa3df"], [20, "#2b6cb0"], [50, "#6b46c1"], [100, "#b83280"]],
    pressure: [[1000, "#5e3c99"], [1005, "#3b82c4"], [1008, "#5ab4ac"], [1011, "#c6dbef"], [1014, "#fdb863"], [1018, "#e66101"]],
    radiation: [[0, "#141428"], [200, "#5b2a86"], [400, "#c0392b"], [600, "#f39c12"], [800, "#f7dc6f"], [1000, "#fffbe6"]],
    uv: [[0, "#3eaf3e"], [2.5, "#3eaf3e"], [2.51, "#f5d300"], [5.5, "#f5d300"], [5.51, "#f08a00"], [7.5, "#f08a00"], [7.51, "#d8241c"], [10.5, "#d8241c"], [10.51, "#7b3fa0"], [16, "#7b3fa0"]],
    uv_time: [[0, "#7b3fa0"], [15, "#d8241c"], [30, "#f08a00"], [60, "#f5d300"], [120, "#3eaf3e"], [240, "#2b8a5a"]],
    heat_index: [[15, "#bcd9ea"], [26.99, "#d9f0d3"], [27, "#ffe08a"], [31.99, "#ffe08a"], [32, "#ff9f43"], [40.99, "#ff9f43"], [41, "#e53935"], [53.99, "#e53935"], [54, "#7f0000"], [60, "#7f0000"]],
    humidex: [[15, "#bcd9ea"], [29.99, "#d9f0d3"], [30, "#ffe08a"], [39.99, "#ffe08a"], [40, "#ff9f43"], [45.99, "#ff9f43"], [46, "#e53935"], [54.99, "#e53935"], [55, "#7f0000"], [60, "#7f0000"]],
    thom: [[10, "#bcd9ea"], [20.99, "#d9f0d3"], [21, "#fff3b0"], [23.99, "#fff3b0"], [24, "#ffd166"], [26.99, "#ffd166"], [27, "#ff9f43"], [28.99, "#ff9f43"], [29, "#e53935"], [31.99, "#e53935"], [32, "#7f0000"], [40, "#7f0000"]],
    fwi: [[0, "#2e9e5b"], [4.99, "#2e9e5b"], [5, "#9acd32"], [9.99, "#9acd32"], [10, "#ffd500"], [19.99, "#ffd500"], [20, "#ff8c00"], [29.99, "#ff8c00"], [30, "#d7191c"], [60, "#7f0000"]],
    elev: [[0, "#e9e2cf"], [200, "#d9cfb2"], [600, "#c9b48c"], [1500, "#a98a62"], [3000, "#866548"], [4500, "#d9d3cb"], [5500, "#ffffff"]],
  };
  const CATS = {
    heat_index: [[27, "Sin riesgo", "#d9f0d3"], [32, "Precaución", "#ffe08a"], [41, "Precaución extrema", "#ff9f43"], [54, "Peligro", "#e53935"], [Infinity, "Peligro extremo", "#7f0000"]],
    humidex: [[30, "Sin incomodidad", "#d9f0d3"], [40, "Algo de incomodidad", "#ffe08a"], [46, "Gran incomodidad", "#ff9f43"], [55, "Peligroso", "#e53935"], [Infinity, "Golpe de calor inminente", "#7f0000"]],
    thom: [[21, "Sin disconfort", "#d9f0d3"], [24, "Menos de la mitad siente disconfort", "#fff3b0"], [27, "Más de la mitad siente disconfort", "#ffd166"], [29, "La mayoría siente disconfort", "#ff9f43"], [32, "Estrés térmico severo", "#e53935"], [Infinity, "Emergencia médica", "#7f0000"]],
    uv: [[2.5, "Bajo", "#3eaf3e"], [5.5, "Moderado", "#f5d300"], [7.5, "Alto", "#f08a00"], [10.5, "Muy alto", "#d8241c"], [Infinity, "Extremo", "#7b3fa0"]],
    fwi: [[5, "Bajo", "#2e9e5b"], [10, "Moderado", "#9acd32"], [20, "Alto", "#ffd500"], [30, "Muy alto", "#ff8c00"], [Infinity, "Extremo", "#d7191c"]],
  };
  const catOf = (key, v) => (CATS[key] || []).find((c) => v < c[0]) || [0, "Sin dato", "#999"];
  const textOn = (hex) => { const n = parseInt(hex.slice(1, 7), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 150 ? "#14181b" : "#ffffff"; };
  const shown = (v, dec = 0) => Math.round(v * 10 ** dec) / 10 ** dec;
  const chip = (key, v, dec = 0, suffix = "") => { const c = catOf(key, shown(v, dec)); return `<span class="cat-chip" style="background:${c[2]};color:${textOn(c[2])}" title="${c[1]}">${r1(v, dec)}${suffix}</span>`; };

  function hexA(h) { const n = h.replace("#", ""); return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16), n.length === 8 ? parseInt(n.slice(6, 8), 16) : 255]; }
  function colorAt(stops, v) {
    if (v <= stops[0][0]) return hexA(stops[0][1]);
    for (let i = 1; i < stops.length; i++) {
      if (v <= stops[i][0]) {
        const [v0, c0] = stops[i - 1], [v1, c1] = stops[i], t = (v - v0) / (v1 - v0);
        const a = hexA(c0), b = hexA(c1);
        return a.map((x, k) => Math.round(x + (b[k] - x) * t));
      }
    }
    return hexA(stops[stops.length - 1][1]);
  }
  function lutFor(v) {
    const stops = SCALES[v.scale] || SCALES.temp;
    const lut = new Uint8ClampedArray(256 * 4);
    for (let q = 0; q < 255; q++) lut.set(colorAt(stops, v.min + (q / 254) * (v.max - v.min)), q * 4);
    lut.set([0, 0, 0, 0], 255 * 4);
    return lut;
  }
  const valueOf = (v, q) => (q === 255 ? null : v.min + (q / 254) * (v.max - v.min));

  /* ---------- Textos de método ---------- */
  const DOWNSCALE = "Media de cuatro modelos globales (ECMWF IFS 9 km, DWD ICON, Météo-France ARPEGE y GEM de Canadá), elegidos porque fueron los que menos se equivocaron frente a 12 estaciones del IDEAM en La Guajira, interpolada de forma bilineal a celdas de 1 km";
  const METHOD = {
    temp: `${DOWNSCALE} y corregido por la altura real de cada celda con el gradiente térmico vertical: <code>T = T<sub>modelo</sub> − 6,5 °C/km × Δz</code>.`,
    rh: `${DOWNSCALE}. Se corrige el punto de rocío por altura (−1,8 °C/km) y la humedad se recalcula con la fórmula de Magnus: <code>HR = 100 · e<sub>s</sub>(T<sub>d</sub>) / e<sub>s</sub>(T)</code>.`,
    wind: `${DOWNSCALE}. La dirección se interpola por componentes (u, v) para no promediar ángulos.`,
    precip: `${DOWNSCALE}. Lluvia de cada hora en milímetros.`,
    precip_acc: `Suma de la lluvia horaria desde la hora actual hasta la hora elegida.`,
    pressure: `${DOWNSCALE}. Presión reducida al nivel del mar (hPa).`,
    radiation: `${DOWNSCALE}. Radiación de onda corta que llega a la superficie (W/m²).`,
    uv: `Índice UV del modelo GFS de NOAA (los otros cuatro modelos no lo publican), interpolado de forma bilineal a celdas de 1 km, con un aumento de 7 % por cada 1000 m de altura (OMS). Escala de la OMS: bajo (0–2), moderado (3–5), alto (6–7), muy alto (8–10), extremo (11+).`,
    uv_time: `Minutos hasta la quemadura en piel sin protección: <code>t = DEM / (IUV × 0,025 W/m² × 60)</code>, con dosis eritemática mínima (DEM) de 300 J/m² para el fototipo III. El índice UV equivale a 0,025 W/m² de irradiancia eritémica (OMS, 2002). La OMS da para la DEM un rango de 150 a 2000 J/m² según el tipo de piel y usa 200 J/m² para la piel más sensible (OMS, EHC 160); para los demás fototipos se usa el límite inferior de su rango (Fitzpatrick, 1988), que es el criterio más protector. Tope de 240 min.`,
    heat_index: `Índice de calor del Servicio Meteorológico Nacional de EE. UU. (ecuación de Rothfusz con los ajustes del NWS), a partir de la temperatura y la humedad relativa. Categorías: precaución (27–32 °C), precaución extrema (32–41), peligro (41–54), peligro extremo (54+).`,
    humidex: `Índice de Environment Canada: <code>H = T + 0,5555 × (6,11 · e<sup>5417,753 (1/273,16 − 1/T<sub>d</sub>)</sup> − 10)</code>, con T<sub>d</sub> en kelvin.`,
    thom: `Índice de disconfort de Thom (1959): <code>ID = T − 0,55 × (1 − 0,01 HR) × (T − 14,5)</code>. Categorías de Giles et al. (1990).`,
    fwi: `Sistema canadiense del Índice Meteorológico de Incendios (Van Wagner, 1987), calculado al mediodía con temperatura, humedad, viento y lluvia de 24 h. Usa factores de duración del día para el trópico (Lawson y Armitage, 2008). Los códigos de humedad del combustible se arrastran de un día a otro.`,
    elev: `Elevación media de cada celda de 1 km a partir de las teselas públicas de terreno de AWS (SRTM, ~150 m).`,
  };

  /* =========================================================
     RELIEVE SOMBREADO (a partir de elev.png)
     ========================================================= */
  const UP = 3; // sobremuestreo para que el relieve se vea fino
  let SHADE = null; // { w, h, shade: Float32Array, mask: Uint8Array, edge: Uint8Array }

  function buildShade() {
    if (SHADE) return SHADE;
    const g = M.meta.grid, ev = M.vars.elev, ed = M.fields.get("elev");
    const nx = g.nx, ny = g.ny;
    // Elevación en malla completa, filas de norte (0) a sur
    const Z = new Float32Array(nx * ny).fill(NaN);
    for (let k = 0; k < M.cells.length; k++) {
      const idx = M.cells[k], j = Math.floor(idx / nx), i = idx - j * nx;
      Z[(ny - 1 - j) * nx + i] = valueOf(ev, ed[k]);
    }
    const W = nx * UP, H = ny * UP;
    const Zu = new Float32Array(W * H), mask = new Uint8Array(W * H);
    const at = (i, j) => Z[Math.min(Math.max(j, 0), ny - 1) * nx + Math.min(Math.max(i, 0), nx - 1)];
    for (let y = 0; y < H; y++) {
      const fy = (y + 0.5) / UP - 0.5, j0 = Math.floor(fy), ty = fy - j0;
      for (let x = 0; x < W; x++) {
        const fx = (x + 0.5) / UP - 0.5, i0 = Math.floor(fx), tx = fx - i0;
        const own = Z[Math.floor(y / UP) * nx + Math.floor(x / UP)];
        if (Number.isNaN(own)) { Zu[y * W + x] = NaN; continue; }
        mask[y * W + x] = 1;
        const a = at(i0, j0), b = at(i0 + 1, j0), c = at(i0, j0 + 1), d = at(i0 + 1, j0 + 1);
        if ([a, b, c, d].some(Number.isNaN)) { Zu[y * W + x] = own; continue; }
        Zu[y * W + x] = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
      }
    }
    // Sombreado de Horn (azimut 315°, altura 45°), exageración vertical ×2,5
    const dx = (g.res * 111320 * Math.cos((g.lat0 + ny * g.res / 2) * Math.PI / 180)) / UP, dy = (g.res * 110950) / UP;
    const zf = 2.5, zen = Math.PI / 4, az = (360 - 315 + 90) * Math.PI / 180;
    const shade = new Float32Array(W * H), edge = new Uint8Array(W * H);
    const zz = (x, y) => { const v = Zu[Math.min(Math.max(y, 0), H - 1) * W + Math.min(Math.max(x, 0), W - 1)]; return Number.isNaN(v) ? null : v; };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const p = y * W + x;
        if (!mask[p]) continue;
        const c0 = Zu[p];
        const v = (xx, yy) => { const r = zz(xx, yy); return r == null ? c0 : r; };
        const a = v(x - 1, y - 1), b = v(x, y - 1), c = v(x + 1, y - 1), d = v(x - 1, y), f = v(x + 1, y), gg = v(x - 1, y + 1), h = v(x, y + 1), i = v(x + 1, y + 1);
        const dzdx = ((c + 2 * f + i) - (a + 2 * d + gg)) / (8 * dx);
        const dzdy = ((gg + 2 * h + i) - (a + 2 * b + c)) / (8 * dy);
        const slope = Math.atan(zf * Math.hypot(dzdx, dzdy));
        const aspect = Math.atan2(dzdy, -dzdx);
        shade[p] = Math.cos(zen) * Math.cos(slope) + Math.sin(zen) * Math.sin(slope) * Math.cos(az - aspect);
        // Borde del departamento: celda válida con una vecina fuera
        if ((x > 0 && !mask[p - 1]) || (x < W - 1 && !mask[p + 1]) || (y > 0 && !mask[p - W]) || (y < H - 1 && !mask[p + W]) || x === 0 || y === 0 || x === W - 1 || y === H - 1) edge[p] = 1;
      }
    }
    SHADE = { w: W, h: H, shade, mask, edge };
    return SHADE;
  }

  // Valor de una variable en la malla sobremuestreada (vecino más cercano de la celda de 1 km)
  function fieldGrid(key, step) {
    const g = M.meta.grid, v = M.vars[key], data = M.fields.get(key), n = M.cells.length;
    const out = new Float32Array(g.nx * g.ny).fill(NaN);
    for (let k = 0; k < n; k++) {
      const idx = M.cells[k], j = Math.floor(idx / g.nx), i = idx - j * g.nx;
      out[(g.ny - 1 - j) * g.nx + i] = valueOf(v, data[step * n + k]);
    }
    return out;
  }

  /* =========================================================
     PORTADA · PARTE DEL TIEMPO
     ========================================================= */
  function frontStep() {
    const t = M.meta.times;
    return indexFor(t, M.nowKey, 0);
  }

  function drawFrontMap() {
    const S = buildShade(), g = M.meta.grid;
    const cv = $("#frontMap");
    cv.width = S.w; cv.height = S.h;
    const cx = cv.getContext("2d");
    const img = cx.createImageData(S.w, S.h);
    const step = frontStep();
    const T = fieldGrid("temp", step);
    const stops = SCALES.temp, paper = [245, 240, 230];
    for (let y = 0; y < S.h; y++) {
      const row = Math.floor(y / UP) * g.nx;
      for (let x = 0; x < S.w; x++) {
        const p = y * S.w + x;
        if (!S.mask[p]) continue;
        const t = T[row + Math.floor(x / UP)];
        const c = colorAt(stops, t);
        // Color suavizado hacia el papel y modulado por el sombreado
        const L = Math.min(Math.max(S.shade[p] / 0.7071, 0.35), 1.25);
        const k = 0.78;
        const o = p * 4;
        for (let ch = 0; ch < 3; ch++) img.data[o + ch] = Math.min(255, (c[ch] * k + paper[ch] * (1 - k)) * (0.42 + 0.58 * L));
        img.data[o + 3] = 255;
        if (S.edge[p]) { img.data[o] = 20; img.data[o + 1] = 24; img.data[o + 2] = 27; }
      }
    }
    cx.putImageData(img, 0, 0);
    placeFrontLabels(step);
    // Leyenda
    const lo = 16, hi = 38, cols = [];
    for (let i = 0; i <= 20; i++) { const c = colorAt(stops, lo + (i / 20) * (hi - lo)); cols.push(`rgb(${c[0]},${c[1]},${c[2]}) ${(i / 20) * 100}%`); }
    $("#frontLegend").innerHTML = `<span class="fl-title">°C</span><span class="fl-bar" style="background:linear-gradient(90deg,${cols.join(",")})"></span><span class="fl-ticks"><span>16</span><span>27</span><span>38</span></span>`;
    $("#frontMapCap").textContent = `Temperatura prevista para ${relDay(parseT(M.meta.times[step]).date, M.nowKey.slice(0, 10))} a las ${hourTxt(parseT(M.meta.times[step]).h)} sobre el relieve sombreado del departamento, en celdas de 1 km. Las cifras son las de cada cabecera municipal.`;
  }

  function placeFrontLabels(step) {
    const box = $("#frontLabels"), cv = $("#frontMap");
    const g = M.meta.grid, D = M.mun, i = M.nowIdx;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (!W) return;
    const pos = (m) => ({ x: ((m.lon - g.lon0) / (g.nx * g.res)) * W, y: (1 - (m.lat - g.lat0) / (g.ny * g.res)) * H });
    const fs = W < 420 ? 11 : 12.5;
    // Zonas reservadas: leyenda (arriba a la izquierda), norte, escala y rótulos geográficos
    const kmPx = W / (g.nx * g.res * 111.32 * Math.cos(11.4 * Math.PI / 180));
    const bar = 50 * kmPx;
    const sea = { x: W * 0.03, y: H * 0.2, w: fs * 6.2, h: fs * 1.6 };
    const ven = { x: W * 0.78, y: H * 0.6, w: fs * 5.6, h: fs * 1.6 };
    const placed = [
      { x: 0, y: 0, w: 150, h: 34 },            // leyenda
      { x: W - 26, y: 0, w: 26, h: 26 },        // norte
      { x: W - bar - 8, y: H - 22, w: bar + 8, h: 22 }, // escala
      sea, ven,
    ];
    // Prioridad: capital y cabeceras más pobladas primero
    const order = ["riohacha", "maicao", "uribia", "manaure", "san-juan", "fonseca", "villanueva", "albania", "dibulla", "barrancas", "hatonuevo", "distraccion", "el-molino", "urumita", "la-jagua"];
    const muns = order.map((id) => D.municipios.find((m) => m.id === id)).filter(Boolean);
    const pts = muns.map(pos);
    pts.forEach((p) => placed.push({ x: p.x - 4, y: p.y - 4, w: 8, h: 8 }));
    const html = muns.map((m, k) => {
      const p = pts[k];
      const t = m.series.temp[i];
      const label = `${m.name} <b>${r1(t, 0)}°</b>`;
      const wTxt = (m.name.length + 4) * fs * 0.56, hTxt = fs * 1.5;
      const cands = [[7, -hTxt / 2], [-7 - wTxt, -hTxt / 2], [-wTxt / 2, -hTxt - 5], [-wTxt / 2, 5], [7, -hTxt - 1], [7, 1], [-7 - wTxt, -hTxt - 1], [-7 - wTxt, 1]];
      let spot = null;
      for (const [ox, oy] of cands) {
        const r = { x: p.x + ox, y: p.y + oy, w: wTxt, h: hTxt };
        if (r.x < 0 || r.y < 0 || r.x + r.w > W || r.y + r.h > H) continue;
        if (placed.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y)) continue;
        spot = r; break;
      }
      const dot = `<i class="fl-dot" style="left:${p.x}px;top:${p.y}px" title="${m.name}: ${r1(t, 0)} °C"></i>`;
      if (!spot) return dot;
      placed.push(spot);
      return dot + `<span class="fl-lab" style="left:${spot.x}px;top:${spot.y}px;font-size:${fs}px">${label}</span>`;
    }).join("");
    box.innerHTML = html +
      `<span class="fl-geo fl-geo--sea" style="left:${sea.x}px;top:${sea.y}px">Mar Caribe</span>
       <span class="fl-geo" style="left:${ven.x}px;top:${ven.y}px">Venezuela</span>
       <span class="fl-scale" style="width:${bar}px"><i></i>50 km</span>
       <span class="fl-north" aria-hidden="true">N</span>`;
  }

  function essentials() {
    const D = M.mun, i0 = M.nowIdx, today = M.nowKey.slice(0, 10);
    const span = (a, n) => a.slice(i0, i0 + n);
    let best = { t: [-Infinity], h: [-Infinity], uv: [-Infinity], rain: [-Infinity] };
    D.municipios.forEach((m) => {
      const T = span(m.series.temp, 24), H = span(m.series.heat_index, 24), U = span(m.series.uv, 24), R = span(m.series.precip, 48);
      const it = T.indexOf(Math.max(...T)), ih = H.indexOf(Math.max(...H)), iu = U.indexOf(Math.max(...U));
      if (T[it] > best.t[0]) best.t = [T[it], m.name, D.times[i0 + it]];
      if (H[ih] > best.h[0]) best.h = [H[ih], m.name, D.times[i0 + ih]];
      if (U[iu] > best.uv[0]) best.uv = [U[iu], m.name, D.times[i0 + iu]];
      const tot = R.reduce((a, b) => a + b, 0);
      if (tot > best.rain[0]) best.rain = [tot, m.name];
    });
    const fwiDay = Object.keys(D.municipios[0].fwi).sort().find((d) => d >= today) || Object.keys(D.municipios[0].fwi).sort().pop();
    let fwi = [-Infinity];
    D.municipios.forEach((m) => { const v = m.fwi[fwiDay]?.fwi; if (v != null && v > fwi[0]) fwi = [v, m.name]; });
    const when = (s) => { const p = parseT(s); return `${relDay(p.date, today)}, ${hourShort(p.h)}`; };
    const rows = [
      { k: "Temperatura máxima", v: best.t[0], dec: 0, unit: "°C", sub: `${best.t[1]} · ${when(best.t[2])}` },
      { k: "Sensación térmica máx.", v: best.h[0], dec: 0, unit: "°C", sub: `${best.h[1]} · ${catOf("heat_index", shown(best.h[0], 0))[1].toLowerCase()}`, cat: ["heat_index", best.h[0], 0] },
      { k: "Índice UV máximo", v: best.uv[0], dec: 0, unit: "", sub: `${best.uv[1]} · ${catOf("uv", shown(best.uv[0], 0))[1].toLowerCase()}`, cat: ["uv", best.uv[0], 0] },
      { k: `Riesgo de incendio (FWI)`, v: fwi[0], dec: 1, unit: "", sub: `${fwi[1]} · ${catOf("fwi", shown(fwi[0], 1))[1].toLowerCase()} · ${relDay(fwiDay, today)}`, cat: ["fwi", fwi[0], 1] },
      best.rain[0] < 0.5
        ? { k: "Lluvia, próximas 48 h", v: 0, dec: 0, unit: "mm", sub: "Sin lluvia significativa en las cabeceras" }
        : { k: "Lluvia, próximas 48 h", v: best.rain[0], dec: 1, unit: "mm", sub: `Máximo en ${best.rain[1]}` },
    ];
    $("#essentials").innerHTML = rows.map((r) => {
      const c = r.cat ? catOf(r.cat[0], shown(r.cat[1], r.cat[2])) : null;
      return `<div class="ess">
        <dt>${r.k}</dt>
        <dd><span class="ess__v"><span class="ess__n" data-v="${r.v}" data-dec="${r.dec}">${r1(r.v, r.dec)}</span>${r.unit ? `<small>${r.unit}</small>` : ""}</span>
        ${c ? `<i class="ess__cat" style="background:${c[2]}" title="${c[1]}"></i>` : ""}
        <span class="ess__sub">${r.sub}</span></dd></div>`;
    }).join("");
    document.querySelectorAll("#essentials .ess__n").forEach((el) => window.fx?.countTo(el, +el.dataset.v, +el.dataset.dec));
    return { best, fwi, fwiDay };
  }

  function leadStory(ess) {
    const today = M.nowKey.slice(0, 10);
    const upcoming = M.alerts.filter((a) => a.day >= today);
    const firstDay = upcoming.length ? upcoming.map((a) => a.day).sort()[0] : null;
    const dayAlerts = upcoming.filter((a) => a.day === firstDay).sort((a, b) => b.level - a.level || b.municipios.length - a.municipios.length);
    const where = (a) => {
      const n = a.municipios.length, tot = M.mun.municipios.length;
      return n === tot ? `los ${tot} municipios` : n <= 2 ? listNames(a.municipios.map((x) => x.name)) : `${n} municipios`;
    };
    let title;
    if (dayAlerts.length) {
      // Prioridad temática para el titular: calor, incendios, lluvia, viento, UV
      const PRI = { heat_index: 1, fwi: 2, precip: 3, precip_24h: 3, gusts: 4, uv: 5, humidex: 6, thom: 7 };
      const GROUP = { heat_index: "calor", humidex: "calor", thom: "calor", precip: "lluvia", precip_24h: "lluvia", uv: "uv", fwi: "fwi", gusts: "viento" };
      const ranked = dayAlerts.slice().sort((a, b) => b.level - a.level || (PRI[a.key] || 9) - (PRI[b.key] || 9) || b.municipios.length - a.municipios.length);
      const picks = [], seen = new Set();
      for (const a of ranked) {
        const gk = GROUP[a.key] || a.key;
        if (seen.has(gk)) continue;
        seen.add(gk); picks.push(a);
        if (picks.length === 2) break;
      }
      // "Humidex: gran incomodidad" -> "gran incomodidad (Humidex)"
      const phrase = (t) => (t.includes(":") ? `${t.split(":")[1].trim()} (${t.split(":")[0].trim()})` : t);
      const parts = picks.map((a, k) => `${k ? lcFirst(phrase(a.title)) : cap(phrase(a.title))} en ${where(a)}`);
      const body = parts.length === 2 ? `${parts[0]}${where(picks[0]).includes(" y ") ? "; " : " y "}${parts[1]}` : parts[0];
      title = firstDay === today ? body : `${cap(relDay(firstDay, today))}: ${lcFirst(body)}`;
    } else {
      title = `Máxima de ${r1(ess.best.t[0], 0)} °C en ${ess.best.t[1]}`;
    }
    $("#leadTitle").textContent = title;
    $("#leadKicker").textContent = cap(dayLong(today));
    const { best } = ess;
    const fT = (p) => { const q = parseT(p); return `${relDay(q.date, today)} hacia las ${hourTxt(q.h)}`; };
    const rainTxt = best.rain[0] < 0.5 ? "No se espera lluvia significativa en las cabeceras en las próximas 48 horas." : `La lluvia más abundante en las próximas 48 horas se espera en ${best.rain[1]}, con ${r1(best.rain[0], 1)} mm.`;
    const n = dayAlerts.length;
    $("#leadDek").textContent = `En las próximas 24 horas la temperatura más alta en las cabeceras será de ${r1(best.t[0], 0)} °C en ${best.t[1]}, ${fT(best.t[2])}, y la sensación térmica llegará a ${r1(best.h[0], 0)} °C en ${best.h[1]}. El índice UV alcanzará ${r1(best.uv[0], 0)} (${catOf("uv", shown(best.uv[0], 0))[1].toLowerCase()}). ${rainTxt}${n ? ` Hay ${n} ${n === 1 ? "alerta vigente" : "alertas vigentes"} para ${relDay(firstDay, today)}.` : ""}`;
  }

  function sparkline(arr, nowAt = 0) {
    const w = 160, h = 30, pad = 2;
    const lo = Math.min(...arr), hi = Math.max(...arr), sp = Math.max(hi - lo, 1);
    const X = (i) => pad + (i / (arr.length - 1)) * (w - 2 * pad), Y = (v) => h - pad - ((v - lo) / sp) * (h - 2 * pad);
    const d = arr.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join("");
    const iMax = arr.indexOf(hi), iMin = arr.indexOf(lo);
    // Marcas de medianoche
    let ticks = "";
    for (let k = 1; k < arr.length; k++) { const t = M.mun.times[M.nowIdx + k]; if (t && t.endsWith("T00:00")) ticks += `<line x1="${X(k)}" x2="${X(k)}" y1="0" y2="${h}" class="sp-mid"/>`; }
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Temperatura de las próximas 48 horas, entre ${r1(lo, 0)} y ${r1(hi, 0)} °C">${ticks}<path d="${d}" class="sp-line"/><circle cx="${X(iMax)}" cy="${Y(hi)}" r="2.2" class="sp-max"/><circle cx="${X(iMin)}" cy="${Y(lo)}" r="2.2" class="sp-min"/></svg>`;
  }

  function nowTable() {
    const D = M.mun, i = M.nowIdx;
    const rows = D.municipios.slice().sort((a, b) => b.lat - a.lat).map((m) => {
      const S = m.series;
      const T24 = S.temp.slice(i, i + 24), U24 = S.uv.slice(i, i + 24);
      const T48 = S.temp.slice(i, i + 48);
      return `<tr data-id="${m.id}" tabindex="0" aria-label="Ver pronóstico de ${m.name}">
        <th scope="row">${m.name}<small>${m.elevation} m</small></th>
        <td class="num big">${r1(S.temp[i], 0)}°</td>
        <td class="num">${chip("heat_index", S.heat_index[i], 0, "°")}</td>
        <td class="num col-opt">${r1(S.rh[i], 0)} %</td>
        <td class="col-opt wind-cell"><i class="wdir" style="--r:${(S.wind_dir[i] + 180) % 360}deg" aria-hidden="true"></i>${r1(S.wind[i] * 3.6, 0)} <small>${dirShort(S.wind_dir[i])}</small></td>
        <td class="num">${r1(Math.max(...T24), 0)}° <span class="muted">/ ${r1(Math.min(...T24), 0)}°</span></td>
        <td class="num col-opt">${chip("uv", Math.max(...U24), 0)}</td>
        <td class="spark-col">${sparkline(T48)}</td>
      </tr>`;
    }).join("");
    $("#nowRows").innerHTML = rows;
    $("#nowRows").querySelectorAll("tr").forEach((tr) => {
      const go = () => window.selectMunicipio?.(tr.dataset.id, true);
      tr.addEventListener("click", go);
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    });
    $("#nowCap").textContent = `Pronóstico del modelo para ${relDay(D.times[i].slice(0, 10), M.nowKey.slice(0, 10))} a las ${hourTxt(parseT(D.times[i]).h)} y las próximas 24 y 48 horas. Sensación térmica según el índice de calor del NWS; UV según la escala de la OMS.`;
  }

  function renderFront() {
    const ess = essentials();
    leadStory(ess);
    nowTable();
    drawFrontMap();
    let t;
    window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(() => placeFrontLabels(frontStep()), 150); });
  }

  /* =========================================================
     MAPAS DE 1 KM
     ========================================================= */
  let mxMap, ovA, ovB, ovShade, arrows, canvas, ctx, front = 0, firstDraw = true, drawToken = 0;
  const OPACITY = 0.88;

  function initModelMap() {
    const g = M.meta.grid;
    const south = g.lat0, west = g.lon0, north = g.lat0 + g.ny * g.res, east = g.lon0 + g.nx * g.res;
    const bounds = [[south, west], [north, east]];
    mxMap = L.map("modelMap", { scrollWheelZoom: false, zoomControl: false, minZoom: 7, maxBounds: [[south - 1.5, west - 2], [north + 1.5, east + 2]] })
      .fitBounds(bounds, { padding: [8, 8] });
    L.control.zoom({ position: "bottomright" }).addTo(mxMap);
    const ESRI = "https://services.arcgisonline.com/ArcGIS/rest/services/";
    mxMap.createPane("labels"); mxMap.getPane("labels").style.zIndex = 650; mxMap.getPane("labels").style.pointerEvents = "none";
    mxMap.createPane("base"); mxMap.getPane("base").style.zIndex = 150;
    fetch("assets/geo/region.geojson").then((r) => r.json()).then((geo) =>
      L.geoJSON(geo, { pane: "base", interactive: false, style: { color: "#b9ad97", weight: .8, fillColor: "#e9e2d2", fillOpacity: 1 } }).addTo(mxMap)).catch(() => {});
    L.tileLayer(`${ESRI}Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16, attribution: "Mapa base © Esri · Modelo: GISA-Uniguajira con datos ECMWF, DWD, Météo-France, ECCC y NOAA vía Open-Meteo" }).addTo(mxMap);
    L.tileLayer(`${ESRI}Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16, pane: "labels" }).addTo(mxMap);

    canvas = document.createElement("canvas");
    canvas.width = g.nx; canvas.height = g.ny;
    ctx = canvas.getContext("2d");
    const blank = canvas.toDataURL();
    ovA = L.imageOverlay(blank, bounds, { opacity: OPACITY, className: "mx-overlay" }).addTo(mxMap);
    ovB = L.imageOverlay(blank, bounds, { opacity: 0, className: "mx-overlay" }).addTo(mxMap);

    // Relieve sombreado encima del campo (mezcla "multiplicar")
    const S = buildShade();
    const sc = document.createElement("canvas"); sc.width = S.w; sc.height = S.h;
    const sx = sc.getContext("2d"), si = sx.createImageData(S.w, S.h);
    for (let p = 0; p < S.w * S.h; p++) {
      if (!S.mask[p]) continue;
      const L_ = Math.min(Math.max(S.shade[p] / 0.7071, 0), 1);
      const v = Math.round(255 * (1 - 0.5 * (1 - L_)));
      si.data[p * 4] = v; si.data[p * 4 + 1] = v; si.data[p * 4 + 2] = v; si.data[p * 4 + 3] = 255;
    }
    sx.putImageData(si, 0, 0);
    ovShade = L.imageOverlay(sc.toDataURL(), bounds, { opacity: 1, className: "mx-shade", interactive: false }).addTo(mxMap);
    arrows = L.layerGroup().addTo(mxMap);

    fetch("assets/geo/guajira.geojson").then((r) => r.json()).then((geo) => {
      L.geoJSON(geo, { interactive: false, style: { color: "#14181b", weight: 1.2, fill: false, opacity: .9 } }).addTo(mxMap);
    }).catch(() => {});
    M.mun.municipios.forEach((m) => {
      L.circleMarker([m.lat, m.lon], { radius: 3, color: "#fff", weight: 1, fillColor: "#14181b", fillOpacity: 1, pane: "labels" })
        .addTo(mxMap).bindTooltip(m.name, { direction: "top", className: "mx-tip" });
    });
    mxMap.on("mousemove", onHover);
    mxMap.on("mouseout", () => ($("#mxHover").hidden = true));
  }

  function cellAt(lat, lng) {
    const g = M.meta.grid;
    const i = Math.floor((lng - g.lon0) / g.res), j = Math.floor((lat - g.lat0) / g.res);
    if (i < 0 || j < 0 || i >= g.nx || j >= g.ny) return -1;
    return M.lookup[j * g.nx + i];
  }

  function onHover(e) {
    const k = cellAt(e.latlng.lat, e.latlng.lng);
    const box = $("#mxHover");
    if (k < 0) { box.hidden = true; return; }
    const v = currentVar(), data = M.fields.get(v.key);
    if (!data) return;
    const n = M.meta.grid.cells, step = Math.min(M.step, v.steps - 1);
    const val = valueOf(v, data[step * n + k]);
    const z = valueOf(M.vars.elev, M.fields.get("elev")[k]);
    let extra = "";
    if (v.key === "wind") { const wd = M.fields.get("wind_dir"); if (wd) extra = ` del ${dirLong(valueOf(M.vars.wind_dir, wd[step * n + k]))}`; }
    const cat = CATS[v.key] ? `<span class="hv-cat">${catOf(v.key, shown(val, v.decimals))[1]}</span>` : "";
    box.innerHTML = `<b>${r1(val, v.decimals)} ${v.unit}</b>${extra}${cat}<small>${e.latlng.lat.toFixed(3).replace(".", ",")}° N · ${Math.abs(e.latlng.lng).toFixed(3).replace(".", ",")}° O · ${z != null ? Math.round(z).toLocaleString("es-CO") + " m" : ""}</small>`;
    const p = e.containerPoint, W = $("#modelMap").clientWidth;
    const flip = p.x > W - 200;
    box.style.transform = `translate(${flip ? p.x - 14 : p.x + 14}px, ${p.y + 14}px) translateX(${flip ? "-100%" : "0"})`;
    box.hidden = false;
  }

  const currentVar = () => M.vars[M.varKey];

  async function ensureField(key) {
    if (M.fields.has(key)) return M.fields.get(key);
    const img = await getPNG(`${BASE}fields/${key}.png`);
    const arr = unstack(img, M.vars[key].steps);
    M.fields.set(key, arr);
    return arr;
  }

  function draw() {
    const v = currentVar(), data = M.fields.get(v.key);
    if (!data) return;
    const g = M.meta.grid, n = g.cells;
    const step = Math.min(M.step, v.steps - 1);
    const img = ctx.createImageData(g.nx, g.ny);
    const lut = v._lut || (v._lut = lutFor(v));
    const off = step * n;
    for (let k = 0; k < n; k++) {
      const idx = M.cells[k];
      const j = Math.floor(idx / g.nx), i = idx - j * g.nx;
      const p = ((g.ny - 1 - j) * g.nx + i) * 4, q = data[off + k] * 4;
      img.data[p] = lut[q]; img.data[p + 1] = lut[q + 1]; img.data[p + 2] = lut[q + 2]; img.data[p + 3] = lut[q + 3];
    }
    ctx.putImageData(img, 0, 0);
    const url = canvas.toDataURL();
    // Fundido entre el cuadro anterior y el nuevo
    const next = front ? ovA : ovB, cur = front ? ovB : ovA;
    if (firstDraw || reduce) { cur.setUrl(url); cur.setOpacity(OPACITY); firstDraw = false; }
    else {
      const token = ++drawToken;
      next.off("load");
      next.once("load", () => { if (token !== drawToken) return; next.setOpacity(OPACITY); cur.setOpacity(0); front = 1 - front; });
      next.setUrl(url);
    }
    drawArrows(step);
    updateTimeLabel();
  }

  function drawArrows(step) {
    arrows.clearLayers();
    if (M.varKey !== "wind") return;
    const g = M.meta.grid, n = g.cells, wd = M.fields.get("wind_dir"), ws = M.fields.get("wind");
    if (!wd || !ws) return;
    const every = 16;
    for (let j = 8; j < g.ny; j += every) {
      for (let i = 8; i < g.nx; i += every) {
        const k = M.lookup[j * g.nx + i];
        if (k < 0) continue;
        const d = valueOf(M.vars.wind_dir, wd[step * n + k]), s = valueOf(M.vars.wind, ws[step * n + k]);
        const lat = g.lat0 + (j + 0.5) * g.res, lng = g.lon0 + (i + 0.5) * g.res;
        const size = 10 + Math.min(s, 12) * 1.4;
        L.marker([lat, lng], { interactive: false, icon: L.divIcon({ className: "", iconSize: [0, 0], html: `<i class="mx-arrow" style="--r:${(d + 180) % 360}deg;--s:${size}px"></i>` }) }).addTo(arrows);
      }
    }
  }

  function timeText() {
    const v = currentVar();
    if (v.kind === "static") return "Relieve (fijo)";
    if (v.kind === "daily") return `FWI del ${dayName(v.days[Math.min(M.step, v.steps - 1)])} (mediodía)`;
    return tLabel(M.meta.times[Math.min(M.step, v.steps - 1)]);
  }
  function updateTimeLabel() {
    const v = currentVar(), out = $("#mxTimeLabel"), slider = $("#mxTime");
    const txt = timeText();
    out.textContent = txt;
    slider.setAttribute("aria-valuetext", txt);
    $("#mxCaption").textContent = `${v.name}${v.unit ? ` (${v.unit})` : ""} · ${txt}. Pase el cursor sobre el mapa para leer el valor de cada celda.`;
    const pct = v.steps > 1 ? (Math.min(M.step, v.steps - 1) / (v.steps - 1)) * 100 : 0;
    slider.style.setProperty("--pct", pct + "%");
  }

  function renderTicks() {
    const v = currentVar(), box = $("#mxTicks");
    if (v.kind === "hourly") {
      const t = M.meta.times.slice(0, v.steps);
      const marks = [];
      t.forEach((s, i) => { if (s.endsWith("T00:00") && i > 0) marks.push([i, dayName(s.slice(0, 10))]); });
      box.innerHTML = marks.map(([i, txt]) => `<span style="left:${(i / (v.steps - 1)) * 100}%">${txt}</span>`).join("");
    } else if (v.kind === "daily") {
      box.innerHTML = v.days.map((d, i) => `<span style="left:${(i / Math.max(v.steps - 1, 1)) * 100}%">${dayName(d)}</span>`).join("");
    } else box.innerHTML = "";
  }

  function renderLegend() {
    const v = currentVar(), stops = SCALES[v.scale];
    const lo = v.min, hi = v.max, n = 24, cols = [];
    for (let i = 0; i <= n; i++) { const c = colorAt(stops, lo + (i / n) * (hi - lo)); cols.push(`rgba(${c[0]},${c[1]},${c[2]},${Math.max(c[3] / 255, .35)}) ${(i / n) * 100}%`); }
    const ticks = [0, .25, .5, .75, 1].map((t) => `<span>${r1(lo + t * (hi - lo), v.decimals && hi - lo < 10 ? 1 : 0)}</span>`).join("");
    let cats = "";
    if (CATS[v.key]) {
      cats = `<ul class="mx-cats">${CATS[v.key].map((c, i) => {
        const from = i === 0 ? null : CATS[v.key][i - 1][0];
        const rng = from == null ? `< ${c[0]}` : c[0] === Infinity ? `≥ ${from}` : `${from}–${c[0]}`;
        return `<li><i style="background:${c[2]}"></i>${c[1]} <em>${rng}</em></li>`;
      }).join("")}</ul>`;
    }
    $("#mxLegend").innerHTML = `<p class="mx-legend__title">${v.name}${v.unit ? ` <small>${v.unit}</small>` : ""}</p>
      <div class="mx-legend__bar" style="background:linear-gradient(90deg,${cols.join(",")})"></div>
      <div class="mx-legend__ticks">${ticks}</div>${cats}
      <p class="mx-legend__note">Escala ajustada al mínimo y máximo de esta corrida en todo el departamento.</p>`;
  }

  async function selectVar(key) {
    stopPlay();
    M.varKey = key;
    const v = currentVar(), slider = $("#mxTime");
    slider.max = Math.max(v.steps - 1, 0);
    slider.disabled = v.steps <= 1;
    $("#mxPlay").disabled = v.steps <= 1;
    if (v.kind !== "hourly") M.step = 0;
    else if (M.step === 0) M.step = Math.max(frontStep(), 0);
    M.step = Math.min(M.step, v.steps - 1);
    slider.value = M.step;
    document.querySelectorAll("#mxVars button").forEach((b) => { const on = b.dataset.var === key; b.classList.toggle("is-active", on); b.setAttribute("aria-checked", on); b.tabIndex = on ? 0 : -1; });
    renderLegend();
    renderTicks();
    $("#mxExplain p:last-child").textContent = M.summaries[key] || "";
    $("#mxHowBody").innerHTML = `<p>${METHOD[key] || ""}</p>`;
    await ensureField(key);
    if (key === "wind") await ensureField("wind_dir");
    draw();
  }

  function stopPlay() {
    clearInterval(M.timer); M.timer = null;
    $("#mxPlay").innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 5v14l12-7z" fill="currentColor"/></svg>`;
    $("#mxPlay").setAttribute("aria-label", "Reproducir");
  }
  function togglePlay() {
    if (M.timer) { stopPlay(); return; }
    $("#mxPlay").innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>`;
    $("#mxPlay").setAttribute("aria-label", "Pausar");
    M.timer = setInterval(() => {
      const v = currentVar();
      M.step = (M.step + 1) % v.steps;
      $("#mxTime").value = M.step;
      draw();
    }, 700);
  }

  function setupMapControls() {
    const groups = [
      ["Variables", ["temp", "rh", "wind", "precip", "precip_acc", "pressure", "radiation"]],
      ["Índices", ["heat_index", "uv", "uv_time", "humidex", "thom", "fwi"]],
      ["Territorio", ["elev"]],
    ];
    const short = { temp: "Temperatura", rh: "Humedad relativa", wind: "Viento", precip: "Lluvia por hora", precip_acc: "Lluvia acumulada", pressure: "Presión", radiation: "Radiación solar", heat_index: "Índice de calor", uv: "Índice UV", uv_time: "Exposición al sol", humidex: "Humidex", thom: "Thom", fwi: "Incendios (FWI)", elev: "Relieve" };
    $("#mxVars").innerHTML = groups.map(([g, keys]) => `<div class="mx__group"><p class="h-label">${g}</p><div class="mx__btns">${keys.filter((k) => M.vars[k]).map((k) =>
      `<button type="button" role="radio" data-var="${k}" aria-checked="false" title="${M.vars[k].name}">${short[k] || M.vars[k].name}</button>`).join("")}</div></div>`).join("");
    const btns = Array.from(document.querySelectorAll("#mxVars button"));
    btns.forEach((b, i) => {
      b.addEventListener("click", () => selectVar(b.dataset.var));
      b.addEventListener("keydown", (e) => {
        const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        const nb = btns[(i + d + btns.length) % btns.length];
        nb.focus(); selectVar(nb.dataset.var);
      });
    });
    $("#mxTime").addEventListener("input", (e) => { stopPlay(); M.step = +e.target.value; draw(); });
    $("#mxPlay").addEventListener("click", togglePlay);
  }

  /* =========================================================
     PRONÓSTICO POR MUNICIPIO
     ========================================================= */
  const charts = {};
  let munSel = "riohacha";

  function munView() {
    const D = M.mun, m = D.municipios.find((x) => x.id === munSel) || D.municipios[0];
    const nowIdx = M.nowIdx;
    const from = Math.max(nowIdx - 12, 0);
    const T = D.times.slice(from);
    const S = {};
    Object.keys(m.series).forEach((k) => (S[k] = m.series[k].slice(from)));
    return { D, m, T, S, nowRel: nowIdx - from, today: M.nowKey.slice(0, 10) };
  }

  function baseOpts(nowRel, yTitle, n, extra = {}) {
    const anim = window.fx?.progressive(n, 1000);
    return {
      responsive: true, maintainAspectRatio: false,
      ...(anim ? { animations: anim } : { animation: false }),
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "bottom", align: "start", labels: { usePointStyle: false } }, nowLine: { idx: nowRel }, ...extra.plugins },
      scales: {
        x: { ticks: { maxTicksLimit: 9, maxRotation: 0, autoSkip: true, font: { family: cssv("--mono"), size: 10 } }, grid: { display: false }, border: { color: cssv("--ink") } },
        y: { title: { display: true, text: yTitle, font: { family: cssv("--mono"), size: 10 } }, ticks: { font: { family: cssv("--mono"), size: 10 } }, grid: { color: cssv("--rule-soft") }, border: { display: false }, ...(extra.y || {}) },
        ...(extra.scales || {}),
      },
    };
  }
  const nowLine = {
    id: "nowLine",
    afterDraw(chart, _a, o) {
      if (o.idx == null || o.idx < 0) return;
      const x = chart.scales.x.getPixelForValue(o.idx), { top, bottom } = chart.chartArea, c = chart.ctx;
      c.save(); c.strokeStyle = cssv("--ink"); c.lineWidth = 1; c.setLineDash([2, 3]); c.beginPath(); c.moveTo(x, top); c.lineTo(x, bottom); c.stroke();
      c.fillStyle = cssv("--ink"); c.font = `500 10px ${cssv("--mono")}`; c.fillText("AHORA", x + 4, top + 10); c.restore();
    },
  };
  function mkChart(id, cfg) {
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(document.getElementById(id), { ...cfg, plugins: [nowLine] });
  }
  const shortLabel = (s) => { const p = parseT(s); return p.h === 0 ? dayName(p.date) : hourShort(p.h); };

  function renderCharts() {
    window.chartDefaults?.();
    const { T, S, nowRel } = munView();
    const labels = T.map(shortLabel);
    const tipTitle = { callbacks: { title: (it) => tLabel(T[it[0].dataIndex]) } };
    const n = T.length;
    mkChart("munTemp", { type: "line", data: { labels, datasets: [
      { label: "Temperatura", data: S.temp, borderColor: cssv("--c-warm"), backgroundColor: "rgba(181,69,43,.08)", fill: true, tension: .3, pointRadius: 0, borderWidth: 1.8 },
      { label: "Índice de calor", data: S.heat_index, borderColor: cssv("--c-heat"), borderDash: [5, 3], tension: .3, pointRadius: 0, borderWidth: 1.4 },
    ] }, options: baseOpts(nowRel, "°C", n, { plugins: { tooltip: tipTitle } }) });
    mkChart("munRh", { type: "line", data: { labels, datasets: [
      { label: "Humedad relativa", data: S.rh, borderColor: cssv("--accent"), backgroundColor: "rgba(12,82,116,.08)", fill: true, tension: .3, pointRadius: 0, borderWidth: 1.8 },
    ] }, options: baseOpts(nowRel, "%", n, { y: { min: 0, max: 100 }, plugins: { tooltip: tipTitle } }) });
    let acc = 0; const accum = S.precip.map((p, i) => (i < nowRel ? null : (acc += p)));
    mkChart("munRain", { data: { labels, datasets: [
      { type: "bar", label: "Lluvia por hora", data: S.precip, backgroundColor: cssv("--c-rain"), borderRadius: 0, yAxisID: "y" },
      { type: "line", label: "Acumulado desde ahora", data: accum, borderColor: cssv("--ink"), pointRadius: 0, borderWidth: 1.4, tension: .2, yAxisID: "y1" },
    ] }, options: baseOpts(nowRel, "mm/h", n, { y: { beginAtZero: true, suggestedMax: 2 }, plugins: { tooltip: tipTitle },
      scales: { y1: { position: "right", beginAtZero: true, suggestedMax: 5, title: { display: true, text: "mm", font: { family: cssv("--mono"), size: 10 } }, ticks: { font: { family: cssv("--mono"), size: 10 } }, grid: { display: false }, border: { display: false } } } }) });
    mkChart("munWind", { type: "line", data: { labels, datasets: [
      { label: "Velocidad", data: S.wind, borderColor: cssv("--c-wind"), backgroundColor: cssv("--c-wind"), tension: .3, borderWidth: 1.8,
        pointStyle: "triangle", pointRotation: (c) => ((S.wind_dir[c.dataIndex] ?? 0) + 180) % 360, pointRadius: (c) => (c.dataIndex % 3 === 0 ? 4 : 0) },
      { label: "Ráfagas", data: S.gusts, borderColor: cssv("--c-warm"), borderDash: [5, 3], pointRadius: 0, borderWidth: 1.3, tension: .3 },
    ] }, options: baseOpts(nowRel, "m/s", n, { y: { beginAtZero: true }, plugins: { tooltip: { callbacks: { ...tipTitle.callbacks, afterBody: (it) => `Dirección: del ${dirLong(S.wind_dir[it[0].dataIndex])}` } } } }) });
  }

  function renderMunicipio() {
    const { m, T, S, nowRel, today } = munView();
    const fut = (arr) => arr.slice(nowRel);
    const futT = T.slice(nowRel);
    const grid = document.querySelector(".mun-grid");
    window.fx ? window.fx.whenVisible(grid, renderCharts) : renderCharts();

    const fT = fut(S.temp), fH = fut(S.heat_index), fR = fut(S.rh), fP = fut(S.precip), fW = fut(S.wind), fG = fut(S.gusts), fD = fut(S.wind_dir);
    const iMax = fT.indexOf(Math.max(...fT)), iMin = fT.indexOf(Math.min(...fT)), iH = fH.indexOf(Math.max(...fH));
    const when = (i) => { const p = parseT(futT[i]); return `${relDay(p.date, today)} a las ${hourTxt(p.h)}`; };
    const lect = (t) => `<b>Lectura.</b> ${t.replace(/m\.\./g, "m.")}`;
    $("#noteTemp").innerHTML = lect(`Máxima de ${r1(fT[iMax], 0)} °C ${when(iMax)} y mínima de ${r1(fT[iMin], 0)} °C ${when(iMin)}. La sensación térmica llegará a ${r1(fH[iH], 0)} °C (${catOf("heat_index", shown(fH[iH], 0))[1].toLowerCase()}).`);
    const iRl = fR.indexOf(Math.min(...fR)), iRh = fR.indexOf(Math.max(...fR));
    $("#noteRh").innerHTML = lect(`La humedad bajará hasta ${r1(fR[iRl], 0)} % ${when(iRl)} y subirá a ${r1(fR[iRh], 0)} % ${when(iRh)}. Humedad alta con calor aumenta la sensación de bochorno.`);
    const tot = fP.reduce((a, b) => a + b, 0), iP = fP.indexOf(Math.max(...fP));
    $("#noteRain").innerHTML = lect(tot < 0.5 ? "No se espera lluvia significativa en los próximos días (menos de 0,5 mm en total)." : `Se esperan ${r1(tot, 1)} mm en total. La hora más lluviosa será ${when(iP)}, con ${r1(fP[iP], 1)} mm.`);
    const iW = fW.indexOf(Math.max(...fW));
    const md = Math.atan2(fD.reduce((a, d) => a + Math.sin(d * Math.PI / 180), 0), fD.reduce((a, d) => a + Math.cos(d * Math.PI / 180), 0)) * 180 / Math.PI;
    $("#noteWind").innerHTML = lect(`Viento predominante del ${dirLong((md + 360) % 360)}. Máximo de ${r1(fW[iW], 1)} m/s (${r1(fW[iW] * 3.6, 0)} km/h) ${when(iW)}, con ráfagas de hasta ${r1(Math.max(...fG), 1)} m/s.`);
    $("#munSummary p:last-child").textContent = (m.summary || "").replace(/(\d)\.(\d)/g, "$1,$2");
    $("#munSource").textContent = `Punto de pronóstico: cabecera de ${m.name} (${m.lat.toFixed(3).replace(".", ",")}° N, ${Math.abs(m.lon).toFixed(3).replace(".", ",")}° O, ${m.elevation} m; código DANE ${m.dane || "—"}). Fuente: modelo GISA de 1 km (media de ECMWF, ICON, ARPEGE y GEM), corrida del ${fmtRun()}`.replace(/\.?$/, ".");

    const days = [...new Set(futT.map((t) => t.slice(0, 10)))].slice(0, 3);
    $("#munDays").innerHTML = days.map((d) => {
      const ix = futT.map((t, i) => (t.startsWith(d) ? i : -1)).filter((i) => i >= 0);
      const pick = (a) => ix.map((i) => a[i]);
      const tmax = Math.max(...pick(fT)), tmin = Math.min(...pick(fT)), rain = pick(fP).reduce((a, b) => a + b, 0);
      const hi = Math.max(...pick(fH)), uv = Math.max(...pick(fut(S.uv)));
      const fwi = m.fwi[d]?.fwi;
      return `<article class="mday">
        <h4>${cap(relDay(d, today))}<small>${dayName(d)}</small></h4>
        <p class="mday__t"><b>${r1(tmax, 0)}°</b><span>${r1(tmin, 0)}°</span></p>
        <dl>
          <div><dt>Lluvia</dt><dd>${r1(rain, 1)} mm</dd></div>
          <div><dt>Sensación</dt><dd>${chip("heat_index", hi, 0, "°")}</dd></div>
          <div><dt>UV máx.</dt><dd>${chip("uv", uv, 0)}</dd></div>
          <div><dt>FWI</dt><dd>${fwi != null ? chip("fwi", fwi, 0) : "--"}</dd></div>
        </dl></article>`;
    }).join("");
  }

  function fmtRun() {
    const gen = new Date(M.meta.generated);
    return gen.toLocaleString("es-CO", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
  }

  function setupMunicipios() {
    const sel = $("#munSelect");
    sel.innerHTML = M.mun.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map((m) => `<option value="${m.id}">${m.name}</option>`).join("");
    sel.value = munSel;
    sel.addEventListener("change", (e) => { munSel = e.target.value; renderMunicipio(); });
  }
  window.selectMunicipio = (id, scroll) => {
    const map = { nazareth: "uribia" };
    const mid = map[id] || id;
    if (!M.mun || !M.mun.municipios.some((m) => m.id === mid)) return false;
    munSel = mid; $("#munSelect").value = mid; renderMunicipio();
    if (scroll) {
      const el = document.getElementById("municipios"), nav = document.querySelector(".sections");
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - (nav ? nav.offsetHeight : 0) - 8, behavior: reduce ? "auto" : "smooth" });
    }
    return true;
  };

  /* =========================================================
     ALERTAS E ÍNDICES
     ========================================================= */
  const LEVEL = { 1: ["Aviso", "lvl-1"], 2: ["Alerta", "lvl-2"], 3: ["Peligro", "lvl-3"] };

  function renderAlerts() {
    const box = $("#alertList"), today = M.nowKey.slice(0, 10);
    const list = M.alerts.filter((a) => a.day >= today);
    const days = [...new Set(list.map((a) => a.day))].sort();
    if (!list.length) { box.innerHTML = `<div class="alert-none"><b>Sin alertas.</b> No se esperan condiciones peligrosas hoy ni en los próximos dos días.</div>`; return; }
    box.innerHTML = days.map((d) => {
      const items = list.filter((a) => a.day === d).sort((a, b) => b.level - a.level);
      return `<div class="alert-day">
        <h3 class="alert-day__head">${cap(relDay(d, today))} <small>${dayName(d)} · ${items.length} ${items.length === 1 ? "alerta" : "alertas"}</small></h3>
        <ol class="alert-items">${items.map((a) => {
          const [lvl, cls] = LEVEL[a.level];
          const dec = a.unit === "mm" || a.unit === "km/h" || a.key === "uv" ? 0 : 1;
          const hrs = (h) => { if (!h) return ""; const [x, y] = h.split(" a "); return x === y ? `a las ${x}` : `de ${h}`; };
          const mun = a.municipios.map((h) => `<li><span>${h.name}</span> <b>${r1(h.value, dec)}${a.unit ? " " + a.unit : ""}</b>${h.hours ? ` <small>${hrs(h.hours)}</small>` : ""}</li>`);
          const shownN = 4;
          const head = mun.slice(0, shownN).join(""), rest = mun.slice(shownN).join("");
          return `<li class="alert ${cls}">
            <p class="alert__lvl">${lvl}</p>
            <h4>${a.title}</h4>
            <ul class="alert__mun">${head}</ul>
            ${rest ? `<details class="alert__more"><summary>y ${mun.length - shownN} municipios más</summary><ul class="alert__mun">${rest}</ul></details>` : ""}
            <p class="alert__advice">${a.advice}</p></li>`;
        }).join("")}</ol></div>`;
    }).join("");
  }

  function tomorrowIdx(D) {
    const t = dateObj(M.nowKey.slice(0, 10)); t.setDate(t.getDate() + 1);
    let tom = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
    let idx = D.times.map((s, i) => (s.startsWith(tom) ? i : -1)).filter((i) => i >= 0);
    if (idx.length < 12) { // datos viejos: usar el último día completo disponible
      const lastDay = D.times[D.times.length - 1].slice(0, 10);
      tom = lastDay; idx = D.times.map((s, i) => (s.startsWith(tom) ? i : -1)).filter((i) => i >= 0);
    }
    return { tom, idx };
  }

  function panelHeat() {
    const D = M.mun, { tom, idx } = tomorrowIdx(D);
    const hrs = idx.filter((i) => { const h = parseT(D.times[i]).h; return h >= 6 && h <= 20; });
    const rows = D.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map((m) =>
      `<tr><th scope="row">${m.name}</th>${hrs.map((i) => { const v = m.series.heat_index[i]; const c = catOf("heat_index", Math.round(v)); return `<td style="background:${c[2]};color:${textOn(c[2])}" title="${m.name}, ${hourTxt(parseT(D.times[i]).h)}: ${r1(v, 1)} °C (${c[1]})">${Math.round(v)}</td>`; }).join("")}</tr>`).join("");
    const all = D.municipios.flatMap((m) => hrs.map((i) => [m.series.heat_index[i], m.name, parseT(D.times[i]).h]));
    const top = all.sort((a, b) => b[0] - a[0])[0];
    return `<h3>Índice de calor hora por hora · ${dayName(tom)}</h3>
      <p class="ai-inline"><span class="ai-note__tag">Explicación automática</span> ${cap(relDay(tom, M.nowKey.slice(0, 10)))} la sensación térmica más alta será de ${r1(top[0], 0)} °C en ${top[1]} hacia las ${hourTxt(top[2])} (${catOf("heat_index", shown(top[0], 0))[1].toLowerCase()}). Las horas de más riesgo van de las 10 de la mañana a las 4 de la tarde.</p>
      <div class="table-wrap"><table class="heat"><thead><tr><th scope="col">Municipio</th>${hrs.map((i) => `<th scope="col">${hourShort(parseT(D.times[i]).h).replace(" a. m.", "a").replace(" p. m.", "p")}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>
      ${catLegend("heat_index")}
      <details class="howto"><summary>¿Cómo se calcula?</summary><p>${METHOD.heat_index}</p></details>`;
  }

  function uvAdvice(uv) {
    const u = Math.round(uv);
    if (u <= 2) return "Índice bajo (0–2): no se necesita protección; puede estar al aire libre sin riesgo.";
    if (u <= 7) return "Índice moderado o alto (3–7): se necesita protección. Busque sombra al mediodía y use camisa, sombrero y protector solar.";
    return "Índice muy alto o extremo (8 o más): se necesita protección extra. Evite salir entre las 10 a. m. y las 3 p. m., busque sombra y use camisa, sombrero, gafas y protector solar FPS 30 o más.";
  }

  function panelUV() {
    const D = M.mun, { tom, idx } = tomorrowIdx(D);
    const MED = { I: 200, II: 250, III: 300, IV: 450, V: 600, VI: 1000 };
    const rows = D.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map((m) => {
      const vals = idx.map((i) => m.series.uv[i]); const uv = Math.max(...vals); const h = parseT(D.times[idx[vals.indexOf(uv)]]).h;
      const mins = Object.values(MED).map((med) => (uv > 0.05 ? Math.min(Math.round(med / (uv * 0.025 * 60)), 240) : 240));
      return `<tr><th scope="row">${m.name}</th><td>${chip("uv", uv, 0)}</td><td class="num">${hourTxt(h)}</td>${mins.map((t) => `<td class="num">${t >= 240 ? "+240" : t} min</td>`).join("")}</tr>`;
    }).join("");
    const maxUV = Math.max(...D.municipios.flatMap((m) => idx.map((i) => m.series.uv[i])));
    return `<h3>Índice UV y tiempo máximo de exposición al sol · ${dayName(tom)}</h3>
      <p class="ai-inline"><span class="ai-note__tag">Explicación automática</span> ${cap(relDay(tom, M.nowKey.slice(0, 10)))} el índice UV llegará a ${r1(maxUV, 0)} (${catOf("uv", shown(maxUV, 0))[1].toLowerCase()}). La tabla muestra cuántos minutos puede estar al sol, sin protección, cada tipo de piel antes de quemarse, a la hora de mayor radiación.</p>
      <p class="ai-inline"><span class="ai-note__tag">Recomendación OMS</span> ${uvAdvice(maxUV)}</p>
      <div class="table-wrap"><table class="ixt"><thead><tr><th scope="col">Municipio</th><th scope="col">UV máx.</th><th scope="col" class="num">Hora</th><th scope="col" class="num">Piel I<br><small>muy clara</small></th><th scope="col" class="num">II<br><small>clara</small></th><th scope="col" class="num">III<br><small>morena clara</small></th><th scope="col" class="num">IV<br><small>morena</small></th><th scope="col" class="num">V<br><small>oscura</small></th><th scope="col" class="num">VI<br><small>muy oscura</small></th></tr></thead><tbody>${rows}</tbody></table></div>
      ${catLegend("uv")}
      <details class="howto"><summary>¿Cómo se calcula?</summary><p>${METHOD.uv}</p><p>${METHOD.uv_time.replace("300 J/m² para el fototipo III", "200, 250, 300, 450, 600 y 1000 J/m² para los fototipos I a VI")}</p></details>`;
  }

  function panelComfort() {
    const D = M.mun, { tom, idx } = tomorrowIdx(D);
    const rows = D.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map((m) => {
      const hx = idx.map((i) => m.series.humidex[i]), th = idx.map((i) => m.series.thom[i]);
      const hmax = Math.max(...hx), tmax = Math.max(...th), h = parseT(D.times[idx[hx.indexOf(hmax)]]).h;
      return `<tr><th scope="row">${m.name}</th><td>${chip("humidex", hmax, 0)}</td><td>${catOf("humidex", shown(hmax, 0))[1]}</td><td>${chip("thom", tmax, 1)}</td><td>${catOf("thom", shown(tmax, 1))[1]}</td><td class="num">${hourTxt(h)}</td></tr>`;
    }).join("");
    return `<h3>Humidex y disconfort térmico de Thom · ${dayName(tom)}</h3>
      <p class="ai-inline"><span class="ai-note__tag">Explicación automática</span> Ambos índices combinan calor y humedad para estimar cuánto le cuesta al cuerpo refrescarse. Valores en naranja o rojo indican que la mayoría de las personas sentirá malestar en las horas centrales del día.</p>
      <div class="table-wrap"><table class="ixt"><thead><tr><th scope="col">Municipio</th><th scope="col">Humidex máx.</th><th scope="col">Nivel</th><th scope="col">Thom máx. (°C)</th><th scope="col">Nivel</th><th scope="col" class="num">Hora pico</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="cat-legends">${catLegend("humidex")}${catLegend("thom")}</div>
      <details class="howto"><summary>¿Cómo se calcula?</summary><p>${METHOD.humidex}</p><p>${METHOD.thom}</p></details>`;
  }

  function panelFWI() {
    const D = M.mun, today = M.nowKey.slice(0, 10);
    const allDays = [...new Set(D.municipios.flatMap((m) => Object.keys(m.fwi)))].sort();
    const days = (allDays.filter((d) => d >= today).length ? allDays.filter((d) => d >= today) : allDays).slice(0, 3);
    const rows = D.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map((m) =>
      `<tr><th scope="row">${m.name}</th>${days.map((d) => `<td>${m.fwi[d] ? chip("fwi", m.fwi[d].fwi, 1) : "--"}</td>`).join("")}<td class="num">${r1(m.fwi[days[0]]?.ffmc, 0)}</td><td class="num">${r1(m.fwi[days[0]]?.dmc, 0)}</td><td class="num">${r1(m.fwi[days[0]]?.dc, 0)}</td></tr>`).join("");
    return `<h3>Índice Meteorológico de Incendios (FWI)</h3>
      <p class="ai-inline"><span class="ai-note__tag">Explicación automática</span> ${M.summaries.fwi || ""}</p>
      <div class="table-wrap"><table class="ixt"><thead><tr><th scope="col">Municipio</th>${days.map((d) => `<th scope="col">${cap(relDay(d, today))}</th>`).join("")}<th scope="col" class="num">FFMC</th><th scope="col" class="num">DMC</th><th scope="col" class="num">DC</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${catLegend("fwi")}
      <details class="howto"><summary>¿Cómo se calcula?</summary><p>${METHOD.fwi}</p>
      <p>FFMC: humedad del combustible fino (hojarasca). DMC: humedad de la capa orgánica intermedia. DC: sequía profunda del suelo. Con ellos se calculan el ISI (propagación) y el BUI (combustible disponible), que se combinan en el FWI.</p></details>`;
  }

  function catLegend(key) {
    return `<ul class="mx-cats mx-cats--row">${CATS[key].map((c) => `<li><i style="background:${c[2]}"></i>${c[1]}</li>`).join("")}</ul>`;
  }

  const PANELS = { heat: panelHeat, uv: panelUV, comfort: panelComfort, fwi: panelFWI };
  function setupTabs() {
    const tabs = Array.from(document.querySelectorAll(".ix-tabs button"));
    const show = (k, focus) => {
      tabs.forEach((b) => { const on = b.dataset.tab === k; b.classList.toggle("is-active", on); b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
      $("#ixPanel").innerHTML = PANELS[k]();
    };
    tabs.forEach((b, i) => {
      b.addEventListener("click", () => show(b.dataset.tab));
      b.addEventListener("keydown", (e) => {
        const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (d) { e.preventDefault(); show(tabs[(i + d + tabs.length) % tabs.length].dataset.tab, true); }
      });
    });
    show("heat");
  }

  /* =========================================================
     CIENCIA Y ACADEMIA
     ========================================================= */
  async function renderAcademia() {
    const box = $("#academiaList");
    try {
      const A = await getJSON("data/academia.json");
      const f = A.destacado;
      const card = (a, big) => `<article class="paper${big ? " paper--featured" : ""}">
          <p class="paper__week">${big ? `Artículo de la semana · ${a.semana}` : a.semana}</p>
          <h3>${a.url ? `<a href="${a.url}" target="_blank" rel="noopener">${a.titulo}</a>` : a.titulo}</h3>
          <p class="paper__meta">${a.autores} · <em>${a.revista}</em>, ${a.anio}</p>
          ${a.resumen ? `<p class="paper__abs">${big ? `<span class="paper__abs-label">Resumen en español.</span> ` : ""}${a.resumen}</p>` : ""}
          ${a.temas ? `<ul class="paper__tags">${a.temas.map((t) => `<li>${t}</li>`).join("")}</ul>` : ""}
        </article>`;
      box.innerHTML = (f ? card(f, true) : "") +
        `<aside class="paper-side">
          <h3 class="h-label">Semanas anteriores</h3>
          ${(A.anteriores || []).map((a) => card(a, false)).join("") || `<p class="muted">Aquí aparecerán los artículos de las semanas anteriores.</p>`}
          ${A.proximos_temas?.length ? `<h3 class="h-label">Próximos temas</h3><ol class="next-topics">${A.proximos_temas.map((t) => `<li>${t}</li>`).join("")}</ol>` : ""}
        </aside>`;
    } catch (e) {
      box.innerHTML = `<p class="muted">No se pudieron cargar los artículos (${e.message}).</p>`;
    }
  }

  /* =========================================================
     INICIO
     ========================================================= */
  async function boot() {
    renderAcademia();
    try {
      const [meta, summaries, mun, alerts, elevImg] = await Promise.all([
        getJSON(BASE + "meta.json"), getJSON(BASE + "resumenes.json"),
        getJSON(BASE + "municipios.json"), getJSON(BASE + "alertas.json"), getPNG(BASE + "fields/elev.png"),
      ]);
      M.meta = meta; M.summaries = summaries; M.mun = mun; M.alerts = alerts.alertas;
      M.vars = Object.fromEntries(meta.variables.map((v) => [v.key, v]));
      const g = meta.grid;
      const cells = [];
      for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
        if (elevImg.px[((g.ny - 1 - j) * g.nx + i) * 4] !== 255) cells.push(j * g.nx + i);
      }
      M.cells = Uint32Array.from(cells);
      M.fields.set("elev", unstack(elevImg, 1));
      M.lookup = new Int32Array(g.nx * g.ny).fill(-1);
      M.cells.forEach((c, k) => (M.lookup[c] = k));

      // "Ahora" según el reloj de Colombia (no la hora de la corrida)
      M.nowKey = bogotaKey();
      M.nowIdx = indexFor(mun.times, M.nowKey, Math.max(mun.times.indexOf(mun.now), 0));
      const stale = M.nowKey > mun.times[mun.times.length - 1];

      const run = fmtRun();
      $("#runStamp").innerHTML = `<span class="dot${stale ? " dot--old" : ""}" aria-hidden="true"></span>Corrida del modelo: <b>${run}</b>${stale ? " · datos desactualizados" : ""}`;
      $("#runInfo").innerHTML = `Corrida del <b>${new Date(meta.generated).toLocaleString("es-CO", { dateStyle: "long", timeStyle: "short" })}</b> · ${meta.grid.cells.toLocaleString("es-CO")} celdas de 1 km · fuente: ${meta.model}`;

      await ensureField("temp");
      renderFront();
      initModelMap();
      setupMapControls();
      await selectVar(M.varKey);

      setupMunicipios();
      renderMunicipio();
      renderAlerts();
      setupTabs();
    } catch (e) {
      console.error(e);
      $("#runInfo").textContent = `No se encontraron los resultados del modelo (${e.message}). Ejecute pipeline/run.py para generarlos.`;
      $("#leadTitle").textContent = "El parte del tiempo no está disponible en este momento";
    }
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
