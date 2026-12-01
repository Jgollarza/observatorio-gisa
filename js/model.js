/* =========================================================
   Modelo GISA de alta resolución (1 km) — visualización
   Lee los productos que genera pipeline/run.py en data/model/latest/
   ========================================================= */
(function () {
  const BASE = "data/model/latest/";
  const M = { meta: null, cells: null, lookup: null, fields: new Map(), summaries: {}, mun: null, alerts: [], varKey: "temp", step: 0, timer: null };
  window.__gisaModel = M; // para depuración desde la consola

  /* ---------- Utilidades ---------- */
  const $ = (s) => document.querySelector(s);
  const cssv = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const DIRS = ["norte", "nor-noreste", "noreste", "este-noreste", "este", "este-sureste", "sureste", "sur-sureste", "sur", "sur-suroeste", "suroeste", "oeste-suroeste", "oeste", "oeste-noroeste", "noroeste", "nor-noroeste"];
  const dirLong = (d) => DIRS[Math.round(((d % 360) / 22.5)) % 16];
  const parseT = (s) => { const [d, h] = s.split("T"); const [y, m, dd] = d.split("-").map(Number); return { y, m, d: dd, h: Number(h.slice(0, 2)), date: d }; };
  const hourTxt = (h) => `${h % 12 || 12}:00 ${h < 12 ? "a. m." : "p. m."}`;
  const dayName = (date) => { const [y, m, d] = date.split("-").map(Number); const dt = new Date(y, m - 1, d, 12); return `${DIAS[dt.getDay()]} ${d} ${MESES[m - 1]}`; };
  const tLabel = (s) => { const p = parseT(s); return `${dayName(p.date)}, ${hourTxt(p.h)}`; };
  const relDay = (date, today) => {
    const a = new Date(date + "T12:00"), b = new Date(today + "T12:00");
    const n = Math.round((a - b) / 864e5);
    return n === 0 ? "hoy" : n === 1 ? "mañana" : n === 2 ? "pasado mañana" : dayName(date);
  };
  const r1 = (v, d = 1) => (v == null || Number.isNaN(v) ? "--" : Number(v).toFixed(d).replace(".", ","));

  async function getJSON(url) { const r = await fetch(url, { cache: "no-cache" }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }
  // Lee un PNG en escala de grises y devuelve sus píxeles (canal rojo = valor cuantizado)
  async function getPNG(url) {
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const blob = await r.blob();
    let bmp;
    try { bmp = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" }); }
    catch (e) { bmp = await createImageBitmap(blob); }
    const c = document.createElement("canvas");
    c.width = bmp.width; c.height = bmp.height;
    const cx = c.getContext("2d", { willReadFrequently: true });
    cx.drawImage(bmp, 0, 0);
    return { px: cx.getImageData(0, 0, bmp.width, bmp.height).data, w: bmp.width, h: bmp.height };
  }
  // Convierte la imagen apilada (pasos en vertical, norte arriba) en [paso][celda]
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

  /* ---------- Escalas de color ---------- */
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
    elev: [[0, "#2f7d4f"], [200, "#7fb35f"], [600, "#d9c77a"], [1500, "#b07a45"], [3000, "#8b5a3c"], [4500, "#e8e3dd"], [5500, "#ffffff"]],
  };
  // Categorías oficiales (para leyendas, tablas y fichas)
  const CATS = {
    heat_index: [[27, "Sin riesgo", "#d9f0d3"], [32, "Precaución", "#ffe08a"], [41, "Precaución extrema", "#ff9f43"], [54, "Peligro", "#e53935"], [Infinity, "Peligro extremo", "#7f0000"]],
    humidex: [[30, "Sin incomodidad", "#d9f0d3"], [40, "Algo de incomodidad", "#ffe08a"], [46, "Gran incomodidad", "#ff9f43"], [55, "Peligroso", "#e53935"], [Infinity, "Golpe de calor inminente", "#7f0000"]],
    thom: [[21, "Sin disconfort", "#d9f0d3"], [24, "Menos de la mitad siente disconfort", "#fff3b0"], [27, "Más de la mitad siente disconfort", "#ffd166"], [29, "La mayoría siente disconfort", "#ff9f43"], [32, "Estrés térmico severo", "#e53935"], [Infinity, "Emergencia médica", "#7f0000"]],
    uv: [[2.5, "Bajo", "#3eaf3e"], [5.5, "Moderado", "#f5d300"], [7.5, "Alto", "#f08a00"], [10.5, "Muy alto", "#d8241c"], [Infinity, "Extremo", "#7b3fa0"]],
    fwi: [[5, "Bajo", "#2e9e5b"], [10, "Moderado", "#9acd32"], [20, "Alto", "#ffd500"], [30, "Muy alto", "#ff8c00"], [Infinity, "Extremo", "#d7191c"]],
  };
  const catOf = (key, v) => (CATS[key] || []).find((c) => v < c[0]) || [0, "Sin dato", "#999"];
  const textOn = (hex) => { const n = parseInt(hex.slice(1, 7), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 150 ? "#10202b" : "#ffffff"; };
  // El color se decide con el valor redondeado que se muestra, para que no haya dos colores para el mismo número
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
    for (let q = 0; q < 255; q++) {
      const val = v.min + (q / 254) * (v.max - v.min);
      lut.set(colorAt(stops, val), q * 4);
    }
    lut.set([0, 0, 0, 0], 255 * 4);
    return lut;
  }

  /* ---------- Textos de método ("¿Cómo se calcula?") ---------- */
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
     1. MAPAS DE 1 KM
     ========================================================= */
  let mxMap, overlay, outline, arrows, canvas, ctx;

  function initModelMap() {
    const g = M.meta.grid;
    const south = g.lat0, west = g.lon0, north = g.lat0 + g.ny * g.res, east = g.lon0 + g.nx * g.res;
    mxMap = L.map("modelMap", { scrollWheelZoom: false, zoomControl: false, minZoom: 7, maxBounds: [[south - 1.5, west - 2], [north + 1.5, east + 2]] })
      .fitBounds([[south, west], [north, east]], { padding: [10, 10] });
    L.control.zoom({ position: "bottomright" }).addTo(mxMap);
    const ESRI = "https://services.arcgisonline.com/ArcGIS/rest/services/";
    mxMap.createPane("labels"); mxMap.getPane("labels").style.zIndex = 650; mxMap.getPane("labels").style.pointerEvents = "none";
    // Mapa base propio por si las teselas externas no cargan (en su propio panel, debajo del modelo)
    mxMap.createPane("base"); mxMap.getPane("base").style.zIndex = 150;
    fetch("assets/geo/region.geojson").then((r) => r.json()).then((geo) =>
      L.geoJSON(geo, { pane: "base", interactive: false, style: { color: "#5d7a8a", weight: 1, fillColor: "#1d2a31", fillOpacity: 1 } }).addTo(mxMap)).catch(() => {});
    L.tileLayer(`${ESRI}Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16, attribution: "Mapa base © Esri · Modelo: GISA-Uniguajira con datos ECMWF, DWD, Météo-France, ECCC y NOAA vía Open-Meteo" }).addTo(mxMap);
    L.tileLayer(`${ESRI}Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16, pane: "labels" }).addTo(mxMap);

    canvas = document.createElement("canvas");
    canvas.width = g.nx; canvas.height = g.ny;
    ctx = canvas.getContext("2d");
    overlay = L.imageOverlay(canvas.toDataURL(), [[south, west], [north, east]], { opacity: 0.86, className: "mx-overlay" }).addTo(mxMap);
    arrows = L.layerGroup().addTo(mxMap);

    fetch("assets/geo/guajira.geojson").then((r) => r.json()).then((geo) => {
      outline = L.geoJSON(geo, { interactive: false, style: { color: "#ffffff", weight: 1.6, fill: false, opacity: .85 } }).addTo(mxMap);
    }).catch(() => {});

    // Cabeceras municipales
    M.mun.municipios.forEach((m) => {
      L.circleMarker([m.lat, m.lon], { radius: 3, color: "#fff", weight: 1, fillColor: "#0a1c28", fillOpacity: 1, pane: "labels" })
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
  const valueOf = (v, q) => (q === 255 ? null : v.min + (q / 254) * (v.max - v.min));

  function onHover(e) {
    const k = cellAt(e.latlng.lat, e.latlng.lng);
    const box = $("#mxHover");
    if (k < 0) { box.hidden = true; return; }
    const v = currentVar(), data = M.fields.get(v.key);
    if (!data) return;
    const n = M.meta.grid.cells;
    const step = Math.min(M.step, v.steps - 1);
    const val = valueOf(v, data[step * n + k]);
    const ev = M.vars.elev, ed = M.fields.get("elev");
    const z = ed ? valueOf(ev, ed[k]) : null;
    let extra = "";
    if (v.key === "wind") { const wd = M.fields.get("wind_dir"); if (wd) extra = ` del ${dirLong(valueOf(M.vars.wind_dir, wd[step * n + k]))}`; }
    const cat = CATS[v.key] ? ` · ${catOf(v.key, val)[1]}` : "";
    box.innerHTML = `<b>${r1(val, v.decimals)} ${v.unit}</b>${extra}${cat}<small>${e.latlng.lat.toFixed(3)}°, ${e.latlng.lng.toFixed(3)}° · ${z != null ? Math.round(z) + " m" : ""}</small>`;
    const p = e.containerPoint;
    box.style.transform = `translate(${p.x + 14}px, ${p.y + 14}px)`;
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
    overlay.setUrl(canvas.toDataURL());
    drawArrows(step);
    updateTimeLabel();
  }

  // Flechas de viento cada ~0,15° (≈ 17 km)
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
        const d = valueOf(M.vars.wind_dir, wd[step * n + k]);
        const s = valueOf(M.vars.wind, ws[step * n + k]);
        const lat = g.lat0 + (j + 0.5) * g.res, lng = g.lon0 + (i + 0.5) * g.res;
        const size = 10 + Math.min(s, 12) * 1.4;
        L.marker([lat, lng], { interactive: false, icon: L.divIcon({ className: "", iconSize: [0, 0],
          html: `<i class="mx-arrow" style="--r:${(d + 180) % 360}deg;--s:${size}px"></i>` }) }).addTo(arrows);
      }
    }
  }

  function updateTimeLabel() {
    const v = currentVar();
    const out = $("#mxTimeLabel"), slider = $("#mxTime");
    if (v.kind === "static") { out.textContent = "Relieve (fijo)"; return; }
    if (v.kind === "daily") { out.textContent = `FWI del ${dayName(v.days[Math.min(M.step, v.steps - 1)])} (mediodía)`; return; }
    out.textContent = tLabel(M.meta.times[Math.min(M.step, v.steps - 1)]);
    slider.setAttribute("aria-valuetext", out.textContent);
  }

  function renderLegend() {
    const v = currentVar();
    const stops = SCALES[v.scale];
    const lo = v.min, hi = v.max;
    const n = 24, cols = [];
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
    $("#mxLegend").innerHTML = `<div class="mx-legend__title">${v.name}${v.unit ? ` <small>(${v.unit})</small>` : ""}</div>
      <div class="mx-legend__bar" style="background:linear-gradient(90deg,${cols.join(",")})"></div>
      <div class="mx-legend__ticks">${ticks}</div>${cats}`;
  }

  async function selectVar(key) {
    stopPlay();
    M.varKey = key;
    const v = currentVar();
    const slider = $("#mxTime");
    slider.max = Math.max(v.steps - 1, 0);
    slider.disabled = v.steps <= 1;
    $("#mxPlay").disabled = v.steps <= 1;
    M.step = Math.min(M.step, v.steps - 1);
    if (v.kind !== "hourly") M.step = 0;
    slider.value = M.step;
    renderLegend();
    $("#mxExplain p").textContent = M.summaries[key] || "";
    $("#mxHowBody").innerHTML = `<p>${METHOD[key] || ""}</p>`;
    await ensureField(key);
    if (key === "wind") await ensureField("wind_dir");
    draw();
  }

  function stopPlay() {
    clearInterval(M.timer); M.timer = null;
    $("#mxPlay").innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 5v14l12-7z" fill="currentColor"/></svg>`;
    $("#mxPlay").setAttribute("aria-label", "Reproducir");
  }
  function togglePlay() {
    if (M.timer) { stopPlay(); return; }
    $("#mxPlay").innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>`;
    $("#mxPlay").setAttribute("aria-label", "Pausar");
    M.timer = setInterval(() => {
      const v = currentVar();
      M.step = (M.step + 1) % v.steps;
      $("#mxTime").value = M.step;
      draw();
    }, 650);
  }

  function setupMapControls() {
    const groups = [
      ["Variables", ["temp", "rh", "wind", "precip", "precip_acc", "pressure", "radiation"]],
      ["Índices", ["heat_index", "uv", "uv_time", "humidex", "thom", "fwi"]],
      ["Territorio", ["elev"]],
    ];
    $("#mxVar").innerHTML = groups.map(([g, keys]) =>
      `<optgroup label="${g}">${keys.filter((k) => M.vars[k]).map((k) => `<option value="${k}">${M.vars[k].name}</option>`).join("")}</optgroup>`).join("");
    $("#mxVar").value = M.varKey;
    $("#mxVar").addEventListener("change", (e) => selectVar(e.target.value));
    $("#mxTime").addEventListener("input", (e) => { stopPlay(); M.step = +e.target.value; draw(); });
    $("#mxPlay").addEventListener("click", togglePlay);
  }

  /* =========================================================
     2. PRONÓSTICO POR MUNICIPIO
     ========================================================= */
  const charts = {};
  let munSel = "riohacha";

  function munView() {
    const D = M.mun, m = D.municipios.find((x) => x.id === munSel) || D.municipios[0];
    const nowIdx = Math.max(D.times.indexOf(D.now), 0);
    const from = Math.max(nowIdx - 12, 0);
    const T = D.times.slice(from);
    const S = {};
    Object.keys(m.series).forEach((k) => (S[k] = m.series[k].slice(from)));
    return { D, m, T, S, nowRel: nowIdx - from, today: D.now.slice(0, 10) };
  }

  function baseOpts(nowRel, yTitle, extra = {}) {
    const grid = cssv("--line");
    return {
      responsive: true, maintainAspectRatio: false, animation: { duration: 500 },
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "bottom", labels: { boxWidth: 12, usePointStyle: true } }, nowLine: { idx: nowRel }, ...extra.plugins },
      scales: {
        x: { ticks: { maxTicksLimit: 9, maxRotation: 0, autoSkip: true }, grid: { display: false } },
        y: { title: { display: true, text: yTitle }, grid: { color: grid }, ...(extra.y || {}) },
        ...(extra.scales || {}),
      },
    };
  }
  const nowLine = {
    id: "nowLine",
    afterDraw(chart, _a, o) {
      if (o.idx == null || o.idx < 0) return;
      const x = chart.scales.x.getPixelForValue(o.idx), { top, bottom } = chart.chartArea, c = chart.ctx;
      c.save(); c.strokeStyle = cssv("--muted"); c.setLineDash([4, 4]); c.beginPath(); c.moveTo(x, top); c.lineTo(x, bottom); c.stroke();
      c.fillStyle = cssv("--muted"); c.font = "11px Inter, sans-serif"; c.fillText("Ahora", x + 4, top + 12); c.restore();
    },
  };
  function mkChart(id, cfg) {
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(document.getElementById(id), { ...cfg, plugins: [nowLine] });
  }
  const shortLabel = (s) => { const p = parseT(s); return p.h === 0 ? dayName(p.date) : hourTxt(p.h).replace(":00", ""); };

  function renderMunicipio() {
    const { m, T, S, nowRel, today } = munView();
    const labels = T.map(shortLabel);
    const tipTitle = { callbacks: { title: (it) => tLabel(T[it[0].dataIndex]) } };
    const fut = (arr) => arr.slice(nowRel);
    const futT = T.slice(nowRel);

    // Temperatura + índice de calor
    mkChart("munTemp", { type: "line", data: { labels, datasets: [
      { label: "Temperatura", data: S.temp, borderColor: cssv("--coral"), backgroundColor: "rgba(255,122,89,.12)", fill: true, tension: .35, pointRadius: 0, borderWidth: 2 },
      { label: "Índice de calor", data: S.heat_index, borderColor: "#e53935", borderDash: [5, 4], tension: .35, pointRadius: 0, borderWidth: 1.6 },
    ] }, options: { ...baseOpts(nowRel, "°C", { plugins: { tooltip: tipTitle } }) } });

    mkChart("munRh", { type: "line", data: { labels, datasets: [
      { label: "Humedad relativa", data: S.rh, borderColor: cssv("--accent"), backgroundColor: "rgba(10,138,160,.14)", fill: true, tension: .35, pointRadius: 0, borderWidth: 2 },
    ] }, options: baseOpts(nowRel, "%", { y: { min: 0, max: 100 }, plugins: { tooltip: tipTitle } }) });

    let acc = 0; const accum = S.precip.map((p, i) => (i < nowRel ? null : (acc += p)));
    mkChart("munRain", { data: { labels, datasets: [
      { type: "bar", label: "Lluvia por hora", data: S.precip, backgroundColor: "rgba(74,163,223,.75)", borderRadius: 3, yAxisID: "y" },
      { type: "line", label: "Acumulado desde ahora", data: accum, borderColor: "#6b46c1", pointRadius: 0, borderWidth: 1.6, tension: .2, yAxisID: "y1" },
    ] }, options: baseOpts(nowRel, "mm/h", { y: { beginAtZero: true, suggestedMax: 2 }, plugins: { tooltip: tipTitle },
      scales: { y1: { position: "right", beginAtZero: true, suggestedMax: 5, title: { display: true, text: "mm" }, grid: { display: false } } } }) });

    mkChart("munWind", { type: "line", data: { labels, datasets: [
      { label: "Velocidad", data: S.wind, borderColor: "#3e8fc4", backgroundColor: "#3e8fc4", tension: .3, borderWidth: 2,
        pointStyle: "triangle", pointRotation: (c) => ((S.wind_dir[c.dataIndex] ?? 0) + 180) % 360,
        pointRadius: (c) => (c.dataIndex % 3 === 0 ? 5 : 0) },
      { label: "Ráfagas", data: S.gusts, borderColor: "#e8822f", borderDash: [5, 4], pointRadius: 0, borderWidth: 1.4, tension: .3 },
    ] }, options: baseOpts(nowRel, "m/s", { y: { beginAtZero: true }, plugins: { tooltip: { callbacks: { ...tipTitle.callbacks,
      afterBody: (it) => `Dirección: del ${dirLong(S.wind_dir[it[0].dataIndex])}` } } } }) });

    // Notas automáticas por gráfica
    const fT = fut(S.temp), fH = fut(S.heat_index), fR = fut(S.rh), fP = fut(S.precip), fW = fut(S.wind), fG = fut(S.gusts), fD = fut(S.wind_dir);
    const iMax = fT.indexOf(Math.max(...fT)), iMin = fT.indexOf(Math.min(...fT)), iH = fH.indexOf(Math.max(...fH));
    const when = (i) => { const p = parseT(futT[i]); return `${relDay(p.date, today)} a las ${hourTxt(p.h)}`; };
    $("#noteTemp").textContent = `Máxima de ${r1(fT[iMax], 0)} °C ${when(iMax)} y mínima de ${r1(fT[iMin], 0)} °C ${when(iMin)}. La sensación térmica llegará a ${r1(fH[iH], 0)} °C (${catOf("heat_index", fH[iH])[1].toLowerCase()}).`;
    const iRl = fR.indexOf(Math.min(...fR)), iRh = fR.indexOf(Math.max(...fR));
    $("#noteRh").textContent = `La humedad bajará hasta ${r1(fR[iRl], 0)} % ${when(iRl)} y subirá a ${r1(fR[iRh], 0)} % ${when(iRh)}. Humedad alta con calor aumenta la sensación de bochorno.`;
    const tot = fP.reduce((a, b) => a + b, 0), iP = fP.indexOf(Math.max(...fP));
    $("#noteRain").textContent = tot < 0.5 ? "No se espera lluvia significativa en los próximos días (menos de 0,5 mm en total)."
      : `Se esperan ${r1(tot, 1)} mm en total. La hora más lluviosa será ${when(iP)}, con ${r1(fP[iP], 1)} mm.`;
    const iW = fW.indexOf(Math.max(...fW));
    const md = Math.atan2(fD.reduce((a, d) => a + Math.sin(d * Math.PI / 180), 0), fD.reduce((a, d) => a + Math.cos(d * Math.PI / 180), 0)) * 180 / Math.PI;
    $("#noteWind").textContent = `Viento predominante del ${dirLong((md + 360) % 360)}. Máximo de ${r1(fW[iW], 1)} m/s (${r1(fW[iW] * 3.6, 0)} km/h) ${when(iW)}, con ráfagas de hasta ${r1(Math.max(...fG), 1)} m/s.`;

    document.querySelectorAll(".chart-note").forEach((el) => (el.textContent = el.textContent.replace(/m\.\./g, "m.")));
    $("#munSummary p").textContent = (m.summary || "").replace(/(\d)\.(\d)/g, "$1,$2");
    $("#munSource").textContent = `Punto de pronóstico: cabecera de ${m.name} (${m.lat.toFixed(3)}°, ${m.lon.toFixed(3)}°, ${m.elevation} m). Modelo GISA a 1 km (${M.meta.model || "media multimodelo"}), corrida del ${M.mun.generated.replace("T", " a las ").slice(0, 22)}.`;

    // Tarjetas de 3 días
    const days = [...new Set(futT.map((t) => t.slice(0, 10)))].slice(0, 3);
    $("#munDays").innerHTML = days.map((d) => {
      const ix = futT.map((t, i) => (t.startsWith(d) ? i : -1)).filter((i) => i >= 0);
      const pick = (a) => ix.map((i) => a[i]);
      const tmax = Math.max(...pick(fT)), tmin = Math.min(...pick(fT)), rain = pick(fP).reduce((a, b) => a + b, 0);
      const hi = Math.max(...pick(fH)), uv = Math.max(...pick(fut(S.uv)));
      const fwi = m.fwi[d]?.fwi;
      return `<article class="mday">
        <h4>${relDay(d, today).replace(/^\w/, (c) => c.toUpperCase())}<small>${dayName(d)}</small></h4>
        <div class="mday__t"><b>${r1(tmax, 0)}°</b><span>${r1(tmin, 0)}°</span></div>
        <dl>
          <div><dt>Lluvia</dt><dd>${r1(rain, 1)} mm</dd></div>
          <div><dt>Sensación</dt><dd>${chip("heat_index", hi, 0, "°")}</dd></div>
          <div><dt>UV máx.</dt><dd>${chip("uv", uv, 0)}</dd></div>
          <div><dt>FWI</dt><dd>${fwi != null ? chip("fwi", fwi, 0) : "--"}</dd></div>
        </dl></article>`;
    }).join("");
  }

  function setupMunicipios() {
    const sel = $("#munSelect");
    sel.innerHTML = M.mun.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es"))
      .map((m) => `<option value="${m.id}">${m.name}</option>`).join("");
    sel.value = munSel;
    sel.addEventListener("change", (e) => { munSel = e.target.value; renderMunicipio(); });
  }
  // Permite que otras partes de la página (mapa de estaciones) abran un municipio
  window.selectMunicipio = (id, scroll) => {
    const map = { nazareth: "uribia" };
    const mid = map[id] || id;
    if (!M.mun || !M.mun.municipios.some((m) => m.id === mid)) return false;
    munSel = mid; $("#munSelect").value = mid; renderMunicipio();
    if (scroll) document.getElementById("municipios").scrollIntoView({ behavior: "smooth" });
    return true;
  };

  /* =========================================================
     3. ALERTAS E ÍNDICES
     ========================================================= */
  const LEVEL = { 1: ["Aviso", "lvl-1"], 2: ["Alerta", "lvl-2"], 3: ["Peligro", "lvl-3"] };

  function renderAlerts() {
    const box = $("#alertList");
    if (!M.alerts.length) { box.innerHTML = `<div class="alert alert--none"><b>Sin alertas</b><p>No se esperan condiciones peligrosas hoy ni en los próximos dos días.</p></div>`; return; }
    box.innerHTML = M.alerts.map((a) => {
      const [lvl, cls] = LEVEL[a.level];
      const muni = a.municipios.slice(0, 8).map((h) => `<li><b>${h.name}</b> ${r1(h.value, a.unit === "mm" || a.unit === "km/h" ? 0 : 1)} ${a.unit}${h.hours ? ` <small>${h.hours}</small>` : ""}</li>`).join("");
      const more = a.municipios.length > 8 ? `<li class="muted">y ${a.municipios.length - 8} más</li>` : "";
      return `<article class="alert ${cls}">
        <header><span class="alert__lvl">${lvl}</span><span class="alert__day">${a.day_label} · ${dayName(a.day)}</span></header>
        <h3>${a.title}</h3>
        <ul class="alert__mun">${muni}${more}</ul>
        <p class="alert__advice">${a.advice}</p></article>`;
    }).join("");
  }

  function tomorrowIdx(D) {
    const nowDate = D.now.slice(0, 10);
    const t = new Date(nowDate + "T12:00"); t.setDate(t.getDate() + 1);
    const tom = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
    return { tom, idx: D.times.map((s, i) => (s.startsWith(tom) ? i : -1)).filter((i) => i >= 0) };
  }

  function panelHeat() {
    const D = M.mun, { tom, idx } = tomorrowIdx(D);
    const hrs = idx.filter((i) => { const h = parseT(D.times[i]).h; return h >= 6 && h <= 20; });
    const rows = D.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map((m) =>
      `<tr><th>${m.name}</th>${hrs.map((i) => { const v = m.series.heat_index[i]; const c = catOf("heat_index", Math.round(v)); return `<td style="background:${c[2]};color:${textOn(c[2])}" title="${m.name}, ${hourTxt(parseT(D.times[i]).h)}: ${r1(v, 1)} °C (${c[1]})">${Math.round(v)}</td>`; }).join("")}</tr>`).join("");
    const all = D.municipios.flatMap((m) => hrs.map((i) => [m.series.heat_index[i], m.name, parseT(D.times[i]).h]));
    const top = all.sort((a, b) => b[0] - a[0])[0];
    return `<h3>Índice de calor hora por hora · ${dayName(tom)}</h3>
      <p class="ai-inline"><span class="ai-note__tag">Explicación automática</span> Mañana la sensación térmica más alta será de ${r1(top[0], 0)} °C en ${top[1]} hacia las ${hourTxt(top[2])} (${catOf("heat_index", top[0])[1].toLowerCase()}). Las horas de más riesgo van de las 10 de la mañana a las 4 de la tarde.</p>
      <div class="table-wrap"><table class="heat"><thead><tr><th>Municipio</th>${hrs.map((i) => `<th>${hourTxt(parseT(D.times[i]).h).replace(":00", "")}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>
      ${catLegend("heat_index")}
      <details class="howto"><summary>¿Cómo se calcula?</summary><p>${METHOD.heat_index}</p></details>`;
  }

  // Recomendaciones de la OMS (Global Solar UV Index, 2002) según el índice UV redondeado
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
      return `<tr><th>${m.name}</th><td>${chip("uv", uv, 0)}</td><td>${hourTxt(h)}</td>${mins.map((t) => `<td class="num">${t >= 240 ? "+240" : t} min</td>`).join("")}</tr>`;
    }).join("");
    const maxUV = Math.max(...D.municipios.flatMap((m) => idx.map((i) => m.series.uv[i])));
    return `<h3>Índice UV y tiempo máximo de exposición al sol · ${dayName(tom)}</h3>
      <p class="ai-inline"><span class="ai-note__tag">Explicación automática</span> Mañana el índice UV llegará a ${r1(maxUV, 0)} (${catOf("uv", maxUV)[1].toLowerCase()}). La tabla muestra cuántos minutos puede estar al sol, sin protección, cada tipo de piel antes de quemarse, a la hora de mayor radiación.</p>
      <p class="ai-inline"><span class="ai-note__tag">Recomendación OMS</span> ${uvAdvice(maxUV)}</p>
      <div class="table-wrap"><table class="ixt"><thead><tr><th>Municipio</th><th>UV máx.</th><th>Hora</th><th>Piel I<br><small>muy clara</small></th><th>II<br><small>clara</small></th><th>III<br><small>morena clara</small></th><th>IV<br><small>morena</small></th><th>V<br><small>oscura</small></th><th>VI<br><small>muy oscura</small></th></tr></thead><tbody>${rows}</tbody></table></div>
      ${catLegend("uv")}
      <details class="howto"><summary>¿Cómo se calcula?</summary><p>${METHOD.uv}</p><p>${METHOD.uv_time.replace("300 J/m² para el fototipo III", "200, 250, 300, 450, 600 y 1000 J/m² para los fototipos I a VI")}</p></details>`;
  }

  function panelComfort() {
    const D = M.mun, { tom, idx } = tomorrowIdx(D);
    const rows = D.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map((m) => {
      const hx = idx.map((i) => m.series.humidex[i]), th = idx.map((i) => m.series.thom[i]);
      const hmax = Math.max(...hx), tmax = Math.max(...th), h = parseT(D.times[idx[hx.indexOf(hmax)]]).h;
      return `<tr><th>${m.name}</th><td>${chip("humidex", hmax, 0)}</td><td>${catOf("humidex", shown(hmax, 0))[1]}</td><td>${chip("thom", tmax, 1)}</td><td>${catOf("thom", shown(tmax, 1))[1]}</td><td>${hourTxt(h)}</td></tr>`;
    }).join("");
    return `<h3>Humidex y disconfort térmico de Thom · ${dayName(tom)}</h3>
      <p class="ai-inline"><span class="ai-note__tag">Explicación automática</span> Ambos índices combinan calor y humedad para estimar cuánto le cuesta al cuerpo refrescarse. Valores en naranja o rojo indican que la mayoría de las personas sentirá malestar en las horas centrales del día.</p>
      <div class="table-wrap"><table class="ixt"><thead><tr><th>Municipio</th><th>Humidex máx.</th><th>Nivel</th><th>Thom máx. (°C)</th><th>Nivel</th><th>Hora pico</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="cat-legends">${catLegend("humidex")}${catLegend("thom")}</div>
      <details class="howto"><summary>¿Cómo se calcula?</summary><p>${METHOD.humidex}</p><p>${METHOD.thom}</p></details>`;
  }

  function panelFWI() {
    const D = M.mun;
    const days = [...new Set(D.municipios.flatMap((m) => Object.keys(m.fwi)))].sort().slice(0, 3);
    const today = D.now.slice(0, 10);
    const rows = D.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map((m) =>
      `<tr><th>${m.name}</th>${days.map((d) => `<td>${m.fwi[d] ? chip("fwi", m.fwi[d].fwi, 1) : "--"}</td>`).join("")}<td class="num">${r1(m.fwi[days[0]]?.ffmc, 0)}</td><td class="num">${r1(m.fwi[days[0]]?.dmc, 0)}</td><td class="num">${r1(m.fwi[days[0]]?.dc, 0)}</td></tr>`).join("");
    return `<h3>Índice Meteorológico de Incendios (FWI)</h3>
      <p class="ai-inline"><span class="ai-note__tag">Explicación automática</span> ${M.summaries.fwi || ""}</p>
      <div class="table-wrap"><table class="ixt"><thead><tr><th>Municipio</th>${days.map((d) => `<th>${relDay(d, today).replace(/^\w/, (c) => c.toUpperCase())}</th>`).join("")}<th>FFMC</th><th>DMC</th><th>DC</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${catLegend("fwi")}
      <details class="howto"><summary>¿Cómo se calcula?</summary><p>${METHOD.fwi}</p>
      <p>FFMC: humedad del combustible fino (hojarasca). DMC: humedad de la capa orgánica intermedia. DC: sequía profunda del suelo. Con ellos se calculan el ISI (propagación) y el BUI (combustible disponible), que se combinan en el FWI.</p></details>`;
  }

  function catLegend(key) {
    return `<ul class="mx-cats mx-cats--row">${CATS[key].map((c) => `<li><i style="background:${c[2]}"></i>${c[1]}</li>`).join("")}</ul>`;
  }

  const PANELS = { heat: panelHeat, uv: panelUV, comfort: panelComfort, fwi: panelFWI };
  function setupTabs() {
    const tabs = document.querySelectorAll(".ix-tabs button");
    const show = (k) => {
      tabs.forEach((b) => { const on = b.dataset.tab === k; b.classList.toggle("is-active", on); b.setAttribute("aria-selected", on); });
      $("#ixPanel").innerHTML = PANELS[k]();
    };
    tabs.forEach((b) => b.addEventListener("click", () => show(b.dataset.tab)));
    show("heat");
  }

  /* =========================================================
     4. CIENCIA Y ACADEMIA
     ========================================================= */
  async function renderAcademia() {
    const box = $("#academiaList");
    try {
      const A = await getJSON("data/academia.json");
      const f = A.destacado;
      const card = (a, big) => `<article class="paper${big ? " paper--featured" : ""}">
          ${big ? `<span class="paper__week">Artículo de la semana · ${a.semana}</span>` : `<span class="paper__week">${a.semana}</span>`}
          <h3>${a.url ? `<a href="${a.url}" target="_blank" rel="noopener">${a.titulo}</a>` : a.titulo}</h3>
          <p class="paper__meta">${a.autores} · <em>${a.revista}</em>, ${a.anio}</p>
          ${a.resumen ? `<p>${a.resumen}</p>` : ""}
          ${a.temas ? `<ul class="paper__tags">${a.temas.map((t) => `<li>${t}</li>`).join("")}</ul>` : ""}
        </article>`;
      box.innerHTML = (f ? card(f, true) : "") +
        `<div class="paper-side">
          ${(A.anteriores || []).map((a) => card(a, false)).join("") || `<p class="muted">Aquí aparecerán los artículos de las semanas anteriores.</p>`}
          ${A.proximos_temas?.length ? `<div class="paper paper--next"><h4>Próximos temas</h4><ul>${A.proximos_temas.map((t) => `<li>${t}</li>`).join("")}</ul></div>` : ""}
        </div>`;
    } catch (e) {
      box.innerHTML = `<p class="muted">No se pudieron cargar los artículos (${e.message}).</p>`;
    }
  }

  /* =========================================================
     Inicio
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
      // Celdas dentro de La Guajira = píxeles del relieve distintos de 255 (mismo orden que en Python)
      const cells = [];
      for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
        if (elevImg.px[((g.ny - 1 - j) * g.nx + i) * 4] !== 255) cells.push(j * g.nx + i);
      }
      M.cells = Uint32Array.from(cells);
      M.fields.set("elev", unstack(elevImg, 1));
      M.lookup = new Int32Array(g.nx * g.ny).fill(-1);
      M.cells.forEach((c, k) => (M.lookup[c] = k));

      const gen = new Date(meta.generated);
      $("#runInfo").innerHTML = `Corrida del <b>${gen.toLocaleString("es-CO", { dateStyle: "long", timeStyle: "short" })}</b> · ${meta.grid.cells.toLocaleString("es-CO")} celdas de 1 km · fuente: ${meta.model}`;

      await ensureField("elev");
      initModelMap();
      setupMapControls();
      await selectVar(M.varKey);

      setupMunicipios();
      renderMunicipio();
      renderAlerts();
      setupTabs();
      window.fx?.stagger?.("#alertList .alert");
    } catch (e) {
      console.error(e);
      $("#runInfo").textContent = `No se encontraron los resultados del modelo (${e.message}). Ejecute pipeline/run.py para generarlos.`;
    }
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
