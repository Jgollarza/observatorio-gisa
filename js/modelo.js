/* =========================================================
   Opción C · "Territorio" — mapa a pantalla completa del modelo GISA (1 km)
   Lee los mismos productos de pipeline/run.py (data/model/latest/) que la
   versión actual. El mapa usa MapLibre GL (relieve 3D) y, si el navegador
   o la red no lo permiten, Leaflet con un sombreado de relieve local.
   ========================================================= */
(function () {
  const BASE = "data/model/latest/";
  const ASSET = "img/";
  const M = { meta: null, cells: null, lookup: null, fields: new Map(), summaries: {}, mun: null, alerts: [],
    varKey: "temp", step: 0, nowStep: 0, timer: null, panelMun: "riohacha", map: null };
  window.__gisaModel = M; // para depuración desde la consola

  /* ---------- Utilidades ---------- */
  const $ = (s) => document.querySelector(s);
  const cssv = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  // Idioma (ver js/idioma.js). Si GI no existe, todo queda en español.
  const GI = window.GI || { ui: "es", loc: "es-CO", T: (x) => x, L: (a) => a, num: (v, d = 1) => (v == null ? "--" : Number(v).toFixed(d).replace(".", ",")), on() {}, onTheme() {}, theme: "dark", ready: Promise.resolve() };
  const EN = () => GI.ui === "en";
  const T = (x) => GI.T(x), L = (a, b) => GI.L(a, b);
  const DIAS = { es: ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };
  const MESES = { es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"], en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] };
  const DIRS = { es: ["norte", "nor-noreste", "noreste", "este-noreste", "este", "este-sureste", "sureste", "sur-sureste", "sur", "sur-suroeste", "suroeste", "oeste-suroeste", "oeste", "oeste-noroeste", "noroeste", "nor-noroeste"],
    en: ["north", "north-northeast", "northeast", "east-northeast", "east", "east-southeast", "southeast", "south-southeast", "south", "south-southwest", "southwest", "west-southwest", "west", "west-northwest", "northwest", "north-northwest"] };
  const DIRS16 = { es: ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"], en: ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"] };
  const dirLong = (d) => DIRS[GI.ui][Math.round(((d % 360) / 22.5)) % 16];
  const dirShort = (d) => DIRS16[GI.ui][Math.round(((d % 360) / 22.5)) % 16];
  const fromDir = (d) => L(`del ${dirLong(d)}`, `from the ${dirLong(d)}`);
  const NS = (lat, lon) => L(`${lat.toFixed(3).replace(".", ",")}° N · ${Math.abs(lon).toFixed(3).replace(".", ",")}° O`, `${lat.toFixed(3)}° N · ${Math.abs(lon).toFixed(3)}° W`);
  const parseT = (s) => { const [d, h] = s.split("T"); const [y, m, dd] = d.split("-").map(Number); return { y, m, d: dd, h: Number(h.slice(0, 2)), date: d }; };
  const hourTxt = (h) => (EN() ? `${h % 12 || 12}:00 ${h < 12 ? "AM" : "PM"}` : `${h % 12 || 12}:00 ${h < 12 ? "a. m." : "p. m."}`);
  const dayName = (date) => { const [y, m, d] = date.split("-").map(Number); const dt = new Date(y, m - 1, d, 12);
    return EN() ? `${DIAS.en[dt.getDay()]} ${MESES.en[m - 1]} ${d}` : `${DIAS.es[dt.getDay()]} ${d} ${MESES.es[m - 1]}`; };
  const tLabel = (s) => { const p = parseT(s); return `${dayName(p.date)}, ${hourTxt(p.h)}`; };
  const relDay = (date, today) => {
    const a = new Date(date + "T12:00"), b = new Date(today + "T12:00");
    const n = Math.round((a - b) / 864e5);
    if (EN()) return n === 0 ? "today" : n === 1 ? "tomorrow" : n === 2 ? "the day after tomorrow" : n === -1 ? "yesterday" : dayName(date);
    return n === 0 ? "hoy" : n === 1 ? "mañana" : n === 2 ? "pasado mañana" : n === -1 ? "ayer" : dayName(date);
  };
  const cap = (x) => x.replace(/^\w/, (c) => c.toUpperCase());
  const r1 = (v, d = 1) => GI.num(v, d);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const absURL = (p) => new URL(p, document.baseURI).href;
  const todayReal = () => bogotaNowIso().slice(0, 10);

  function bogotaNowIso() {
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    const g = (t) => p.find((x) => x.type === t).value;
    return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:00`;
  }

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

  /* ---------- Escalas de color (las mismas de la versión actual) ---------- */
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
  const CATS = {
    heat_index: [[27, "Sin riesgo", "#d9f0d3"], [32, "Precaución", "#ffe08a"], [41, "Precaución extrema", "#ff9f43"], [54, "Peligro", "#e53935"], [Infinity, "Peligro extremo", "#7f0000"]],
    humidex: [[30, "Sin incomodidad", "#d9f0d3"], [40, "Algo de incomodidad", "#ffe08a"], [46, "Gran incomodidad", "#ff9f43"], [55, "Peligroso", "#e53935"], [Infinity, "Golpe de calor inminente", "#7f0000"]],
    thom: [[21, "Sin disconfort", "#d9f0d3"], [24, "Menos de la mitad siente disconfort", "#fff3b0"], [27, "Más de la mitad siente disconfort", "#ffd166"], [29, "La mayoría siente disconfort", "#ff9f43"], [32, "Estrés térmico severo", "#e53935"], [Infinity, "Emergencia médica", "#7f0000"]],
    uv: [[2.5, "Bajo", "#3eaf3e"], [5.5, "Moderado", "#f5d300"], [7.5, "Alto", "#f08a00"], [10.5, "Muy alto", "#d8241c"], [Infinity, "Extremo", "#7b3fa0"]],
    fwi: [[5, "Bajo", "#2e9e5b"], [10, "Moderado", "#9acd32"], [20, "Alto", "#ffd500"], [30, "Muy alto", "#ff8c00"], [Infinity, "Extremo", "#d7191c"]],
  };
  const catOf = (key, v) => { const c = (CATS[key] || []).find((x) => v < x[0]) || [0, "Sin dato", "#999"]; return [c[0], T(c[1]), c[2]]; };
  const textOn = (hex) => { const n = parseInt(hex.slice(1, 7), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 150 ? "#10202b" : "#ffffff"; };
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

  /* ---------- Textos de método ("¿Cómo se calcula?") ---------- */
  const DOWNSCALE = "Media de cuatro modelos globales (ECMWF IFS 9 km, DWD ICON, Météo-France ARPEGE y GEM de Canadá), elegidos porque fueron los que menos se equivocaron frente a 12 estaciones del IDEAM en La Guajira, interpolada de forma bilineal a celdas de 1 km";
  const METHOD = {
    temp: `${DOWNSCALE} y corregido por la altura real de cada celda con el gradiente térmico vertical: <code>T = T<sub>modelo</sub> − 6,5 °C/km × Δz</code>.`,
    rh: `${DOWNSCALE}. Se corrige el punto de rocío por altura (−1,8 °C/km) y la humedad se recalcula con la fórmula de Magnus: <code>HR = 100 · e<sub>s</sub>(T<sub>d</sub>) / e<sub>s</sub>(T)</code>.`,
    wind: `${DOWNSCALE}. La dirección se interpola por componentes (u, v) para no promediar ángulos. Las partículas animadas siguen el viento de la hora elegida.`,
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
    elev: `Elevación media de cada celda de 1 km a partir de las teselas públicas de terreno de AWS (SRTM, ~150 m). El sombreado del mapa usa las mismas teselas a mayor detalle.`,
  };

  const DOWNSCALE_EN = "Mean of four global models (ECMWF IFS 9 km, DWD ICON, Météo-France ARPEGE and Canada's GEM), chosen because they had the smallest errors against 12 IDEAM stations in La Guajira, bilinearly interpolated to 1 km cells";
  const METHOD_EN = {
    temp: `${DOWNSCALE_EN} and corrected for the real elevation of each cell with the vertical temperature gradient: <code>T = T<sub>model</sub> − 6.5 °C/km × Δz</code>.`,
    rh: `${DOWNSCALE_EN}. The dew point is corrected for elevation (−1.8 °C/km) and humidity is recomputed with the Magnus formula: <code>RH = 100 · e<sub>s</sub>(T<sub>d</sub>) / e<sub>s</sub>(T)</code>.`,
    wind: `${DOWNSCALE_EN}. Direction is interpolated by components (u, v) so that angles are not averaged. The animated particles follow the wind of the selected hour.`,
    precip: `${DOWNSCALE_EN}. Rain in each hour, in millimetres.`,
    precip_acc: `Sum of hourly rain from the current hour to the selected hour.`,
    pressure: `${DOWNSCALE_EN}. Pressure reduced to sea level (hPa).`,
    radiation: `${DOWNSCALE_EN}. Shortwave radiation reaching the surface (W/m²).`,
    uv: `UV index from NOAA's GFS model (the other four models do not publish it), bilinearly interpolated to 1 km cells, increased by 7 % per 1000 m of elevation (WHO). WHO scale: low (0–2), moderate (3–5), high (6–7), very high (8–10), extreme (11+).`,
    uv_time: `Minutes to sunburn on unprotected skin: <code>t = MED / (UVI × 0.025 W/m² × 60)</code>, with a minimal erythemal dose (MED) of 300 J/m² for skin type III. One UV index unit equals 0.025 W/m² of erythemal irradiance (WHO, 2002). WHO gives an MED range of 150 to 2000 J/m² depending on skin type and uses 200 J/m² for the most sensitive skin (WHO, EHC 160); the other skin types use the lower limit of their range (Fitzpatrick, 1988), the most protective criterion. Capped at 240 min.`,
    heat_index: `Heat index of the US National Weather Service (Rothfusz equation with NWS adjustments), from temperature and relative humidity. Categories: caution (27–32 °C), extreme caution (32–41), danger (41–54), extreme danger (54+).`,
    humidex: `Environment Canada index: <code>H = T + 0.5555 × (6.11 · e<sup>5417.753 (1/273.16 − 1/T<sub>d</sub>)</sup> − 10)</code>, with T<sub>d</sub> in kelvin.`,
    thom: `Thom discomfort index (1959): <code>DI = T − 0.55 × (1 − 0.01 RH) × (T − 14.5)</code>. Categories from Giles et al. (1990).`,
    fwi: `Canadian Fire Weather Index system (Van Wagner, 1987), computed at noon with temperature, humidity, wind and 24 h rain. It uses day-length factors for the tropics (Lawson and Armitage, 2008). Fuel moisture codes carry over from one day to the next.`,
    elev: `Mean elevation of each 1 km cell from AWS public terrain tiles (SRTM, ~150 m). The map shading uses the same tiles at higher detail.`,
  };
  const method = (k) => (EN() ? METHOD_EN[k] : METHOD[k]) || "";

  /* ---------- Variables en el riel lateral ---------- */
  const ICON = {
    temp: '<path d="M10 4.5a2 2 0 0 1 4 0V14a4 4 0 1 1-4 0z"/><path d="M12 10v6"/>',
    rh: '<path d="M12 3.5S6.5 9.6 6.5 13.6a5.5 5.5 0 0 0 11 0C17.5 9.6 12 3.5 12 3.5z"/>',
    wind: '<path d="M3 8.5h10.5a3 3 0 1 0-3-3"/><path d="M3 12.5h15a3 3 0 1 1-3 3"/><path d="M3 16.5h7"/>',
    precip: '<path d="M7 14.5a4 4 0 1 1 .9-7.9A5 5 0 0 1 17.6 8a3.3 3.3 0 0 1-.4 6.5H7z"/><path d="m8.5 18-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5"/>',
    precip_acc: '<path d="M7 4v14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V4"/><path d="M7 12.5h10"/><path d="M10 8h4"/>',
    pressure: '<circle cx="12" cy="13" r="7.5"/><path d="m12 13 3.5-4"/><path d="M12 5.5V7M5.6 9l1.3.8M18.4 9l-1.3.8"/>',
    radiation: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
    uv: '<path d="M3.5 18.5h17"/><path d="M7 18.5a5 5 0 0 1 10 0"/><path d="M12 7.5v2.5M5.6 10.6l1.6 1.6M18.4 10.6l-1.6 1.6"/>',
    uv_time: '<circle cx="12" cy="12.5" r="8"/><path d="M12 8.5v4l2.8 1.8"/><path d="M9.5 2.8h5"/>',
    heat_index: '<path d="M8 4.5a2 2 0 0 1 4 0V14a4 4 0 1 1-4 0z"/><path d="M15.5 6.5c1 1 1 2 0 3s-1 2 0 3M18.5 6.5c1 1 1 2 0 3s-1 2 0 3"/>',
    humidex: '<path d="M8.5 4S4.5 8.6 4.5 11.6a4 4 0 0 0 8 0C12.5 8.6 8.5 4 8.5 4z"/><path d="M16 6.2v7.6a2.6 2.6 0 1 0 2.2 0V6.2a1.1 1.1 0 0 0-2.2 0z"/>',
    thom: '<circle cx="12" cy="5" r="2"/><path d="M12 7.5V14M8 10.2h8M12 14l-3 6M12 14l3 6"/>',
    fwi: '<path d="M12 3c1.2 3.2 5.5 5.2 5.5 10.2a5.5 5.5 0 0 1-11 0c0-2.8 1.8-4.3 2-6.2 1.6 1 2.3 2.6 2.3 3.8C11.6 8.5 12.3 5.6 12 3z"/>',
    elev: '<path d="m2.5 19.5 6.5-11 4 6.4 3-4.4 5.5 9z"/>',
  };
  const SHORT = { temp: "Temperatura", rh: "Humedad", wind: "Viento", precip: "Lluvia", precip_acc: "Lluvia acumulada", pressure: "Presión",
    radiation: "Radiación solar", uv: "Índice UV", uv_time: "Exposición al sol", heat_index: "Índice de calor", humidex: "Humidex",
    thom: "Disconfort (Thom)", fwi: "Incendios (FWI)", elev: "Relieve" };
  const GROUPS = [
    ["Tiempo", ["temp", "rh", "wind", "precip", "precip_acc", "pressure", "radiation"]],
    ["Índices", ["heat_index", "uv", "uv_time", "humidex", "thom", "fwi"]],
    ["Territorio", ["elev"]],
  ];

  // Rótulos geográficos del mapa (no dependen de teselas externas)
  const GEO_LABELS = [
    { t: "Mar Caribe", en: "Caribbean Sea", lon: -72.95, lat: 12.3, c: "sea" },
    { t: ["Golfo de", "Venezuela"], en: ["Gulf of", "Venezuela"], lon: -71.3, lat: 11.45, c: "sea" },
    { t: "Venezuela", lon: -71.95, lat: 10.85, c: "country" },
    { t: ["Sierra Nevada", "de Santa Marta"], lon: -73.42, lat: 10.6, c: "relief" },
    { t: ["Serranía", "del Perijá"], en: ["Perijá", "Mountains"], lon: -72.55, lat: 10.5, c: "relief" },
    { t: "Macuira", lon: -71.36, lat: 12.17, c: "relief" },
    { t: "Cabo de la Vela", lon: -72.17, lat: 12.21, c: "place" },
    { t: "Punta Gallinas", lon: -71.67, lat: 12.46, c: "place" },
  ];
  const MUN_PRIORITY = ["riohacha", "maicao", "uribia", "manaure", "san-juan", "fonseca", "villanueva", "barrancas", "albania", "dibulla", "hatonuevo", "distraccion", "urumita", "el-molino", "la-jagua"];

  /* =========================================================
     1. MAPA A PANTALLA COMPLETA
     ========================================================= */
  const fieldCanvas = document.createElement("canvas");
  const fieldCtx = fieldCanvas.getContext("2d");
  let gridBounds, shadeMeta;

  const currentVar = () => M.vars[M.varKey];
  const valueOf = (v, q) => (q === 255 ? null : v.min + (q / 254) * (v.max - v.min));
  function cellAt(lat, lng) {
    const g = M.meta.grid;
    const i = Math.floor((lng - g.lon0) / g.res), j = Math.floor((lat - g.lat0) / g.res);
    if (i < 0 || j < 0 || i >= g.nx || j >= g.ny) return -1;
    return M.lookup[j * g.nx + i];
  }
  function valueAtCell(key, k, step) {
    const v = M.vars[key], data = M.fields.get(key);
    if (!v || !data || k < 0) return null;
    const s = Math.min(step, v.steps - 1);
    return valueOf(v, data[s * M.meta.grid.cells + k]);
  }
  const stepFor = (key) => (M.vars[key].kind === "hourly" ? M.step : M.vars[key].kind === "daily" ? Math.min(M.dayStep(), M.vars[key].steps - 1) : 0);

  function mapPadding() {
    const W = innerWidth;
    if (W >= 900) return { top: 40, bottom: 120, left: W >= 1200 ? 230 : 96, right: W >= 1200 ? 420 : 380 };
    return { top: 176, bottom: 240, left: 16, right: 16 };
  }

  // Algunos navegadores o entornos bloquean los workers "blob:" que usa MapLibre: se detecta al instante
  function blobWorkerOK() {
    try {
      const u = URL.createObjectURL(new Blob(["self.close()"], { type: "text/javascript" }));
      const w = new Worker(u); w.terminate(); URL.revokeObjectURL(u); return true;
    } catch (e) { return false; }
  }
  function webglOK() {
    try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch (e) { return false; }
  }

  const MAPPAL = {
    dark: { sea: "#0b2531", col: "#1b2623", other: "#141d1b", border: "#5e6f66", outline: "#efdcb2", shadow: "rgba(3,8,10,0.78)", hi: "rgba(255,240,214,0.12)", acc: "rgba(3,8,10,0.3)", shade: 0.95 },
    light: { sea: "#c9dee5", col: "#efe8d8", other: "#e2dccd", border: "#9c9483", outline: "#7a3f0e", shadow: "rgba(74,58,36,0.5)", hi: "rgba(255,255,255,0.45)", acc: "rgba(74,58,36,0.18)", shade: 0.55 },
  };

  /* ---------- Adaptador MapLibre ---------- */
  function maplibreAdapter(el, geo) {
    return new Promise((resolve, reject) => {
      const b = gridBounds;
      const coords = [[b.w, b.n], [b.e, b.n], [b.e, b.s], [b.w, b.s]];
      const sh = shadeMeta;
      let map;
      try {
        map = new maplibregl.Map({
          container: el,
          style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#0b2531" } }] },
          bounds: [[b.w, b.s], [b.e, b.n]],
          fitBoundsOptions: { padding: mapPadding() },
          minZoom: 5.5, maxZoom: 12.5, maxPitch: 68,
          maxBounds: [[-78, 7.5], [-67, 15.5]],
          cooperativeGestures: true,
          dragRotate: false, touchPitch: false, pitchWithRotate: false,
          attributionControl: { compact: true, customAttribution: "Modelo GISA-Uniguajira con datos ECMWF, DWD, Météo-France, ECCC y NOAA vía Open-Meteo" },
          locale: {
            "CooperativeGesturesHandler.WindowsHelpText": "Use Ctrl + rueda del ratón para acercar o alejar el mapa",
            "CooperativeGesturesHandler.MacHelpText": "Use ⌘ + rueda del ratón para acercar o alejar el mapa",
            "CooperativeGesturesHandler.MobileHelpText": "Use dos dedos para mover el mapa",
            "AttributionControl.ToggleAttribution": "Mostrar u ocultar créditos",
          },
        });
      } catch (e) { reject(e); return; }

      let loaded = false, demErrors = 0, localShade = false, api = null;
      const timer = setTimeout(() => fail("MapLibre no cargó a tiempo"),
        new URLSearchParams(location.search).get("mapa") === "maplibre" ? 120000 : 6000);
      const fail = (why) => { if (loaded) return; loaded = true; clearTimeout(timer); try { map.remove(); } catch (e) {} reject(new Error(why)); };
      map.on("error", (e) => {
        const sid = e && e.sourceId;
        if (sid === "dem" || sid === "dem3d") { demErrors++; if (demErrors >= 1 && !localShade && api) api.useLocalShade(true); return; }
        if (sid === "sat") return; // satélite opcional: su falla no afecta al mapa
        if (!loaded) fail("error de MapLibre antes de cargar: " + ((e && e.error && e.error.message) || "desconocido"));
      });

      api = {
        kind: "maplibre", map,
        project: (lng, lat) => map.project([lng, lat]),
        unproject: (x, y) => map.unproject([x, y]),
        onMove: (fn) => map.on("move", fn),
        onMoveStart: (fn) => map.on("movestart", fn),
        onMoveEnd: (fn) => map.on("moveend", fn),
        onClick: (fn) => map.on("click", (e) => fn(e.lngLat, e.point)),
        onHover: (fn) => map.on("mousemove", (e) => fn(e.lngLat, e.point)),
        onLeave: (fn) => map.getCanvas().addEventListener("mouseleave", fn),
        // el lienzo del pronóstico se sube a la GPU solo cuando cambia (play un cuadro y pausa)
        setModel: () => { const src = map.getSource("model"); if (!src) return; src.play(); map.triggerRepaint(); map.once("render", () => src.pause()); },
        setOpacity: (v) => map.setPaintProperty("model", "raster-opacity", v),
        setBase: (base) => {
          map.setLayoutProperty("sat", "visibility", base === "sat" ? "visible" : "none");
          map.setLayoutProperty("land", "visibility", base === "sat" ? "none" : "visible");
        },
        zoomIn: () => map.zoomIn(), zoomOut: () => map.zoomOut(),
        flyTo: (lng, lat, z) => map.flyTo({ center: [lng, lat], zoom: z, duration: reduceMotion ? 0 : 1200 }),
        has3D: true,
        set3D(on) {
          if (on) {
            map.setTerrain({ source: "dem3d", exaggeration: 1.6 });
            map.easeTo({ center: [-72.95, 10.95], pitch: 62, bearing: 24, zoom: Math.max(map.getZoom(), innerWidth < 900 ? 7.9 : 8.35), duration: reduceMotion ? 0 : 1600 }); // valle del Ranchería entre la Sierra y el Perijá
            map.dragRotate.enable(); map.touchZoomRotate.enableRotation();
          } else {
            map.easeTo({ pitch: 0, bearing: 0, duration: reduceMotion ? 0 : 900 });
            map.once("moveend", () => map.setTerrain(null));
            map.dragRotate.disable(); map.touchZoomRotate.disableRotation();
          }
        },
        useLocalShade(on) {
          localShade = on;
          if (on) loadShadeCanvas().then((c) => { if (!map.getSource("localshade")) { map.addSource("localshade", { type: "canvas", canvas: c, animate: false,
            coordinates: [[sh.west, sh.north], [sh.east, sh.north], [sh.east, sh.south], [sh.west, sh.south]] });
            map.addLayer({ id: "localshade", type: "raster", source: "localshade", paint: { "raster-opacity": 0.95, "raster-fade-duration": 0 } }, "borders"); } }).catch(() => {});
          if (map.getLayer("localshade")) map.setLayoutProperty("localshade", "visibility", on ? "visible" : "none");
          map.setLayoutProperty("relief", "visibility", on ? "none" : "visible");
          document.body.classList.toggle("no-dem", on);
        },
        resize: () => map.resize(),
        setTheme(t) {
          const p = MAPPAL[t] || MAPPAL.dark;
          if (!map.getLayer("land")) return;
          map.setPaintProperty("bg", "background-color", p.sea);
          map.setPaintProperty("land", "fill-color", ["case", ["==", ["get", "name"], "Colombia"], p.col, p.other]);
          map.setPaintProperty("borders", "line-color", p.border);
          map.setPaintProperty("guajira", "line-color", p.outline);
          map.setPaintProperty("relief", "hillshade-shadow-color", p.shadow);
          map.setPaintProperty("relief", "hillshade-highlight-color", p.hi);
          map.setPaintProperty("relief", "hillshade-accent-color", p.acc);
          if (map.getLayer("localshade")) map.setPaintProperty("localshade", "raster-opacity", p.shade);
        },
        fit: () => map.fitBounds([[b.w, b.s], [b.e, b.n]], { padding: mapPadding(), duration: 0 }),
        isMoving: () => map.isMoving(),
        container: el,
      };

      map.on("load", () => {
        loaded = true; clearTimeout(timer);
        el.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
        map.addSource("land", { type: "geojson", data: geo.land });
        map.addLayer({ id: "land", type: "fill", source: "land",
          paint: { "fill-color": ["case", ["==", ["get", "name"], "Colombia"], "#1b2623", "#141d1b"] } });
        map.addSource("sat", { type: "raster", tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
          tileSize: 256, maxzoom: 17, attribution: "Imágenes © Esri, Maxar, Earthstar Geographics" });
        map.addLayer({ id: "sat", type: "raster", source: "sat", layout: { visibility: "none" },
          paint: { "raster-saturation": -0.3, "raster-brightness-max": 0.78 } });
        map.addSource("model", { type: "canvas", canvas: fieldCanvas, animate: false, coordinates: coords });
        map.addLayer({ id: "model", type: "raster", source: "model", paint: { "raster-opacity": 0.82, "raster-resampling": "linear", "raster-fade-duration": 0 } });
        const TERRARIUM = ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"];
        map.addSource("dem", { type: "raster-dem", tiles: TERRARIUM, tileSize: 256, maxzoom: 12, encoding: "terrarium",
          attribution: "Relieve: Terrain Tiles (Mapzen, AWS Open Data)" });
        map.addSource("dem3d", { type: "raster-dem", tiles: TERRARIUM, tileSize: 256, maxzoom: 12, encoding: "terrarium" });
        map.addLayer({ id: "relief", type: "hillshade", source: "dem",
          paint: { "hillshade-exaggeration": 0.62, "hillshade-illumination-direction": 315,
            "hillshade-shadow-color": "rgba(3,8,10,0.78)", "hillshade-highlight-color": "rgba(255,240,214,0.12)",
            "hillshade-accent-color": "rgba(3,8,10,0.3)" } });
        map.addLayer({ id: "borders", type: "line", source: "land", paint: { "line-color": "#5e6f66", "line-width": 0.8, "line-opacity": 0.85 } });
        map.addSource("guajira", { type: "geojson", data: geo.guajira });
        map.addLayer({ id: "guajira", type: "line", source: "guajira",
          paint: { "line-color": "#efdcb2", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 1, 10, 2.2], "line-opacity": 0.92 } });
        if (demErrors) api.useLocalShade(true);
        resolve(api);
      });
    });
  }

  // Sombreado local (PNG del propio sitio) dibujado en un lienzo: no depende de fetch ni de dominios externos
  let shadeCanvasP = null;
  function loadShadeCanvas() {
    if (!shadeCanvasP) shadeCanvasP = new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => { const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext("2d").drawImage(img, 0, 0); res(c); };
      img.onerror = rej;
      img.src = ASSET + "relieve-sombra.png";
    });
    return shadeCanvasP;
  }

  /* ---------- Adaptador Leaflet (respaldo sin WebGL o sin MapLibre) ---------- */
  function leafletAdapter(el, geo) {
    const b = gridBounds, sh = shadeMeta;
    const coarse = matchMedia("(pointer: coarse)").matches;
    const map = L.map(el, { zoomControl: false, scrollWheelZoom: false, dragging: !coarse, tap: false, minZoom: 6, maxZoom: 12, zoomSnap: 0.25,
      maxBounds: [[7.5, -78], [15.5, -67]] });
    const pad = mapPadding();
    map.fitBounds([[b.s, b.w], [b.n, b.e]], { paddingTopLeft: [pad.left, pad.top], paddingBottomRight: [pad.right, pad.bottom] });
    map.attributionControl.setPrefix(false).addAttribution("Modelo GISA-Uniguajira (ECMWF, DWD, Météo-France, ECCC, NOAA vía Open-Meteo) · Relieve: Terrain Tiles (Mapzen, AWS)");
    [["base", 200], ["sat", 210], ["model", 300], ["shade", 350], ["lines", 400]].forEach(([n, z]) => { map.createPane(n).style.zIndex = z; });
    map.getPane("shade").style.pointerEvents = "none"; map.getPane("lines").style.pointerEvents = "none";
    const land = L.geoJSON(geo.land, { pane: "base", interactive: false,
      style: (f) => ({ color: "#5e6f66", weight: 0.8, fillColor: f.properties.name === "Colombia" ? "#1b2623" : "#141d1b", fillOpacity: 1 }) }).addTo(map);
    const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { pane: "sat", maxZoom: 17, attribution: "Imágenes © Esri, Maxar" });
    const overlay = L.imageOverlay(fieldCanvas.toDataURL(), [[b.s, b.w], [b.n, b.e]], { pane: "model", opacity: 0.82, className: "terra-overlay" }).addTo(map);
    const shade = L.imageOverlay(absURL(ASSET + "relieve-sombra.png"), [[sh.south, sh.west], [sh.north, sh.east]], { pane: "shade", opacity: 0.95 }).addTo(map);
    const outline = L.geoJSON(geo.guajira, { pane: "lines", interactive: false, style: { color: "#efdcb2", weight: 1.6, fill: false, opacity: 0.92 } }).addTo(map);
    document.body.classList.add("no-dem");
    return {
      kind: "leaflet", map,
      project: (lng, lat) => map.latLngToContainerPoint([lat, lng]),
      unproject: (x, y) => { const ll = map.containerPointToLatLng([x, y]); return { lng: ll.lng, lat: ll.lat }; },
      onMove: (fn) => map.on("move zoom", fn),
      onMoveStart: (fn) => map.on("movestart zoomstart", fn),
      onMoveEnd: (fn) => map.on("moveend zoomend", fn),
      onClick: (fn) => map.on("click", (e) => fn({ lng: e.latlng.lng, lat: e.latlng.lat }, e.containerPoint)),
      onHover: (fn) => map.on("mousemove", (e) => fn({ lng: e.latlng.lng, lat: e.latlng.lat }, e.containerPoint)),
      onLeave: (fn) => map.on("mouseout", fn),
      setModel: () => overlay.setUrl(fieldCanvas.toDataURL()),
      setOpacity: (v) => overlay.setOpacity(v),
      setBase: (base) => { if (base === "sat") { sat.addTo(map); land.setStyle({ fillOpacity: 0 }); } else { sat.remove(); land.setStyle({ fillOpacity: 1 }); } },
      zoomIn: () => map.zoomIn(), zoomOut: () => map.zoomOut(),
      flyTo: (lng, lat, z) => map.flyTo([lat, lng], z, { duration: reduceMotion ? 0 : 1 }),
      has3D: false, set3D() {}, useLocalShade() {},
      setTheme(t) {
        const p = MAPPAL[t] || MAPPAL.dark;
        el.style.background = p.sea;
        land.setStyle((f) => ({ color: p.border, fillColor: f.properties.name === "Colombia" ? p.col : p.other }));
        outline.setStyle({ color: p.outline }); shade.setOpacity(p.shade);
      },
      resize: () => map.invalidateSize(),
      fit: () => { const p = mapPadding(); map.fitBounds([[b.s, b.w], [b.n, b.e]], { paddingTopLeft: [p.left, p.top], paddingBottomRight: [p.right, p.bottom], animate: false }); },
      isMoving: () => false,
      container: el,
    };
  }

  async function createMap() {
    const [land, guajira] = await Promise.all([
      getJSON("assets/geo/region.geojson").catch(() => ({ type: "FeatureCollection", features: [] })),
      getJSON("assets/geo/guajira.geojson").catch(() => ({ type: "FeatureCollection", features: [] })),
    ]);
    const el = $("#terraMap");
    const force = new URLSearchParams(location.search).get("mapa"); // ?mapa=leaflet para probar el respaldo
    if (force !== "leaflet" && window.maplibregl && webglOK() && blobWorkerOK()) {
      try { return await maplibreAdapter(el, { land, guajira }); }
      catch (e) { console.warn("MapLibre no disponible, se usa Leaflet:", e.message); el.innerHTML = ""; el.className = "terra__map"; }
    }
    return leafletAdapter(el, { land, guajira });
  }

  /* ---------- Campo del modelo (lienzo de 278 × 230 celdas) ---------- */
  function renderField() {
    const v = currentVar(), data = M.fields.get(v.key);
    if (!data || !M.map) return;
    const g = M.meta.grid, n = g.cells;
    const step = Math.min(stepFor(v.key), v.steps - 1);
    const img = fieldCtx.createImageData(g.nx, g.ny);
    const lut = v._lut || (v._lut = lutFor(v));
    const off = step * n;
    for (let k = 0; k < n; k++) {
      const idx = M.cells[k], j = Math.floor(idx / g.nx), i = idx - j * g.nx;
      const p = ((g.ny - 1 - j) * g.nx + i) * 4, q = data[off + k] * 4;
      img.data[p] = lut[q]; img.data[p + 1] = lut[q + 1]; img.data[p + 2] = lut[q + 2]; img.data[p + 3] = lut[q + 3];
    }
    fieldCtx.putImageData(img, 0, 0);
    M.map.setModel();
  }

  /* ---------- Partículas de viento a 1 km ---------- */
  const Wind = {
    on: true, visible: true, parts: [], u: null, v: null, ctx: null, w: 0, h: 0, dpr: 1, moved: true, raf: 0, last: 0,
    init() {
      const c = $("#terraWind");
      this.canvas = c; this.ctx = c.getContext("2d");
      this.resize();
      new IntersectionObserver(([en]) => { this.visible = en.isIntersecting; this.kick(); }).observe($("#mapas"));
      document.addEventListener("visibilitychange", () => this.kick());
    },
    resize() {
      const r = $("#mapas").getBoundingClientRect();
      this.dpr = Math.min(devicePixelRatio || 1, 2);
      this.w = r.width; this.h = r.height;
      this.canvas.width = this.w * this.dpr; this.canvas.height = this.h * this.dpr;
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const target = Math.round(Math.min(2600, (this.w * this.h) / (innerWidth < 700 ? 620 : 460)));
      this.parts = Array.from({ length: target }, () => this.spawn({}, true));
      this.moved = true;
    },
    setStep(step) {
      const g = M.meta.grid, n = g.cells, ws = M.fields.get("wind"), wd = M.fields.get("wind_dir");
      if (!ws || !wd) return;
      const vs = M.vars.wind, vd = M.vars.wind_dir, s = Math.min(step, vs.steps - 1);
      const u = this.u || (this.u = new Float32Array(g.nx * g.ny)), v = this.v || (this.v = new Float32Array(g.nx * g.ny));
      u.fill(NaN); v.fill(NaN);
      for (let k = 0; k < n; k++) {
        const sp = valueOf(vs, ws[s * n + k]), dir = valueOf(vd, wd[s * n + k]);
        if (sp == null || dir == null) continue;
        const to = ((dir + 180) % 360) * Math.PI / 180; // hacia dónde sopla
        u[M.cells[k]] = Math.sin(to) * sp; v[M.cells[k]] = Math.cos(to) * sp;
      }
    },
    spawn(p, randomAge) {
      const g = M.meta.grid, k = M.cells[(Math.random() * M.cells.length) | 0];
      const j = (k / g.nx) | 0, i = k - j * g.nx;
      p.lon = g.lon0 + (i + Math.random()) * g.res; p.lat = g.lat0 + (j + Math.random()) * g.res;
      p.age = randomAge ? (Math.random() * 60) | 0 : 0; p.max = 50 + Math.random() * 60; p.x = null;
      return p;
    },
    sample(lon, lat) {
      const g = M.meta.grid, i = Math.floor((lon - g.lon0) / g.res), j = Math.floor((lat - g.lat0) / g.res);
      if (i < 0 || j < 0 || i >= g.nx || j >= g.ny) return null;
      const idx = j * g.nx + i, u = this.u[idx];
      return Number.isNaN(u) ? null : [u, this.v[idx]];
    },
    active() { return this.on && this.visible && !document.hidden && !reduceMotion && this.u && M.map; },
    kick() {
      if (this.active()) { if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t)); }
      else { cancelAnimationFrame(this.raf); this.raf = 0; this.ctx?.clearRect(0, 0, this.w, this.h); }
    },
    frame() {
      this.raf = 0;
      if (!this.active()) { this.ctx.clearRect(0, 0, this.w, this.h); return; }
      const ctx = this.ctx, map = M.map, cx = this.w / 2, cy = this.h / 2;
      if (this.moved || map.isMoving()) { ctx.clearRect(0, 0, this.w, this.h); this.parts.forEach((p) => (p.x = null)); this.moved = false; }
      else {
        ctx.globalCompositeOperation = "destination-in";
        ctx.fillStyle = "rgba(0,0,0,0.9)"; ctx.fillRect(0, 0, this.w, this.h);
        ctx.globalCompositeOperation = "source-over";
      }
      // grados por píxel en el centro de la vista
      const c0 = map.unproject(cx, cy), c1 = map.project(c0.lng + 0.1, c0.lat);
      const pxPerDeg = Math.max(Math.hypot(c1.x - cx, c1.y - cy) / 0.1, 1);
      const k = 0.2 / pxPerDeg; // 1 m/s ≈ 0,2 px por cuadro
      const strong = M.varKey === "wind";
      ctx.lineWidth = strong ? 1.25 : 1;
      ctx.strokeStyle = strong ? "rgba(255,252,244,0.85)" : "rgba(255,248,232,0.42)";
      ctx.beginPath();
      for (const p of this.parts) {
        const uv = this.sample(p.lon, p.lat);
        if (!uv || p.age++ > p.max) { this.spawn(p, false); continue; }
        if (p.x == null) { const s = map.project(p.lon, p.lat); p.x = s.x; p.y = s.y; }
        p.lon += (uv[0] * k) / Math.cos(p.lat * Math.PI / 180); p.lat += uv[1] * k;
        const s = map.project(p.lon, p.lat);
        if (s.x < -20 || s.y < -20 || s.x > this.w + 20 || s.y > this.h + 20) { p.x = null; continue; }
        ctx.moveTo(p.x, p.y); ctx.lineTo(s.x, s.y);
        p.x = s.x; p.y = s.y;
      }
      ctx.stroke();
      this.raf = requestAnimationFrame((t) => this.frame(t));
    },
  };

  /* ---------- Rótulos (municipios con su valor y rasgos geográficos) ---------- */
  const Labels = {
    show: true, mun: [], geo: [],
    build() {
      const box = $("#terraLabels");
      box.innerHTML = "";
      this.mun = M.mun.municipios.map((m) => {
        const el = document.createElement("button");
        el.type = "button"; el.className = "mlab"; el.dataset.id = m.id;
        el.innerHTML = `<i></i><b class="mlab__v"></b><span class="mlab__n">${esc(m.name)}</span>`;
        el.addEventListener("click", (e) => { e.stopPropagation(); setPanelMun(m.id); openProbeAt(m.lon, m.lat, m.id); });
        box.appendChild(el);
        return { m, el, pri: MUN_PRIORITY.indexOf(m.id) };
      });
      this.geo = GEO_LABELS.map((g) => {
        const el = document.createElement("span");
        el.className = `glab glab--${g.c}`; el.setAttribute("aria-hidden", "true");
        box.appendChild(el);
        return { g, el };
      });
      this.texts();
    },
    // Rótulos fijos: en inglés solo cambian los que tienen nombre propio en ese idioma
    texts() {
      this.geo.forEach(({ g, el }) => { el.innerHTML = [].concat(EN() && g.en ? g.en : g.t).map(esc).join("<br>"); });
    },
    values() {
      if (!this.mun.length) return;
      const key = M.varKey, v = M.vars[key], st = stepFor(key);
      this.mun.forEach((o) => {
        const k = cellAt(o.m.lat, o.m.lon), val = valueAtCell(key, k, st);
        o.el.querySelector(".mlab__v").textContent = labelFmt(key, val);
        o.el.setAttribute("aria-label", `${o.m.name}: ${v.name} ${val == null ? "sin dato" : r1(val, v.decimals) + " " + v.unit}`);
      });
      this.place();
    },
    place() {
      if (!M.map) return;
      const W = M.map.container.clientWidth, H = M.map.container.clientHeight, rects = [];
      const sel = M.panelMun;
      const order = this.mun.slice().sort((a, b) => (a.m.id === sel ? -1 : b.m.id === sel ? 1 : a.pri - b.pri));
      const hits = (r) => rects.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y);
      order.forEach((o) => {
        const p = M.map.project(o.m.lon, o.m.lat);
        const out = p.x < -40 || p.y < -20 || p.x > W + 40 || p.y > H + 20;
        o.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
        o.el.hidden = out || !this.show;
        if (out || !this.show) return;
        o.el.classList.remove("is-min", "is-left");
        const w = o.el.offsetWidth || 120;
        const right = { x: p.x - 6, y: p.y - 12, w, h: 24 }, left = { x: p.x - w + 6, y: p.y - 12, w, h: 24 };
        let place = null;
        const fitsR = right.x + right.w < W - 4;
        if (fitsR && !hits(right)) place = right;
        else if (left.x > 4 && !hits(left)) { place = left; o.el.classList.add("is-left"); }
        else if (!fitsR && !hits(right)) place = right;
        o.el.classList.toggle("is-min", !place);
        o.el.classList.toggle("is-sel", o.m.id === sel);
        rects.push(place || { x: p.x - 6, y: p.y - 6, w: 12, h: 12 });
      });
      this.geo.forEach((o) => {
        const p = M.map.project(o.g.lon, o.g.lat);
        o.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
        const ew = o.el.offsetWidth || 80, eh = o.el.offsetHeight || 16;
        const r = { x: p.x - ew / 2, y: p.y - eh / 2, w: ew, h: eh };
        const hit = hits(r);
        o.el.hidden = hit || p.x < 0 || p.y < 0 || p.x > W || p.y > H;
      });
    },
  };
  function labelFmt(key, val) {
    if (val == null) return "··";
    switch (key) {
      case "temp": case "heat_index": return `${Math.round(val)}°`;
      case "rh": return `${Math.round(val)} %`;
      case "wind": return r1(val, 1);
      case "precip": case "precip_acc": return val < 0.05 ? "0" : r1(val, 1);
      case "pressure": case "radiation": case "humidex": return `${Math.round(val)}`;
      case "uv": return `${Math.round(val)}`;
      case "uv_time": return val >= 240 ? "+240′" : `${Math.round(val)}′`;
      case "thom": return r1(val, 1);
      case "fwi": return `${Math.round(val)}`;
      case "elev": return `${Math.round(val)} m`;
      default: return r1(val, 1);
    }
  }

  /* ---------- Valor del punto (sobrevuelo y clic) ---------- */
  function nearestMun(lat, lon) {
    let best = null, bd = Infinity;
    M.mun.municipios.forEach((m) => {
      const d = Math.hypot((m.lat - lat) * 111.2, (m.lon - lon) * 111.2 * Math.cos(lat * Math.PI / 180));
      if (d < bd) { bd = d; best = m; }
    });
    return [best, bd];
  }
  function pointInfo(lng, lat) {
    const k = cellAt(lat, lng);
    if (k < 0) return null;
    const v = currentVar(), st = stepFor(v.key), val = valueAtCell(v.key, k, st);
    if (val == null) return null;
    const z = valueAtCell("elev", k, 0);
    let extra = "";
    if (v.key === "wind") { const d = valueAtCell("wind_dir", k, st); if (d != null) extra = `${fromDir(d)} · ${r1(val * 3.6, 0)} km/h`; }
    const cat = CATS[v.key] ? catOf(v.key, shown(val, v.decimals > 0 ? 1 : 0)) : null;
    return { k, val, z, extra, cat, v };
  }
  let probeAt = null;
  function openProbeAt(lng, lat, munId) {
    const box = $("#terraProbe"), info = pointInfo(lng, lat);
    if (!info) { box.hidden = true; probeAt = null; return; }
    const [m, d] = munId ? [M.mun.municipios.find((x) => x.id === munId), 0] : nearestMun(lat, lng);
    const { v, val, z, extra, cat } = info;
    box.innerHTML = `<button type="button" class="probe__x" aria-label="${L("Cerrar", "Close")}">×</button>
      <span class="probe__k">${esc(T(v.name))}</span>
      <b class="probe__v">${r1(val, v.decimals)}<small>${esc(v.unit)}</small></b>
      ${extra ? `<span class="probe__e">${extra}</span>` : ""}
      ${cat ? `<span class="probe__c" style="--c:${cat[2]}">${cat[1]}</span>` : ""}
      <span class="probe__m">${NS(lat, lng)}${z != null ? ` · ${Math.round(z)} m` : ""}</span>
      ${m ? `<button type="button" class="probe__go" data-id="${m.id}">${d > 0.5 ? `${L("Cerca de", "Near")} <b>${esc(m.name)}</b> (${r1(d, 0)} km)` : `<b>${esc(m.name)}</b>`} · ${L("ver detalle", "see details")}</button>` : ""}`;
    box.hidden = false;
    probeAt = { lng, lat };
    placeProbe();
    box.querySelector(".probe__x").addEventListener("click", () => { box.hidden = true; probeAt = null; });
    box.querySelector(".probe__go")?.addEventListener("click", (e) => { setPanelMun(e.currentTarget.dataset.id); openSheet("half"); });
  }
  function placeProbe() {
    if (!probeAt) return;
    const p = M.map.project(probeAt.lng, probeAt.lat), box = $("#terraProbe");
    box.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, calc(-100% - 12px))`;
  }
  function refreshProbe() { if (probeAt && M.map) openProbeAt(probeAt.lng, probeAt.lat); }

  function onHover(ll, pt) {
    const box = $("#terraHover"), info = pointInfo(ll.lng, ll.lat);
    if (!info) { box.hidden = true; return; }
    box.innerHTML = `<b>${r1(info.val, info.v.decimals)} ${esc(info.v.unit)}</b>${info.extra ? ` ${info.extra}` : ""}${info.cat ? ` · ${info.cat[1]}` : ""}`;
    box.style.transform = `translate(${pt.x + 14}px, ${pt.y + 14}px)`;
    box.hidden = false;
  }

  /* ---------- Línea de tiempo ---------- */
  M.dayStep = () => {
    const v = M.vars.fwi; if (!v || !v.days) return 0;
    const d = M.meta.times[M.step].slice(0, 10), i = v.days.indexOf(d);
    return i < 0 ? 0 : i;
  };
  function renderTicks() {
    const v = currentVar(), box = $("#mxTicks");
    if (v.kind === "static") { box.innerHTML = ""; return; }
    const T = M.meta.times, n = v.kind === "daily" ? v.steps : T.length;
    let html = "";
    if (v.kind === "daily") {
      v.days.forEach((d, i) => { const l = (i / Math.max(n - 1, 1)) * 100; html += `<span class="tick tick--day${l > 80 ? " tick--end" : ""}" style="left:${l}%">${dayName(d)}</span>`; });
    } else {
      T.forEach((t, i) => {
        const p = parseT(t), left = (i / (n - 1)) * 100;
        if (p.h === 0) html += `<span class="tick tick--day${left > 80 ? " tick--end" : ""}" style="left:${left}%">${dayName(p.date)}</span>`;
        else if (p.h % 6 === 0) html += `<span class="tick" style="left:${left}%"></span>`;
      });
      html += `<span class="tick tick--now" style="left:${(M.nowStep / (n - 1)) * 100}%"><em>${L("Ahora", "Now")}</em></span>`;
    }
    box.innerHTML = html;
  }
  function updateTimeLabel() {
    const v = currentVar(), out = $("#mxTimeLabel"), rel = $("#mxTimeRel"), slider = $("#mxTime");
    if (v.kind === "static") { out.textContent = L("Relieve (fijo)", "Terrain (fixed)"); rel.textContent = ""; return; }
    if (v.kind === "daily") {
      const d = v.days[M.dayStep()];
      out.textContent = `${dayName(d)} · ${L("mediodía", "noon")}`; rel.textContent = relDay(d, todayReal());
    } else {
      const t = M.meta.times[M.step];
      out.textContent = tLabel(t);
      const dh = M.step - M.nowStep;
      rel.textContent = dh === 0 ? L("ahora", "now") : dh > 0 ? L(`en ${dh} h`, `in ${dh} h`) : L(`hace ${-dh} h`, `${-dh} h ago`);
    }
    slider.setAttribute("aria-valuetext", `${out.textContent} (${rel.textContent})`);
  }

  function renderLegend() {
    const v = currentVar(), stops = SCALES[v.scale], lo = v.min, hi = v.max, n = 24, cols = [];
    for (let i = 0; i <= n; i++) { const c = colorAt(stops, lo + (i / n) * (hi - lo)); cols.push(`rgba(${c[0]},${c[1]},${c[2]},${Math.max(c[3] / 255, .35)}) ${(i / n) * 100}%`); }
    const dec = v.decimals && hi - lo < 10 ? 1 : 0;
    const ticks = [0, .5, 1].map((t) => `<span>${r1(lo + t * (hi - lo), dec)}</span>`).join("");
    const bar = `<div class="lg__bar" style="background:linear-gradient(90deg,${cols.join(",")})"></div><div class="lg__ticks">${ticks}</div>`;
    $("#mxLegend").innerHTML = `<div class="lg__t">${esc(T(SHORT[v.key] || v.name))}${v.unit ? ` <small>${esc(v.unit)}</small>` : ""}</div>${bar}`;
    let cats = "";
    if (CATS[v.key]) {
      cats = `<ul class="mx-cats">${CATS[v.key].map((c, i) => {
        const from = i === 0 ? null : CATS[v.key][i - 1][0];
        const rng = from == null ? `< ${c[0]}` : c[0] === Infinity ? `≥ ${from}` : `${from}–${c[0]}`;
        return `<li><i style="background:${c[2]}"></i>${T(c[1])} <em>${rng}</em></li>`;
      }).join("")}</ul>`;
    }
    $("#pVarLegend").innerHTML = `${bar}${cats}`;
  }

  function draw() {
    renderField();
    if (M.varKey === "wind" || Wind.on) Wind.setStep(M.vars.wind.kind === "hourly" ? M.step : 0);
    Wind.moved = true;
    Labels.values();
    updateTimeLabel();
    renderPanel();
    refreshProbe();
  }

  async function ensureField(key) {
    if (M.fields.has(key)) return M.fields.get(key);
    const img = await getPNG(`${BASE}fields/${key}.png`);
    const arr = unstack(img, M.vars[key].steps);
    M.fields.set(key, arr);
    return arr;
  }

  async function selectVar(key) {
    stopPlay();
    const prevKind = M.vars[M.varKey]?.kind;
    M.varKey = key;
    const v = currentVar(), slider = $("#mxTime");
    if (v.kind === "hourly") {
      slider.max = M.meta.times.length - 1;
      if (prevKind !== "hourly") M.step = M.hourStep ?? M.nowStep;
      slider.value = M.step;
    } else if (v.kind === "daily") {
      M.hourStep = prevKind === "hourly" ? M.step : M.hourStep;
      slider.max = v.steps - 1; slider.value = M.dayStep(); M.step = M.hourStep ?? M.nowStep;
    } else {
      if (prevKind === "hourly") M.hourStep = M.step;
      slider.max = 0; slider.value = 0;
    }
    slider.disabled = v.steps <= 1;
    $("#mxPlay").disabled = v.steps <= 1;
    document.querySelectorAll("#varRail button").forEach((b) => { const on = b.dataset.key === key; b.classList.toggle("is-active", on); b.setAttribute("aria-pressed", on); });
    renderVarText();
    renderLegend(); renderTicks();
    await ensureField(key);
    draw();
  }

  function renderVarText() {
    const v = currentVar(), key = M.varKey;
    $("#pVarName").textContent = T(v.name) + (v.unit ? ` (${v.unit})` : "");
    $("#mxExplain p").textContent = (EN() && M.summariesEn ? M.summariesEn[key] : M.summaries[key]) || "";
    $("#mxHowBody").innerHTML = `<p>${method(key)}</p>`;
  }

  function stopPlay() {
    clearInterval(M.timer); M.timer = null;
    $("#mxPlay").innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 5v14l12-7z" fill="currentColor"/></svg>`;
    $("#mxPlay").setAttribute("aria-label", L("Reproducir", "Play"));
  }
  function setSlider(val) {
    const v = currentVar();
    if (v.kind === "hourly") { M.step = val; M.hourStep = val; }
    else if (v.kind === "daily") {
      // al mover el FWI se salta al mediodía de ese día en la línea horaria
      const d = v.days[val], i = M.meta.times.indexOf(`${d}T12:00`);
      M.step = i >= 0 ? i : M.meta.times.findIndex((t) => t.startsWith(d));
      if (M.step < 0) M.step = 0;
    }
    draw();
  }
  function togglePlay() {
    if (M.timer) { stopPlay(); return; }
    $("#mxPlay").innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>`;
    $("#mxPlay").setAttribute("aria-label", L("Pausar", "Pause"));
    M.timer = setInterval(() => {
      const s = $("#mxTime"), next = (Number(s.value) + 1) % (Number(s.max) + 1);
      s.value = next; setSlider(next);
    }, currentVar().kind === "daily" ? 1400 : 700);
  }

  function railHTML() {
    $("#varRail").innerHTML = GROUPS.map(([g, keys]) => `<p class="rail__g">${T(g)}</p>` + keys.filter((k) => M.vars[k]).map((k) =>
      `<button type="button" data-key="${k}" aria-pressed="${k === M.varKey}" class="${k === M.varKey ? "is-active" : ""}" title="${esc(T(M.vars[k].name))}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k] || ""}</svg><span>${T(SHORT[k])}</span></button>`).join("")).join("");
  }
  function buildRail() {
    railHTML();
    $("#varRail").addEventListener("click", (e) => { const b = e.target.closest("button[data-key]"); if (b) selectVar(b.dataset.key); });
    $("#mxTime").addEventListener("input", (e) => { stopPlay(); setSlider(+e.target.value); });
    $("#mxPlay").addEventListener("click", togglePlay);
  }

  /* ---------- Panel del municipio ---------- */
  function munTimeIndex(m) {
    const T = M.mun.times, iso = M.meta.times[M.step];
    let i = T.indexOf(iso);
    if (i < 0) i = Math.max(T.indexOf(M.mun.now), 0);
    return i;
  }
  function setPanelMun(id) {
    M.panelMun = id; $("#pMun").value = id;
    renderPanel(); Labels.place();
  }
  function renderPanel() {
    const D = M.mun, m = D.municipios.find((x) => x.id === M.panelMun) || D.municipios[0];
    const i = munTimeIndex(m), S = m.series, t = D.times[i];
    $("#pMunMeta").textContent = `${m.elevation} m · ${NS(m.lat, m.lon).replace(" · ", ", ")}`;
    const dir = S.wind_dir[i];
    $("#pMunNow").innerHTML = `
      <div class="pnow__big"><span class="pnow__t">${r1(S.temp[i], 1)}<sup>°C</sup></span>
        <span class="pnow__when">${tLabel(t)}</span></div>
      <dl class="pnow__grid">
        <div><dt>${L("Sensación", "Feels like")}</dt><dd>${chip("heat_index", S.heat_index[i], 0, "°")}</dd></div>
        <div><dt>${L("Humedad", "Humidity")}</dt><dd>${r1(S.rh[i], 0)} %</dd></div>
        <div><dt>${L("Viento", "Wind")}</dt><dd><i class="arr" style="--r:${(dir + 180) % 360}deg" aria-hidden="true"></i>${r1(S.wind[i] * 3.6, 0)} km/h <small>${dirShort(dir)}</small></dd></div>
        <div><dt>${L("Ráfagas", "Gusts")}</dt><dd>${r1(S.gusts[i] * 3.6, 0)} km/h</dd></div>
        <div><dt>${L("Lluvia", "Rain")}</dt><dd>${r1(S.precip[i], 1)} mm</dd></div>
        <div><dt>${L("Índice UV", "UV index")}</dt><dd>${chip("uv", S.uv[i], 0)}</dd></div>
      </dl>`;
    renderSpark(m, i);
    const today = todayReal();
    const al = M.alerts.filter((a) => a.day === today && a.municipios.some((h) => h.id === m.id));
    const LV = { 1: L("Aviso", "Advisory"), 2: L("Alerta", "Warning"), 3: L("Peligro", "Danger") };
    const h0 = L("Alertas de hoy", "Today's alerts");
    $("#pMunAlerts").innerHTML = al.length
      ? `<p class="pmun__h">${h0}</p><ul>${al.map((a) => { const h = a.municipios.find((x) => x.id === m.id);
          return `<li class="lv${a.level}"><span>${LV[a.level]}</span>${esc(alertTitle(a))} <em>${r1(h.value, ["mm", "km/h"].includes(a.unit) || ["uv", "humidex"].includes(a.key) ? 0 : 1)} ${esc(a.unit)}${h.hours ? ` · ${esc(hoursOf(h))}` : ""}</em></li>`; }).join("")}</ul>`
      : `<p class="pmun__h">${h0}</p><p class="muted small">${L(`Sin alertas para ${esc(m.name)} hoy.`, `No alerts for ${esc(m.name)} today.`)}</p>`;
    $("#pMunGo").textContent = L(`Pronóstico completo de ${m.name}`, `Full forecast for ${m.name}`);
  }

  // Mini gráfica de 48 h (temperatura, sensación y lluvia) en SVG
  function renderSpark(m, iSel) {
    const D = M.mun, T = M.meta.times, idx = T.map((t) => D.times.indexOf(t));
    const S = m.series, W = 320, H = 92, padT = 14, padB = 18;
    const tv = idx.map((i) => (i < 0 ? null : S.temp[i])), hv = idx.map((i) => (i < 0 ? null : S.heat_index[i])), pv = idx.map((i) => (i < 0 ? 0 : S.precip[i]));
    const all = tv.concat(hv).filter((x) => x != null);
    if (!all.length) { $("#pMunSpark").innerHTML = ""; return; }
    const lo = Math.floor(Math.min(...all) - 1), hi = Math.ceil(Math.max(...all) + 1);
    const X = (i) => (i / (T.length - 1)) * W, Y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
    const line = (arr) => arr.map((v, i) => (v == null ? "" : `${i && arr[i - 1] != null ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`)).join("");
    const pmax = Math.max(2, ...pv);
    const bars = pv.map((p, i) => p > 0.05 ? `<rect x="${(X(i) - 2.2).toFixed(1)}" y="${(H - padB - (p / pmax) * 26).toFixed(1)}" width="4.4" height="${((p / pmax) * 26).toFixed(1)}" rx="1"/>` : "").join("");
    const days = T.map((t, i) => (parseT(t).h === 0 ? `<line x1="${X(i)}" x2="${X(i)}" y1="${padT - 6}" y2="${H - padB}"/><text x="${X(i) > W - 56 ? X(i) - 3 : X(i) + 3}" y="${H - 5}" text-anchor="${X(i) > W - 56 ? "end" : "start"}">${dayName(parseT(t).date)}</text>` : "")).join("");
    const sel = T.indexOf(D.times[iSel]);
    const iMax = tv.indexOf(Math.max(...tv.filter((x) => x != null))), iMin = tv.indexOf(Math.min(...tv.filter((x) => x != null)));
    const tlo = r1(Math.min(...tv.filter((x) => x != null)), 0), thi = r1(Math.max(...tv.filter((x) => x != null)), 0);
    $("#pMunSpark").innerHTML = `<p class="pmun__h">${L("Próximas 48 horas", "Next 48 hours")} <span><i class="k k--t"></i>${L("Temperatura", "Temperature")} <i class="k k--h"></i>${L("Sensación", "Feels like")} <i class="k k--p"></i>${L("Lluvia", "Rain")}</span></p>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${L(`Temperatura entre ${tlo} y ${thi} °C en las próximas 48 horas`, `Temperature between ${tlo} and ${thi} °C over the next 48 hours`)}">
        <g class="sp__days">${days}</g><g class="sp__rain">${bars}</g>
        <path class="sp__h" d="${line(hv)}"/><path class="sp__t" d="${line(tv)}"/>
        <text class="sp__lab" x="${Math.min(X(iMax), W - 24)}" y="${Y(tv[iMax]) - 4}">${r1(tv[iMax], 0)}°</text>
        <text class="sp__lab" x="${Math.min(X(iMin), W - 24)}" y="${Math.min(Y(tv[iMin]) + 12, H - padB - 2)}">${r1(tv[iMin], 0)}°</text>
        ${sel >= 0 && tv[sel] != null ? `<line class="sp__sel" x1="${X(sel)}" x2="${X(sel)}" y1="${padT - 8}" y2="${H - padB}"/><circle class="sp__dot" cx="${X(sel)}" cy="${Y(tv[sel])}" r="3.4"/>` : ""}
      </svg>`;
  }

  /* ---------- Hoja inferior (móvil) ---------- */
  function openSheet(state) {
    const s = $("#sheet");
    s.classList.remove("is-peek", "is-half", "is-full");
    s.classList.add(`is-${state}`);
    $("#sheetHandle").setAttribute("aria-expanded", state !== "peek");
    $("#sheetHandle").setAttribute("aria-label", state === "peek" ? L("Expandir panel", "Expand panel") : L("Contraer panel", "Collapse panel"));
  }
  function setupSheet() {
    const s = $("#sheet"), h = $("#sheetHandle");
    const order = ["peek", "half", "full"];
    const cur = () => order.find((o) => s.classList.contains(`is-${o}`)) || "peek";
    let y0 = null, dragged = false;
    h.addEventListener("pointerdown", (e) => { y0 = e.clientY; dragged = false; h.setPointerCapture(e.pointerId); });
    h.addEventListener("pointerup", (e) => {
      if (y0 == null) return;
      const dy = e.clientY - y0, i = order.indexOf(cur());
      if (Math.abs(dy) > 24) { dragged = true; openSheet(order[dy < 0 ? Math.min(i + 1, 2) : Math.max(i - 1, 0)]); }
      y0 = null;
    });
    // toque o teclado (Enter/Espacio): pasa al siguiente estado
    h.addEventListener("click", () => {
      if (dragged) { dragged = false; return; }
      openSheet(order[(order.indexOf(cur()) + 1) % 3]);
    });
  }

  /* ---------- Herramientas ---------- */
  function setupTools() {
    const map = M.map;
    $("#tZoomIn").addEventListener("click", () => map.zoomIn());
    $("#tZoomOut").addEventListener("click", () => map.zoomOut());
    const b3 = $("#t3d");
    if (!map.has3D) b3.hidden = true;
    b3.addEventListener("click", () => { const on = b3.getAttribute("aria-pressed") !== "true"; b3.setAttribute("aria-pressed", on); map.set3D(on); });
    const lb = $("#tLayers"), pop = $("#layersPop");
    lb.addEventListener("click", () => { const open = pop.hidden; pop.hidden = !open; lb.setAttribute("aria-expanded", open); });
    document.addEventListener("click", (e) => { if (!pop.hidden && !e.target.closest(".tools")) { pop.hidden = true; lb.setAttribute("aria-expanded", false); } });
    pop.querySelectorAll('input[name="base"]').forEach((r) => r.addEventListener("change", () => map.setBase(r.value)));
    $("#optWind").addEventListener("change", (e) => { Wind.on = e.target.checked; if (Wind.on) Wind.setStep(M.step); Wind.kick(); });
    $("#optLabels").addEventListener("change", (e) => { Labels.show = e.target.checked; Labels.place(); });
    $("#optOpacity").addEventListener("input", (e) => map.setOpacity(e.target.value / 100));
    $("#tLocate").addEventListener("click", () => {
      if (!navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition((pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        if (cellAt(lat, lon) < 0) { $("#runInfo").textContent = L("Su ubicación está fuera de La Guajira; el mapa muestra solo el departamento.", "Your location is outside La Guajira; the map only covers the department."); return; }
        map.flyTo(lon, lat, 9.5);
        const [m] = nearestMun(lat, lon); if (m) setPanelMun(m.id);
        setTimeout(() => openProbeAt(lon, lat), 900);
      }, () => { $("#runInfo").textContent = L("No fue posible obtener su ubicación.", "Your location could not be obtained."); }, { timeout: 8000 });
    });
  }

  // El riel de variables empieza justo debajo de la cabecera del mapa (su alto cambia con el texto)
  function syncRail() {
    const h = $(".terra__head");
    const set = () => document.documentElement.style.setProperty("--rail-top", `${h.offsetTop + h.offsetHeight + (innerWidth < 900 ? 8 : 10)}px`);
    set();
    if (window.ResizeObserver) new ResizeObserver(set).observe(h);
    addEventListener("resize", set);
  }

  // Controles que no dependen del mapa (se muestran mientras el mapa carga)
  function initHeroUI() {
    syncRail();
    $("#pMun").innerHTML = M.mun.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join("");
    $("#pMun").value = M.panelMun;
    $("#pMun").addEventListener("change", (e) => setPanelMun(e.target.value));
    $("#pMunGo").addEventListener("click", () => window.selectMunicipio(M.panelMun, true));
    setupSheet(); buildRail();
  }

  async function initHero() {
    const g = M.meta.grid;
    gridBounds = { w: g.lon0, s: g.lat0, e: g.lon0 + g.nx * g.res, n: g.lat0 + g.ny * g.res };
    fieldCanvas.width = g.nx; fieldCanvas.height = g.ny;
    shadeMeta = await getJSON(ASSET + "relieve-sombra.json");
    $("#terraMap").classList.add("is-loading");
    M.map = await createMap();
    $("#terraMap").classList.remove("is-loading");
    document.body.classList.add(`map-${M.map.kind}`);
    Labels.build();
    Wind.init();
    let raf = 0;
    const onMove = () => { Wind.moved = true; if (!raf) raf = requestAnimationFrame(() => { raf = 0; Labels.place(); placeProbe(); }); };
    M.map.onMove(onMove);
    M.map.onMoveEnd(() => { Labels.place(); Wind.moved = true; });
    M.map.onClick((ll) => openProbeAt(ll.lng, ll.lat));
    if (matchMedia("(hover: hover)").matches) { M.map.onHover(onHover); M.map.onLeave(() => ($("#terraHover").hidden = true)); }
    let rt = 0;
    addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { M.map.resize(); Wind.resize(); Labels.place(); }, 150); });
    setupTools();
  }

  /* =========================================================
     2. PRONÓSTICO POR MUNICIPIO (gráficas completas)
     ========================================================= */
  const charts = {};
  let munSel = "riohacha";

  function munView() {
    const D = M.mun, m = D.municipios.find((x) => x.id === munSel) || D.municipios[0];
    const realIdx = D.times.indexOf(bogotaNowIso());
    const nowIdx = realIdx >= 0 ? realIdx : Math.max(D.times.indexOf(D.now), 0);
    const from = Math.max(nowIdx - 12, 0);
    const T = D.times.slice(from);
    const S = {};
    Object.keys(m.series).forEach((k) => (S[k] = m.series[k].slice(from)));
    return { D, m, T, S, nowRel: nowIdx - from, today: D.times[nowIdx].slice(0, 10) };
  }
  function baseOpts(nowRel, yTitle, extra = {}) {
    const grid = cssv("--line");
    return {
      responsive: true, maintainAspectRatio: false, animation: { duration: reduceMotion ? 0 : 500 },
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "bottom", labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } }, nowLine: { idx: nowRel }, ...extra.plugins },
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
      c.save(); c.strokeStyle = cssv("--salina"); c.setLineDash([4, 4]); c.beginPath(); c.moveTo(x, top); c.lineTo(x, bottom); c.stroke();
      c.fillStyle = cssv("--salina"); c.font = `600 11px ${cssv("--mono")}`; c.fillText(L("AHORA", "NOW"), x + 5, top + 11); c.restore();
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
    const sand = cssv("--sand"), sea = cssv("--sea"), coral = cssv("--coral");

    mkChart("munTemp", { type: "line", data: { labels, datasets: [
      { label: L("Temperatura", "Temperature"), data: S.temp, borderColor: sand, backgroundColor: "rgba(224,178,106,.12)", fill: true, tension: .35, pointRadius: 0, borderWidth: 2 },
      { label: L("Índice de calor", "Heat index"), data: S.heat_index, borderColor: coral, borderDash: [5, 4], tension: .35, pointRadius: 0, borderWidth: 1.6 },
    ] }, options: { ...baseOpts(nowRel, "°C", { plugins: { tooltip: tipTitle } }) } });

    mkChart("munRh", { type: "line", data: { labels, datasets: [
      { label: L("Humedad relativa", "Relative humidity"), data: S.rh, borderColor: sea, backgroundColor: "rgba(79,183,207,.14)", fill: true, tension: .35, pointRadius: 0, borderWidth: 2 },
    ] }, options: baseOpts(nowRel, "%", { y: { min: 0, max: 100 }, plugins: { tooltip: tipTitle } }) });

    let acc = 0; const accum = S.precip.map((p, i) => (i < nowRel ? null : (acc += p)));
    mkChart("munRain", { data: { labels, datasets: [
      { type: "bar", label: L("Lluvia por hora", "Hourly rain"), data: S.precip, backgroundColor: "rgba(79,183,207,.75)", borderRadius: 3, yAxisID: "y" },
      { type: "line", label: L("Acumulado desde ahora", "Accumulated from now"), data: accum, borderColor: cssv("--violet") || "#b99cf0", pointRadius: 0, borderWidth: 1.6, tension: .2, yAxisID: "y1" },
    ] }, options: baseOpts(nowRel, "mm/h", { y: { beginAtZero: true, suggestedMax: 2 }, plugins: { tooltip: tipTitle },
      scales: { y1: { position: "right", beginAtZero: true, suggestedMax: 5, title: { display: true, text: "mm" }, grid: { display: false } } } }) });

    mkChart("munWind", { type: "line", data: { labels, datasets: [
      { label: L("Velocidad", "Speed"), data: S.wind, borderColor: sea, backgroundColor: sea, tension: .3, borderWidth: 2,
        pointStyle: "triangle", pointRotation: (c) => ((S.wind_dir[c.dataIndex] ?? 0) + 180) % 360,
        pointRadius: (c) => (c.dataIndex % 3 === 0 ? 5 : 0) },
      { label: L("Ráfagas", "Gusts"), data: S.gusts, borderColor: sand, borderDash: [5, 4], pointRadius: 0, borderWidth: 1.4, tension: .3 },
    ] }, options: baseOpts(nowRel, "m/s", { y: { beginAtZero: true }, plugins: { tooltip: { callbacks: { ...tipTitle.callbacks,
      afterBody: (it) => `${L("Dirección", "Direction")}: ${fromDir(S.wind_dir[it[0].dataIndex])}` } } } }) });

    const fT = fut(S.temp), fH = fut(S.heat_index), fR = fut(S.rh), fP = fut(S.precip), fW = fut(S.wind), fG = fut(S.gusts), fD = fut(S.wind_dir);
    const iMax = fT.indexOf(Math.max(...fT)), iMin = fT.indexOf(Math.min(...fT)), iH = fH.indexOf(Math.max(...fH));
    const when = (i) => { const p = parseT(futT[i]); return L(`${relDay(p.date, today)} a las ${hourTxt(p.h)}`, `${relDay(p.date, today)} at ${hourTxt(p.h)}`); };
    $("#noteTemp").textContent = L(`Máxima de ${r1(fT[iMax], 0)} °C ${when(iMax)} y mínima de ${r1(fT[iMin], 0)} °C ${when(iMin)}. La sensación térmica llegará a ${r1(fH[iH], 0)} °C (${catOf("heat_index", fH[iH])[1].toLowerCase()}).`,
      `High of ${r1(fT[iMax], 0)} °C ${when(iMax)} and low of ${r1(fT[iMin], 0)} °C ${when(iMin)}. The heat index will reach ${r1(fH[iH], 0)} °C (${catOf("heat_index", fH[iH])[1].toLowerCase()}).`);
    const iRl = fR.indexOf(Math.min(...fR)), iRh = fR.indexOf(Math.max(...fR));
    $("#noteRh").textContent = L(`La humedad bajará hasta ${r1(fR[iRl], 0)} % ${when(iRl)} y subirá a ${r1(fR[iRh], 0)} % ${when(iRh)}. Humedad alta con calor aumenta la sensación de bochorno.`,
      `Humidity will drop to ${r1(fR[iRl], 0)} % ${when(iRl)} and rise to ${r1(fR[iRh], 0)} % ${when(iRh)}. High humidity combined with heat makes it feel muggier.`);
    const tot = fP.reduce((a, b) => a + b, 0), iP = fP.indexOf(Math.max(...fP));
    $("#noteRain").textContent = tot < 0.5 ? L("No se espera lluvia significativa en los próximos días (menos de 0,5 mm en total).", "No significant rain is expected in the coming days (less than 0.5 mm in total).")
      : L(`Se esperan ${r1(tot, 1)} mm en total. La hora más lluviosa será ${when(iP)}, con ${r1(fP[iP], 1)} mm.`, `${r1(tot, 1)} mm expected in total. The wettest hour will be ${when(iP)}, with ${r1(fP[iP], 1)} mm.`);
    const iW = fW.indexOf(Math.max(...fW));
    const md = Math.atan2(fD.reduce((a, d) => a + Math.sin(d * Math.PI / 180), 0), fD.reduce((a, d) => a + Math.cos(d * Math.PI / 180), 0)) * 180 / Math.PI;
    $("#noteWind").textContent = L(`Viento predominante del ${dirLong((md + 360) % 360)}. Máximo de ${r1(fW[iW], 1)} m/s (${r1(fW[iW] * 3.6, 0)} km/h) ${when(iW)}, con ráfagas de hasta ${r1(Math.max(...fG), 1)} m/s.`,
      `Prevailing wind from the ${dirLong((md + 360) % 360)}. Peak of ${r1(fW[iW], 1)} m/s (${r1(fW[iW] * 3.6, 0)} km/h) ${when(iW)}, with gusts up to ${r1(Math.max(...fG), 1)} m/s.`);
    document.querySelectorAll(".chart-note").forEach((el) => (el.textContent = el.textContent.replace(/m\.\./g, "m.")));
    $("#munSummary p").textContent = EN() ? (m.summary_en || m.summary || "") : (m.summary || "").replace(/(\d)\.(\d)/g, "$1,$2");
    const runTxt = new Date(M.mun.generated).toLocaleString(GI.loc, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
    $("#munSource").textContent = L(`Punto de pronóstico: cabecera de ${m.name} (${m.lat.toFixed(3)}°, ${m.lon.toFixed(3)}°, ${m.elevation} m). Modelo GISA a 1 km (${M.meta.model || "media multimodelo"}), corrida del ${runTxt}.`,
      `Forecast point: ${m.name} town centre (${m.lat.toFixed(3)}°, ${m.lon.toFixed(3)}°, ${m.elevation} m). GISA 1 km model (multi-model mean of ECMWF, ICON, ARPEGE and GEM), run of ${runTxt}.`);

    const days = [...new Set(futT.map((t) => t.slice(0, 10)))].slice(0, 3);
    $("#munDays").innerHTML = days.map((d) => {
      const ix = futT.map((t, i) => (t.startsWith(d) ? i : -1)).filter((i) => i >= 0);
      const pick = (a) => ix.map((i) => a[i]);
      const tmax = Math.max(...pick(fT)), tmin = Math.min(...pick(fT)), rain = pick(fP).reduce((a, b) => a + b, 0);
      const hi = Math.max(...pick(fH)), uv = Math.max(...pick(fut(S.uv)));
      const fwi = m.fwi[d]?.fwi;
      return `<article class="mday">
        <h4>${cap(relDay(d, today))}<small>${dayName(d)}</small></h4>
        <div class="mday__t"><b>${r1(tmax, 0)}°</b><span>${r1(tmin, 0)}°</span></div>
        <dl>
          <div><dt>${L("Lluvia", "Rain")}</dt><dd>${r1(rain, 1)} mm</dd></div>
          <div><dt>${L("Sensación", "Feels like")}</dt><dd>${chip("heat_index", hi, 0, "°")}</dd></div>
          <div><dt>${L("UV máx.", "Max UV")}</dt><dd>${chip("uv", uv, 0)}</dd></div>
          <div><dt>FWI</dt><dd>${fwi != null ? chip("fwi", fwi, 0) : "--"}</dd></div>
        </dl></article>`;
    }).join("");
  }

  function setupMunicipios() {
    const sel = $("#munSelect");
    sel.innerHTML = M.mun.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es"))
      .map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join("");
    sel.value = munSel;
    sel.addEventListener("change", (e) => { munSel = e.target.value; renderMunicipio(); });
  }
  // Permite que otras partes de la página (estaciones, panel del mapa) abran un municipio
  window.selectMunicipio = (id, scroll) => {
    const mid = ({ nazareth: "uribia" })[id] || id;
    if (!M.mun || !M.mun.municipios.some((m) => m.id === mid)) return false;
    munSel = mid; $("#munSelect").value = mid; renderMunicipio();
    if (M.panelMun !== mid) setPanelMun(mid);
    if (scroll) document.getElementById("municipios").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
    return true;
  };

  /* =========================================================
     3. ALERTAS E ÍNDICES
     ========================================================= */
  const LEVEL = () => ({ 1: [L("Aviso", "Advisory"), "lvl-1"], 2: [L("Alerta", "Warning"), "lvl-2"], 3: [L("Peligro", "Danger"), "lvl-3"] });
  const alertTitle = (a) => (EN() ? a.title_en || T(a.title) : a.title);
  const alertAdvice = (a) => (EN() ? a.advice_en || T(a.advice) : a.advice);
  const hoursOf = (h) => (EN() ? h.hours_en || (h.hours || "").replace(/(\d+):00 a\. m\./g, "$1:00 AM").replace(/(\d+):00 p\. m\./g, "$1:00 PM").replace(" a ", " to ") : h.hours);
  function renderAlerts() {
    const box = $("#alertList");
    if (!M.alerts.length) { box.innerHTML = `<div class="alert alert--none"><b>${L("Sin alertas", "No alerts")}</b><p>${L("No se esperan condiciones peligrosas hoy ni en los próximos dos días.", "No hazardous conditions are expected today or in the next two days.")}</p></div>`; return; }
    // agrupadas por día, como un tablero de turno
    const today = todayReal();
    const days = [...new Set(M.alerts.map((a) => a.day))].filter((d) => d >= today);
    if (!days.length) { box.innerHTML = `<div class="alert alert--none"><b>${L("Sin alertas vigentes", "No active alerts")}</b><p>${L("La última corrida no prevé condiciones peligrosas para hoy ni los próximos días.", "The latest run does not foresee hazardous conditions for today or the coming days.")}</p></div>`; return; }
    box.innerHTML = days.map((d) => {
      const list = M.alerts.filter((a) => a.day === d);
      return `<div class="alert-day"><h3 class="alert-day__h">${cap(relDay(d, today))} <span>${dayName(d)}</span></h3>
        ${list.map((a) => {
          const [lvl, cls] = LEVEL()[a.level];
          const dec = ["mm", "km/h"].includes(a.unit) || ["uv", "humidex"].includes(a.key) ? 0 : 1;
          const muni = a.municipios.slice(0, 8).map((h) => `<li><b>${esc(h.name)}</b> ${r1(h.value, dec)} ${esc(a.unit)}${h.hours ? ` <small>${esc(hoursOf(h))}</small>` : ""}</li>`).join("");
          const more = a.municipios.length > 8 ? `<li class="muted">${L(`y ${a.municipios.length - 8} más`, `and ${a.municipios.length - 8} more`)}</li>` : "";
          return `<article class="alert ${cls}">
            <header><span class="alert__lvl">${lvl}</span><h4>${esc(alertTitle(a))}</h4></header>
            <ul class="alert__mun">${muni}${more}</ul>
            <p class="alert__advice">${esc(alertAdvice(a))}</p></article>`;
        }).join("")}</div>`;
    }).join("");
  }

  function tomorrowIdx(D) {
    const nowDate = todayReal() <= D.times[D.times.length - 1].slice(0, 10) ? todayReal() : D.now.slice(0, 10);
    const t = new Date(nowDate + "T12:00"); t.setDate(t.getDate() + 1);
    const tom = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
    return { tom, idx: D.times.map((s, i) => (s.startsWith(tom) ? i : -1)).filter((i) => i >= 0) };
  }
  function panelHeat() {
    const D = M.mun, { tom, idx } = tomorrowIdx(D);
    const hrs = idx.filter((i) => { const h = parseT(D.times[i]).h; return h >= 6 && h <= 20; });
    const rows = D.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map((m) =>
      `<tr><th>${esc(m.name)}</th>${hrs.map((i) => { const v = m.series.heat_index[i]; const c = catOf("heat_index", Math.round(v)); return `<td style="background:${c[2]};color:${textOn(c[2])}" title="${esc(m.name)}, ${hourTxt(parseT(D.times[i]).h)}: ${r1(v, 1)} °C (${c[1]})">${Math.round(v)}</td>`; }).join("")}</tr>`).join("");
    const all = D.municipios.flatMap((m) => hrs.map((i) => [m.series.heat_index[i], m.name, parseT(D.times[i]).h]));
    const top = all.sort((a, b) => b[0] - a[0])[0];
    const cl = catOf("heat_index", top[0])[1].toLowerCase();
    return `<h3>${L("Índice de calor hora por hora", "Hourly heat index")} · ${dayName(tom)}</h3>
      <p class="ai-inline"><span class="ai-note__tag">${L("Explicación automática", "Automatic explanation")}</span> ${L(`Mañana la sensación térmica más alta será de ${r1(top[0], 0)} °C en ${esc(top[1])} hacia las ${hourTxt(top[2])} (${cl}). Las horas de más riesgo van de las 10 de la mañana a las 4 de la tarde.`, `Tomorrow the highest heat index will be ${r1(top[0], 0)} °C in ${esc(top[1])} around ${hourTxt(top[2])} (${cl}). The riskiest hours run from 10 a.m. to 4 p.m.`)}</p>
      <div class="table-wrap"><table class="heat"><thead><tr><th>${L("Municipio", "Municipality")}</th>${hrs.map((i) => `<th>${hourTxt(parseT(D.times[i]).h).replace(":00", "")}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>
      ${catLegend("heat_index")}
      <details class="howto"><summary>${L("¿Cómo se calcula?", "How is it calculated?")}</summary><p>${method("heat_index")}</p></details>`;
  }
  function uvAdvice(uv) {
    const u = Math.round(uv);
    if (u <= 2) return L("Índice bajo (0–2): no se necesita protección; puede estar al aire libre sin riesgo.", "Low index (0–2): no protection needed; you can stay outdoors safely.");
    if (u <= 7) return L("Índice moderado o alto (3–7): se necesita protección. Busque sombra al mediodía y use camisa, sombrero y protector solar.", "Moderate or high index (3–7): protection needed. Seek shade around midday and wear a shirt, hat and sunscreen.");
    return L("Índice muy alto o extremo (8 o más): se necesita protección extra. Evite salir entre las 10 a. m. y las 3 p. m., busque sombra y use camisa, sombrero, gafas y protector solar FPS 30 o más.", "Very high or extreme index (8 or more): extra protection needed. Avoid being outside between 10 a.m. and 3 p.m., seek shade and wear a shirt, hat, sunglasses and SPF 30+ sunscreen.");
  }
  function panelUV() {
    const D = M.mun, { tom, idx } = tomorrowIdx(D);
    const MED = { I: 200, II: 250, III: 300, IV: 450, V: 600, VI: 1000 };
    const rows = D.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map((m) => {
      const vals = idx.map((i) => m.series.uv[i]); const uv = Math.max(...vals); const h = parseT(D.times[idx[vals.indexOf(uv)]]).h;
      const mins = Object.values(MED).map((med) => (uv > 0.05 ? Math.min(Math.round(med / (uv * 0.025 * 60)), 240) : 240));
      return `<tr><th>${esc(m.name)}</th><td>${chip("uv", uv, 0)}</td><td>${hourTxt(h)}</td>${mins.map((t) => `<td class="num">${t >= 240 ? "+240" : t} min</td>`).join("")}</tr>`;
    }).join("");
    const maxUV = Math.max(...D.municipios.flatMap((m) => idx.map((i) => m.series.uv[i])));
    const cu = catOf("uv", maxUV)[1].toLowerCase();
    return `<h3>${L("Índice UV y tiempo máximo de exposición al sol", "UV index and maximum sun exposure time")} · ${dayName(tom)}</h3>
      <p class="ai-inline"><span class="ai-note__tag">${L("Explicación automática", "Automatic explanation")}</span> ${L(`Mañana el índice UV llegará a ${r1(maxUV, 0)} (${cu}). La tabla muestra cuántos minutos puede estar al sol, sin protección, cada tipo de piel antes de quemarse, a la hora de mayor radiación.`, `Tomorrow the UV index will reach ${r1(maxUV, 0)} (${cu}). The table shows how many minutes each skin type can stay in the sun without protection before burning, at the hour of peak radiation.`)}</p>
      <p class="ai-inline"><span class="ai-note__tag">${L("Recomendación OMS", "WHO recommendation")}</span> ${uvAdvice(maxUV)}</p>
      <div class="table-wrap"><table class="ixt"><thead><tr><th>${L("Municipio", "Municipality")}</th><th>${L("UV máx.", "Max UV")}</th><th>${L("Hora", "Hour")}</th><th>${L("Piel I<br><small>muy clara</small>", "Skin I<br><small>very fair</small>")}</th><th>II<br><small>${L("clara", "fair")}</small></th><th>III<br><small>${L("morena clara", "light brown")}</small></th><th>IV<br><small>${L("morena", "brown")}</small></th><th>V<br><small>${L("oscura", "dark brown")}</small></th><th>VI<br><small>${L("muy oscura", "very dark")}</small></th></tr></thead><tbody>${rows}</tbody></table></div>
      ${catLegend("uv")}
      <details class="howto"><summary>${L("¿Cómo se calcula?", "How is it calculated?")}</summary><p>${method("uv")}</p><p>${EN() ? METHOD_EN.uv_time.replace("300 J/m² for skin type III", "200, 250, 300, 450, 600 and 1000 J/m² for skin types I to VI") : METHOD.uv_time.replace("300 J/m² para el fototipo III", "200, 250, 300, 450, 600 y 1000 J/m² para los fototipos I a VI")}</p></details>`;
  }
  function panelComfort() {
    const D = M.mun, { tom, idx } = tomorrowIdx(D);
    const rows = D.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map((m) => {
      const hx = idx.map((i) => m.series.humidex[i]), th = idx.map((i) => m.series.thom[i]);
      const hmax = Math.max(...hx), tmax = Math.max(...th), h = parseT(D.times[idx[hx.indexOf(hmax)]]).h;
      return `<tr><th>${esc(m.name)}</th><td>${chip("humidex", hmax, 0)}</td><td>${catOf("humidex", shown(hmax, 0))[1]}</td><td>${chip("thom", tmax, 1)}</td><td>${catOf("thom", shown(tmax, 1))[1]}</td><td>${hourTxt(h)}</td></tr>`;
    }).join("");
    return `<h3>${L("Humidex y disconfort térmico de Thom", "Humidex and Thom discomfort index")} · ${dayName(tom)}</h3>
      <p class="ai-inline"><span class="ai-note__tag">${L("Explicación automática", "Automatic explanation")}</span> ${L("Ambos índices combinan calor y humedad para estimar cuánto le cuesta al cuerpo refrescarse. Valores en naranja o rojo indican que la mayoría de las personas sentirá malestar en las horas centrales del día.", "Both indices combine heat and humidity to estimate how hard it is for the body to cool down. Orange or red values mean most people will feel discomfort in the middle hours of the day.")}</p>
      <div class="table-wrap"><table class="ixt"><thead><tr><th>${L("Municipio", "Municipality")}</th><th>${L("Humidex máx.", "Max humidex")}</th><th>${L("Nivel", "Level")}</th><th>${L("Thom máx. (°C)", "Max Thom (°C)")}</th><th>${L("Nivel", "Level")}</th><th>${L("Hora pico", "Peak hour")}</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="cat-legends">${catLegend("humidex")}${catLegend("thom")}</div>
      <details class="howto"><summary>${L("¿Cómo se calcula?", "How is it calculated?")}</summary><p>${method("humidex")}</p><p>${method("thom")}</p></details>`;
  }
  function panelFWI() {
    const D = M.mun;
    const today = todayReal();
    let days = [...new Set(D.municipios.flatMap((m) => Object.keys(m.fwi)))].sort();
    days = (days.filter((d) => d >= today).length ? days.filter((d) => d >= today) : days).slice(0, 3);
    const rows = D.municipios.slice().sort((a, b) => a.name.localeCompare(b.name, "es")).map((m) =>
      `<tr><th>${esc(m.name)}</th>${days.map((d) => `<td>${m.fwi[d] ? chip("fwi", m.fwi[d].fwi, 1) : "--"}</td>`).join("")}<td class="num">${r1(m.fwi[days[0]]?.ffmc, 0)}</td><td class="num">${r1(m.fwi[days[0]]?.dmc, 0)}</td><td class="num">${r1(m.fwi[days[0]]?.dc, 0)}</td></tr>`).join("");
    return `<h3>${L("Índice Meteorológico de Incendios (FWI)", "Fire Weather Index (FWI)")}</h3>
      <p class="ai-inline"><span class="ai-note__tag">${L("Explicación automática", "Automatic explanation")}</span> ${esc((EN() && M.summariesEn ? M.summariesEn.fwi : M.summaries.fwi) || "")}</p>
      <div class="table-wrap"><table class="ixt"><thead><tr><th>${L("Municipio", "Municipality")}</th>${days.map((d) => `<th>${cap(relDay(d, today))}</th>`).join("")}<th>FFMC</th><th>DMC</th><th>DC</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${catLegend("fwi")}
      <details class="howto"><summary>${L("¿Cómo se calcula?", "How is it calculated?")}</summary><p>${method("fwi")}</p>
      <p>${L("FFMC: humedad del combustible fino (hojarasca). DMC: humedad de la capa orgánica intermedia. DC: sequía profunda del suelo. Con ellos se calculan el ISI (propagación) y el BUI (combustible disponible), que se combinan en el FWI.", "FFMC: fine fuel moisture (litter). DMC: moisture of the intermediate organic layer. DC: deep soil drought. From them the ISI (spread) and BUI (available fuel) are computed and combined into the FWI.")}</p></details>`;
  }
  function catLegend(key) {
    return `<ul class="mx-cats mx-cats--row">${CATS[key].map((c) => `<li><i style="background:${c[2]}"></i>${T(c[1])}</li>`).join("")}</ul>`;
  }
  const PANELS = { heat: panelHeat, uv: panelUV, comfort: panelComfort, fwi: panelFWI };
  let tabNow = "heat";
  function setupTabs() {
    const tabs = [...document.querySelectorAll(".ix-tabs button")];
    const show = (k) => { tabNow = k;
      tabs.forEach((b) => { const on = b.dataset.tab === k; b.classList.toggle("is-active", on); b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
      $("#ixPanel").innerHTML = PANELS[k]();
    };
    tabs.forEach((b, i) => {
      b.addEventListener("click", () => show(b.dataset.tab));
      b.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const n = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); show(n.dataset.tab);
      });
    });
    show("heat");
    M.showTab = () => show(tabNow);
  }

  /* =========================================================
     4. CIENCIA Y ACADEMIA
     ========================================================= */
  async function renderAcademia() {
    const box = $("#academiaList");
    try {
      const A = await getJSON("data/academia.json");
      // Artículos marcados en la hoja del formulario ("Artículo de la semana") + los cargados a mano
      const F = await getJSON("data/semana.json").catch(() => ({ items: [] }));
      const todos = [...(F.items || []), ...(A.destacado ? [A.destacado] : []), ...(A.anteriores || [])]
        .map((a, i) => ({ a, i }))
        .sort((x, y) => String(y.a.inicio || "").localeCompare(String(x.a.inicio || "")) || x.i - y.i)
        .map((x) => x.a);
      const f = todos[0], prev = todos.slice(1, 9);
      const week = (a) => esc((GI.ui === "en" && a.semana_en) || a.semana || "");
      const href = (u) => (/^https?:\/\//i.test(u || "") ? esc(u) : "");
      const card = (a, big) => {
        const u = href(a.url);
        const meta = [a.autores ? esc(a.autores) : "", a.revista ? `<em>${esc(a.revista)}</em>${a.anio && !String(a.revista).includes(String(a.anio)) ? `, ${esc(a.anio)}` : ""}` : (a.anio ? esc(a.anio) : "")].filter(Boolean).join(" · ");
        return `<article class="paper${big ? " paper--featured" : ""}">
          ${big ? `<span class="paper__week">${L("Artículo de la semana", "Article of the week")} · ${week(a)}</span>` : `<span class="paper__week">${week(a)}</span>`}
          <h3>${u ? `<a href="${u}" target="_blank" rel="noopener">${esc(a.titulo)}</a>` : esc(a.titulo)}</h3>
          ${meta ? `<p class="paper__meta">${meta}</p>` : ""}
          ${a.resumen ? `<p>${esc(a.resumen)}</p>` : ""}
          ${a.temas?.length ? `<ul class="tags">${a.temas.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
        </article>`;
      };
      box.innerHTML = (f ? card(f, true) : "") +
        `<div class="paper-side">
          ${prev.map((a) => card(a, false)).join("") || `<p class="muted">${L("Aquí aparecerán los artículos de las semanas anteriores.", "Articles from previous weeks will appear here.")}</p>`}
          ${A.proximos_temas?.length ? `<div class="paper paper--next"><h4>${L("Próximos temas", "Upcoming topics")}</h4><ul>${A.proximos_temas.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>` : ""}
        </div>`;
    } catch (e) {
      box.innerHTML = `<p class="muted">${L("No se pudieron cargar los artículos", "The articles could not be loaded")} (${esc(e.message)}).</p>`;
    }
  }

  /* =========================================================
     Inicio
     ========================================================= */
  async function boot() {
    await GI.ready;
    chartTheme();
    renderAcademia();
    try {
      const [meta, summaries, mun, alerts, elevImg] = await Promise.all([
        getJSON(BASE + "meta.json"), getJSON(BASE + "resumenes.json"),
        getJSON(BASE + "municipios.json"), getJSON(BASE + "alertas.json"), getPNG(BASE + "fields/elev.png"),
      ]);
      M.meta = meta; M.summaries = summaries; M.mun = mun; M.alerts = alerts.alertas;
      M.summariesEn = await getJSON(BASE + "resumenes_en.json").catch(() => null);
      M.vars = Object.fromEntries(meta.variables.map((v) => [v.key, v]));
      const g = meta.grid, cells = [];
      for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
        if (elevImg.px[((g.ny - 1 - j) * g.nx + i) * 4] !== 255) cells.push(j * g.nx + i);
      }
      M.cells = Uint32Array.from(cells);
      M.fields.set("elev", unstack(elevImg, 1));
      M.lookup = new Int32Array(g.nx * g.ny).fill(-1);
      M.cells.forEach((c, k) => (M.lookup[c] = k));
      // paso inicial = la hora actual en Colombia
      const now = bogotaNowIso();
      let ns = 0; meta.times.forEach((t, i) => { if (t <= now) ns = i; });
      M.nowStep = ns; M.step = ns; M.hourStep = ns;

      runInfo();

      await Promise.all([ensureField("wind"), ensureField("wind_dir")]);
      const Q0 = new URLSearchParams(location.search).get("mun");
      if (Q0 && mun.municipios.some((m) => m.id === Q0)) munSel = Q0;
      setupMunicipios();
      renderMunicipio();
      renderAlerts();
      setupTabs();
      // enlaces directos: ?var=wind&mun=uribia&vista=3d
      const Q = new URLSearchParams(location.search);
      if (Q.get("var") && M.vars[Q.get("var")] && SHORT[Q.get("var")]) M.varKey = Q.get("var");
      if (Q.get("mun") && M.mun.municipios.some((m) => m.id === Q.get("mun"))) M.panelMun = Q.get("mun");
      initHeroUI();
      await selectVar(M.varKey);
      await initHero();
      draw();
      if (Q.get("vista") === "3d" && M.map.has3D) $("#t3d").click();
      Wind.setStep(M.step); Wind.kick();
      M.map.setTheme?.(GI.theme);
    } catch (e) {
      console.error(e);
      $("#runInfo").textContent = `No se encontraron los resultados del modelo (${e.message}). Ejecute pipeline/run.py para generarlos.`;
    }
  }
  function runInfo() {
    const meta = M.meta; if (!meta) return;
    const gen = new Date(meta.generated);
    const multi = /multimodelo/i.test(meta.model || "");
    const src = multi ? L("media de 4 modelos (ECMWF, ICON, ARPEGE, GEM)", "mean of 4 models (ECMWF, ICON, ARPEGE, GEM)") : /GFS/.test(meta.model || "") ? "GFS/NOAA" : (meta.model || "");
    $("#runInfo").innerHTML = `${L("Corrida del", "Model run")} <b>${gen.toLocaleString(GI.loc, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</b> · ${meta.grid.cells.toLocaleString(GI.loc)} ${L("celdas de 1 km", "1 km cells")} · ${esc(src)}`;
    $("#runInfo").title = meta.model || "";
  }
  function chartTheme() {
    if (!window.Chart) return;
    Chart.defaults.font.family = cssv("--font"); Chart.defaults.color = cssv("--muted"); Chart.defaults.borderColor = cssv("--line");
  }
  // Volver a dibujar todo lo que tiene texto cuando cambia el idioma
  GI.on(() => {
    if (!M.meta) { renderAcademia(); return; }
    runInfo(); railHTML(); renderVarText(); renderLegend(); renderTicks(); updateTimeLabel(); renderPanel();
    Labels.texts?.(); Labels.values?.(); refreshProbe();
    renderMunicipio(); renderAlerts(); M.showTab?.(); renderAcademia();
  });
  // Cambiar colores de mapa y gráficas con el tema
  GI.onTheme((t) => {
    chartTheme();
    if (M.mun) renderMunicipio();
    M.map?.setTheme?.(t);
  });
  document.addEventListener("DOMContentLoaded", boot);
})();
