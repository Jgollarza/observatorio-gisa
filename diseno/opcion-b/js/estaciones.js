/* =========================================================
   Opción B · estaciones de consulta, mapa de estaciones,
   tendencia semanal, calidad del aire y publicaciones.
   Adaptado de js/app.js y js/map.js (misma lógica y fuentes:
   Open-Meteo y Open-Meteo Air Quality/CAMS, con copia de
   respaldo en data/snapshot.json si la conexión está bloqueada).
   ========================================================= */

const API_WX = "https://api.open-meteo.com/v1/forecast";
const API_AQ = "https://air-quality-api.open-meteo.com/v1/air-quality";
const TZ = "America/Bogota";

const state = { selected: "riohacha", tempChart: null, aqChart: null, pubTag: "all" };

/* ---------- Utilidades ---------- */
const $ = (sel) => document.querySelector(sel);
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const fmt = (v, d = 0) => (v === null || v === undefined || Number.isNaN(v) ? "--" : Number(v).toFixed(d).replace(".", ","));
const DIRS16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"];
const dirName = (deg) => DIRS16[Math.round(((deg % 360) / 22.5)) % 16];

// Código WMO → [descripción, ícono de día, ícono de noche] (Meteocons en assets/icons)
const WMO = {
  0: ["Despejado", "clear-day", "clear-night"],
  1: ["Mayormente despejado", "partly-cloudy-day", "partly-cloudy-night"],
  2: ["Parcialmente nublado", "partly-cloudy-day", "partly-cloudy-night"],
  3: ["Nublado", "overcast-day", "overcast"],
  45: ["Niebla", "fog", "fog"], 48: ["Niebla con escarcha", "fog", "fog"],
  51: ["Llovizna ligera", "drizzle", "drizzle"], 53: ["Llovizna", "drizzle", "drizzle"], 55: ["Llovizna intensa", "drizzle", "drizzle"],
  61: ["Lluvia ligera", "rain", "rain"], 63: ["Lluvia", "rain", "rain"], 65: ["Lluvia fuerte", "rain", "rain"],
  80: ["Chubascos ligeros", "rain", "rain"], 81: ["Chubascos", "rain", "rain"], 82: ["Chubascos fuertes", "thunderstorms-rain", "thunderstorms-rain"],
  95: ["Tormenta eléctrica", "thunderstorms-day-rain", "thunderstorms-rain"],
  96: ["Tormenta con granizo", "hail", "hail"], 99: ["Tormenta con granizo", "hail", "hail"],
};
const ICONS = "assets/icons/";
const wmo = (c, isDay = 1) => {
  const w = WMO[c];
  if (!w) return ["Sin dato", ICONS + "thermometer.svg"];
  return [w[0], ICONS + (isDay ? w[1] : w[2]) + ".svg"];
};

/* ---------- Datos en vivo con copia de respaldo ---------- */
window.__apiCache = {};
let snapshotPromise = null;
function loadSnapshot() {
  if (!snapshotPromise) snapshotPromise = fetch("data/snapshot.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return snapshotPromise;
}
function showSnapshotNotice(takenAt) {
  if (document.getElementById("snapshotNotice")) return;
  const d = takenAt ? new Date(takenAt).toLocaleString("es-CO", { dateStyle: "long", timeStyle: "short" }) : "";
  const el = document.createElement("div");
  el.id = "snapshotNotice";
  el.className = "snapshot-notice";
  el.setAttribute("role", "status");
  el.innerHTML = `<b>Vista previa.</b> Datos reales capturados el ${d}. En el sitio publicado se actualizan en vivo cada 15 minutos. <button type="button" aria-label="Cerrar aviso">Cerrar</button>`;
  el.querySelector("button").addEventListener("click", () => el.remove());
  document.body.appendChild(el);
}
async function getJSON(url) {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    window.__apiCache[url] = data;
    return data;
  } catch (err) {
    const snap = await loadSnapshot();
    if (snap && snap.responses && snap.responses[url]) {
      showSnapshotNotice(snap.takenAt);
      return snap.responses[url];
    }
    throw err;
  }
}

// Clasificación según Res. 2254/2017 (24 h) y guía OMS 2021 (24 h)
function classifyPM(value, kind) {
  const lim = kind === "pm10" ? { who: 45, col: 75 } : { who: 15, col: 37 };
  if (value == null) return ["", "Sin dato"];
  if (value <= lim.who) return ["good", "Dentro de la guía OMS"];
  if (value <= lim.col) return ["moderate", "Sobre la guía OMS, dentro de la norma nacional"];
  return ["bad", "Sobre la norma colombiana"];
}

/* ---------- Estaciones: condiciones actuales ---------- */
async function loadCurrentAll() {
  const lat = STATIONS.map((s) => s.lat).join(",");
  const lon = STATIONS.map((s) => s.lon).join(",");
  const wxUrl = `${API_WX}?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code,is_day,wind_speed_10m,wind_direction_10m,precipitation,surface_pressure&wind_speed_unit=ms&timezone=${TZ}`;
  const aqUrl = `${API_AQ}?latitude=${lat}&longitude=${lon}&current=pm10,pm2_5&timezone=${TZ}`;
  const box = $("#stationList");
  try {
    const [wx, aq] = await Promise.all([getJSON(wxUrl), getJSON(aqUrl).catch(() => null)]);
    const wxArr = Array.isArray(wx) ? wx : [wx];
    const aqArr = aq ? (Array.isArray(aq) ? aq : [aq]) : [];
    const typeLabel = { uni: "Sede", met: "Meteorológico", air: "Calidad del aire" };
    let stamp = null;
    box.innerHTML = `<ul class="st-list">${STATIONS.map((s, i) => {
      const c = wxArr[i]?.current || {};
      const a = aqArr[i]?.current || {};
      s.now = { ...c, pm10: a.pm10, pm2_5: a.pm2_5 };
      if (c.time) stamp = c.time;
      const [desc, icon] = wmo(c.weather_code, c.is_day);
      return `<li><button type="button" class="st${s.id === state.selected ? " is-active" : ""}" data-id="${s.id}" aria-pressed="${s.id === state.selected}">
          <span class="st__name"><b>${s.name}</b><small>${s.zone} · <i class="pin pin--${s.type}"></i>${typeLabel[s.type]}</small></span>
          <img class="st__icon" src="${icon}" alt="" width="40" height="40">
          <span class="st__temp">${fmt(c.temperature_2m, 1)}<small>°C</small></span>
          <span class="st__meta">
            <span>${desc}</span>
            <span>HR <b>${fmt(c.relative_humidity_2m)} %</b> · Viento <b>${fmt(c.wind_speed_10m, 1)} m/s ${c.wind_direction_10m != null ? dirName(c.wind_direction_10m) : ""}</b></span>
            <span>PM10 <b>${fmt(a.pm10)}</b> · PM2.5 <b>${fmt(a.pm2_5)}</b> µg/m³</span>
          </span>
        </button></li>`;
    }).join("")}</ul>
    ${stamp ? `<p class="src">Observación modelada para las ${new Date(stamp).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" })} · se actualiza cada 15 minutos.</p>` : ""}`;
    box.querySelectorAll(".st").forEach((b) => b.addEventListener("click", () => selectStation(b.dataset.id, true)));
    window.fx?.stagger("#stationList .st");
    window.updateMap?.();
  } catch (err) {
    box.innerHTML = `<div class="error-box">No fue posible cargar los datos en este momento (${err.message}). Intente recargar la página.</div>`;
  }
}

/* ---------- Estación seleccionada ---------- */
function selectStation(id, scroll = false) {
  state.selected = id;
  document.querySelectorAll(".st").forEach((c) => { const on = c.dataset.id === id; c.classList.toggle("is-active", on); c.setAttribute("aria-pressed", on); });
  $("#stationSelect").value = id;
  loadStationDetail();
  // Si el modelo de 1 km tiene ese municipio, se abre su pronóstico horario; si no, la tendencia semanal
  const opened = window.selectMunicipio?.(id, scroll);
  if (scroll && !opened) document.getElementById("pronostico").scrollIntoView({ behavior: "smooth" });
}

async function loadStationDetail() {
  const s = STATIONS.find((x) => x.id === state.selected);
  $("#aqStationName").textContent = s.name;
  const wxUrl = `${API_WX}?latitude=${s.lat}&longitude=${s.lon}` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,wind_direction_10m_dominant` +
    `&hourly=wind_speed_10m,wind_direction_10m&past_days=7&forecast_days=7&wind_speed_unit=ms&timezone=${TZ}`;
  const aqUrl = `${API_AQ}?latitude=${s.lat}&longitude=${s.lon}&hourly=pm10,pm2_5,dust&current=pm10,pm2_5,dust&past_days=7&forecast_days=3&timezone=${TZ}`;
  try {
    const wx = await getJSON(wxUrl);
    renderDaily(wx.daily);
    window.fx ? window.fx.whenVisible($("#tempChart"), () => renderTempChart(wx.daily)) : renderTempChart(wx.daily);
    const now = Date.now(), sp = [], dr = [];
    wx.hourly.time.forEach((t, i) => { if (new Date(t).getTime() <= now) { sp.push(wx.hourly.wind_speed_10m[i]); dr.push(wx.hourly.wind_direction_10m[i]); } });
    renderWindRose(sp.slice(-168), dr.slice(-168));
  } catch (err) {
    $("#dailyStrip").innerHTML = `<div class="error-box">No se pudo cargar el pronóstico (${err.message}).</div>`;
  }
  try {
    const aq = await getJSON(aqUrl);
    renderAQNow(aq.current);
    window.fx ? window.fx.whenVisible($("#aqChart"), () => renderAQChart(aq.hourly)) : renderAQChart(aq.hourly);
  } catch (err) {
    $("#aqNow").innerHTML = `<div class="error-box">No se pudo cargar la calidad del aire (${err.message}).</div>`;
  }
}

function renderDaily(d) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  $("#dailyStrip").innerHTML = d.time.map((t, i) => {
    const date = new Date(t + "T12:00:00");
    const cls = t < today ? "is-past" : t === today ? "is-today" : "";
    const [desc, icon] = wmo(d.weather_code[i]);
    const name = t === today ? "Hoy" : date.toLocaleDateString("es-CO", { weekday: "short", day: "numeric" });
    return `<div class="day ${cls}" title="${desc}">
      <div class="day__name">${name}</div>
      <img class="day__icon" src="${icon}" alt="${desc}" loading="lazy" width="36" height="36">
      <div class="day__t"><b>${fmt(d.temperature_2m_max[i])}°</b> <span>${fmt(d.temperature_2m_min[i])}°</span></div>
      <div class="day__rain">${d.precipitation_sum[i] > 0 ? fmt(d.precipitation_sum[i], 1) + " mm" : "&nbsp;"}</div>
    </div>`;
  }).join("");
  const todayEl = $("#dailyStrip .is-today");
  if (todayEl) $("#dailyStrip").scrollLeft = todayEl.offsetLeft - 120;
}

function chartDefaults() {
  // Gráficas dibujadas completas desde el inicio (nunca a medio animar)
  Chart.defaults.animation = false;
  Chart.defaults.font.family = css("--sans");
  Chart.defaults.font.size = 11;
  Chart.defaults.color = css("--muted");
  Chart.defaults.borderColor = css("--rule");
  Chart.defaults.plugins.legend.labels.boxWidth = 14;
  Chart.defaults.plugins.legend.labels.boxHeight = 2;
  Chart.defaults.plugins.tooltip.backgroundColor = css("--ink");
  Chart.defaults.plugins.tooltip.titleFont = { family: css("--sans"), weight: "600", size: 12 };
  Chart.defaults.plugins.tooltip.bodyFont = { family: css("--mono"), size: 11 };
  Chart.defaults.plugins.tooltip.cornerRadius = 2;
  Chart.defaults.plugins.tooltip.padding = 8;
}
window.chartDefaults = chartDefaults;

const todayLinePlugin = {
  id: "todayLine",
  afterDraw(chart, _a, opts) {
    if (opts.idx == null || opts.idx < 0) return;
    const x = chart.scales.x.getPixelForValue(opts.idx);
    const { top, bottom } = chart.chartArea;
    const ctx = chart.ctx;
    ctx.save(); ctx.strokeStyle = css("--ink"); ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath();
    ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
    ctx.fillStyle = css("--ink"); ctx.font = `500 10px ${css("--mono")}`; ctx.fillText("HOY", x + 4, top + 10);
    ctx.restore();
  },
};

function renderTempChart(d) {
  chartDefaults();
  const labels = d.time.map((t) => new Date(t + "T12:00:00").toLocaleDateString("es-CO", { day: "numeric", month: "short" }));
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  const todayIdx = d.time.indexOf(today);
  if (state.tempChart) state.tempChart.destroy();
  const anim = window.fx?.progressive(d.time.length, 900);
  state.tempChart = new Chart($("#tempChart"), {
    data: {
      labels,
      datasets: [
        { type: "line", label: "Máxima (°C)", data: d.temperature_2m_max, borderColor: css("--c-warm"), backgroundColor: css("--c-warm"), tension: .3, pointRadius: 2, borderWidth: 1.8, yAxisID: "y" },
        { type: "line", label: "Mínima (°C)", data: d.temperature_2m_min, borderColor: css("--accent"), backgroundColor: css("--accent"), tension: .3, pointRadius: 2, borderWidth: 1.8, yAxisID: "y" },
        { type: "bar", label: "Lluvia (mm)", data: d.precipitation_sum, backgroundColor: css("--c-rain-soft"), borderRadius: 0, yAxisID: "y1" },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
      ...(anim ? { animations: anim } : {}),
      plugins: { legend: { position: "bottom", align: "start" }, todayLine: { idx: todayIdx } },
      scales: {
        y: { title: { display: true, text: "°C" }, grid: { color: css("--rule-soft") }, border: { display: false } },
        y1: { position: "right", beginAtZero: true, suggestedMax: 10, title: { display: true, text: "mm" }, grid: { display: false }, border: { display: false } },
        x: { grid: { display: false }, border: { color: css("--ink") }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
      },
    },
    plugins: [todayLinePlugin],
  });
}

/* ---------- Rosa de vientos (SVG) ---------- */
function renderWindRose(speeds, dirs) {
  const bins = [{ max: 2, label: "< 2" }, { max: 4, label: "2–4" }, { max: 6, label: "4–6" }, { max: 8, label: "6–8" }, { max: Infinity, label: "> 8" }];
  const colors = ["#d6e4ea", "#9fc0cf", "#5f93ab", "#2c6684", "#0c3a52"];
  const counts = Array.from({ length: 16 }, () => bins.map(() => 0));
  let calm = 0, total = 0;
  speeds.forEach((v, i) => {
    if (v == null || dirs[i] == null) return;
    total++;
    if (v < 0.5) { calm++; return; }
    const sector = Math.round((dirs[i] % 360) / 22.5) % 16;
    counts[sector][bins.findIndex((x) => v < x.max)]++;
  });
  if (!total) { $("#windRose").innerHTML = `<p class="muted">Sin datos de viento.</p>`; return; }
  const pct = counts.map((row) => row.map((c) => (c / total) * 100));
  const maxPct = Math.max(...pct.map((r) => r.reduce((a, b) => a + b, 0)), 5);
  const ringStep = maxPct > 30 ? 10 : 5;
  const maxRing = Math.ceil(maxPct / ringStep) * ringStep;
  const C = 170, R = 135;
  const rad = (p) => (p / maxRing) * R;
  const pt = (r, a) => [C + r * Math.sin(a), C - r * Math.cos(a)];
  let svg = `<svg viewBox="0 0 340 340" role="img" aria-label="Rosa de vientos de los últimos 7 días">`;
  for (let r = ringStep; r <= maxRing; r += ringStep) {
    svg += `<circle cx="${C}" cy="${C}" r="${rad(r)}" fill="none" stroke="${css("--rule")}" />`;
    svg += `<text x="${C + 3}" y="${C - rad(r) + 11}" font-size="9" font-family="${css("--mono")}" fill="${css("--muted")}">${r} %</text>`;
  }
  svg += `<line x1="${C}" y1="${C - R}" x2="${C}" y2="${C + R}" stroke="${css("--rule")}"/><line x1="${C - R}" y1="${C}" x2="${C + R}" y2="${C}" stroke="${css("--rule")}"/>`;
  ["N", "E", "S", "O"].forEach((l, i) => {
    const [x, y] = pt(R + 18, (i * Math.PI) / 2);
    svg += `<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="12" font-family="${css("--serif")}" font-weight="600" fill="${css("--ink")}">${l}</text>`;
  });
  const half = (Math.PI / 16) * 0.82;
  pct.forEach((row, s) => {
    const a = (s * Math.PI) / 8;
    let acc = 0;
    row.forEach((p, b) => {
      if (!p) return;
      const r0 = rad(acc), r1 = rad(acc + p);
      acc += p;
      const [x1, y1] = pt(r0, a - half), [x2, y2] = pt(r1, a - half), [x3, y3] = pt(r1, a + half), [x4, y4] = pt(r0, a + half);
      svg += `<path d="M${x1},${y1} L${x2},${y2} A${r1},${r1} 0 0 1 ${x3},${y3} L${x4},${y4} A${r0},${r0} 0 0 0 ${x1},${y1}Z" fill="${colors[b]}" stroke="${css("--paper")}" stroke-width=".8"><title>${DIRS16[s]} · ${bins[b].label} m/s: ${p.toFixed(1).replace(".", ",")} %</title></path>`;
    });
  });
  svg += `</svg>`;
  const sums = pct.map((r) => r.reduce((a, b) => a + b, 0));
  const dom = sums.indexOf(Math.max(...sums));
  const legend = bins.map((b, i) => `<span><i style="background:${colors[i]}"></i>${b.label}</span>`).join("");
  $("#windRose").innerHTML = svg +
    `<div class="windrose__legend"><em>m/s</em>${legend}</div>
     <p class="windrose__note">Dirección dominante: <b>${DIRS16[dom]}</b> · Calmas (&lt; 0,5 m/s): ${((calm / total) * 100).toFixed(1).replace(".", ",")} %</p>`;
}

/* ---------- Calidad del aire ---------- */
function renderAQNow(c) {
  const tiles = [
    { k: "pm10", label: "PM10 actual", v: c.pm10 },
    { k: "pm2_5", label: "PM2.5 actual", v: c.pm2_5 },
  ];
  let html = tiles.map((t) => {
    const [cls, status] = classifyPM(t.v, t.k === "pm10" ? "pm10" : "pm25");
    return `<div class="aq-tile ${cls}">
      <p class="aq-tile__label">${t.label}</p>
      <p class="aq-tile__value">${fmt(t.v)}<small> µg/m³</small></p>
      <p class="aq-tile__status"><i></i>${status}</p>
    </div>`;
  }).join("");
  html += `<div class="aq-tile">
      <p class="aq-tile__label">Polvo mineral (incl. Sahara)</p>
      <p class="aq-tile__value">${fmt(c.dust)}<small> µg/m³</small></p>
      <p class="aq-tile__status muted">Estimación CAMS</p>
    </div>`;
  $("#aqNow").innerHTML = html;
}

function renderAQChart(h) {
  chartDefaults();
  const nowIdx = h.time.findIndex((t) => new Date(t).getTime() > Date.now());
  if (state.aqChart) state.aqChart.destroy();
  const lbl = h.time.map((t) => new Date(t).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric" }));
  const anim = window.fx?.progressive(h.time.length, 1100);
  state.aqChart = new Chart($("#aqChart"), {
    type: "line",
    data: {
      labels: lbl,
      datasets: [
        { label: "PM10", data: h.pm10, borderColor: css("--accent"), backgroundColor: "transparent", pointRadius: 0, borderWidth: 1.8, tension: .25 },
        { label: "PM2.5", data: h.pm2_5, borderColor: css("--c-warm"), backgroundColor: "transparent", pointRadius: 0, borderWidth: 1.8, tension: .25 },
        { label: "Polvo", data: h.dust, borderColor: css("--c-dust"), borderDash: [4, 3], backgroundColor: "transparent", pointRadius: 0, borderWidth: 1.4, tension: .25 },
        { label: "Guía OMS PM10 (24 h)", data: h.time.map(() => 45), borderColor: css("--ink"), borderDash: [1, 3], pointRadius: 0, borderWidth: 1 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
      ...(anim ? { animations: anim } : {}),
      plugins: { legend: { position: "bottom", align: "start" }, todayLine: { idx: nowIdx } },
      scales: {
        x: { ticks: { maxTicksLimit: 8, maxRotation: 0 }, grid: { display: false }, border: { color: css("--ink") } },
        y: { beginAtZero: true, title: { display: true, text: "µg/m³" }, grid: { color: css("--rule-soft") }, border: { display: false } },
      },
    },
    plugins: [todayLinePlugin],
  });
}

/* =========================================================
   MAPA DE ESTACIONES (Leaflet, tema claro)
   ========================================================= */
const MAP_STATE = { map: null, layer: "temp", markers: null, wind: null };
const TEMP_STOPS = [[16, "#4b6fd8"], [20, "#3fa6e0"], [23, "#3cc3a3"], [26, "#9ad04a"], [29, "#f2d43a"], [32, "#f59a2c"], [35, "#e5482d"], [38, "#b4206a"]];
const WIND_STOPS = [[0, "#6271b7"], [2, "#3e8fc4"], [4, "#4bb08f"], [6, "#8cc449"], [8, "#e9c53a"], [10, "#e8822f"], [13, "#d8432f"], [16, "#a3245e"]];
// Índice de calidad del aire (AQI) de la EPA de EE. UU. — colores oficiales AirNow
const AQI_CATS = [
  { max: 50, name: "Buena", color: "#00e400", text: "#0b2a00" },
  { max: 100, name: "Moderada", color: "#ffff00", text: "#2a2a00" },
  { max: 150, name: "Dañina a grupos sensibles", color: "#ff7e00", text: "#2b1400" },
  { max: 200, name: "Dañina", color: "#ff0000", text: "#ffffff" },
  { max: 300, name: "Muy dañina", color: "#8f3f97", text: "#ffffff" },
  { max: Infinity, name: "Peligrosa", color: "#7e0023", text: "#ffffff" },
];
const AQI_BP = {
  pm2_5: [[0, 9.0, 0, 50], [9.1, 35.4, 51, 100], [35.5, 55.4, 101, 150], [55.5, 125.4, 151, 200], [125.5, 225.4, 201, 300], [225.5, 325.4, 301, 500]],
  pm10: [[0, 54, 0, 50], [55, 154, 51, 100], [155, 254, 101, 150], [255, 354, 151, 200], [355, 424, 201, 300], [425, 604, 301, 500]],
};
function toAQI(conc, kind) {
  if (conc == null) return null;
  const c = kind === "pm2_5" ? Math.floor(conc * 10) / 10 : Math.floor(conc);
  const bp = AQI_BP[kind].find(([lo, hi]) => c >= lo && c <= hi) || AQI_BP[kind][AQI_BP[kind].length - 1];
  const [cl, ch, il, ih] = bp;
  return Math.round(((ih - il) / (ch - cl)) * (Math.min(c, ch) - cl) + il);
}
const aqiCat = (aqi) => AQI_CATS.find((c) => aqi <= c.max);
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function rampColor(stops, v) {
  if (v <= stops[0][0]) return stops[0][1];
  if (v >= stops[stops.length - 1][0]) return stops[stops.length - 1][1];
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i][0]) {
      const [v0, c0] = stops[i - 1], [v1, c1] = stops[i], t = (v - v0) / (v1 - v0);
      const a = hexToRgb(c0), b = hexToRgb(c1);
      return `rgb(${a.map((x, k) => Math.round(x + (b[k] - x) * t)).join(",")})`;
    }
  }
}
function textOnColor(color) {
  const m = color.startsWith("#") ? hexToRgb(color) : color.match(/\d+/g).map(Number);
  return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) > 150 ? "#14181b" : "#ffffff";
}
const LAYERS = {
  temp: { label: "Temperatura", unit: "°C", value: (n) => n.temperature_2m, show: (n) => `${fmt(n.temperature_2m, 0)}°`, color: (n) => rampColor(TEMP_STOPS, n.temperature_2m), legend: () => gradientLegend(TEMP_STOPS, "°C") },
  wind: { label: "Viento", unit: "m/s", value: (n) => n.wind_speed_10m, show: (n) => `${fmt(n.wind_speed_10m, 1)}`, color: (n) => rampColor(WIND_STOPS, n.wind_speed_10m), legend: () => gradientLegend(WIND_STOPS, "m/s") },
  pm2_5: { label: "PM2.5 (AQI)", unit: "AQI", value: (n) => toAQI(n.pm2_5, "pm2_5"), show: (n) => `${toAQI(n.pm2_5, "pm2_5") ?? "--"}`, color: (n) => (n.pm2_5 == null ? "#8a9aa5" : aqiCat(toAQI(n.pm2_5, "pm2_5")).color), legend: () => aqiLegend() },
  pm10: { label: "PM10 (AQI)", unit: "AQI", value: (n) => toAQI(n.pm10, "pm10"), show: (n) => `${toAQI(n.pm10, "pm10") ?? "--"}`, color: (n) => (n.pm10 == null ? "#8a9aa5" : aqiCat(toAQI(n.pm10, "pm10")).color), legend: () => aqiLegend() },
};
function gradientLegend(stops, unit) {
  const min = stops[0][0], max = stops[stops.length - 1][0];
  const grad = stops.map(([v, c]) => `${c} ${((v - min) / (max - min)) * 100}%`).join(",");
  return `<div class="wx-legend__bar" style="background:linear-gradient(90deg,${grad})"></div>
    <div class="wx-legend__ticks">${stops.filter((_s, i) => i % 2 === 0 || i === stops.length - 1).map(([v]) => `<span>${v}</span>`).join("")}<em>${unit}</em></div>`;
}
function aqiLegend() {
  return `<div class="wx-legend__aqi">${AQI_CATS.map((c, i) => {
    const lo = i === 0 ? 0 : AQI_CATS[i - 1].max + 1;
    return `<span style="background:${c.color};color:${c.text}" title="${c.name}">${lo}${c.max === Infinity ? "+" : "–" + c.max}</span>`;
  }).join("")}</div><div class="wx-legend__note">Índice de calidad del aire (escala EPA de EE. UU.)</div>`;
}

function initMap() {
  const el = document.getElementById("map");
  const map = L.map(el, { scrollWheelZoom: false, zoomControl: false }).setView([11.35, -72.55], 8);
  MAP_STATE.map = map;
  MAP_STATE.markers = L.layerGroup();
  L.control.zoom({ position: "bottomright" }).addTo(map);
  // Mapa base propio (se ve aunque las teselas externas no carguen)
  fetch("assets/geo/region.geojson").then((r) => r.json()).then((geo) => {
    L.geoJSON(geo, { interactive: false, style: (f) => ({ color: "#b9ad97", weight: .8, fillColor: f.properties.name === "Colombia" ? "#ebe3d3" : "#e4dccb", fillOpacity: 1 }) }).addTo(map).bringToBack();
  }).catch(() => {});
  const ESRI = "https://services.arcgisonline.com/ArcGIS/rest/services/";
  const esri = (path, attr, opt = {}) => L.tileLayer(`${ESRI}${path}/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16, attribution: attr, ...opt });
  const ATTR = "Mapa base © Esri, HERE, Garmin, © OpenStreetMap";
  const bases = {
    "Claro": L.layerGroup([esri("Canvas/World_Light_Gray_Base", ATTR), esri("Canvas/World_Light_Gray_Reference", "")]),
    "Relieve": L.layerGroup([esri("World_Shaded_Relief", "Relieve © Esri", { maxZoom: 13 }), esri("Canvas/World_Light_Gray_Reference", "")]),
    "Satélite": L.layerGroup([
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 18, attribution: "Imágenes © Esri, Maxar, Earthstar Geographics" }),
      esri("Reference/World_Boundaries_and_Places", ""),
    ]),
  };
  bases["Claro"].addTo(map);
  L.control.layers(bases, null, { position: "bottomleft" }).addTo(map);

  MAP_EXTRAS.forEach((s) => {
    L.circle([s.lat, s.lon], { radius: s.name.includes("Mina") ? 9000 : 2500, color: "#9b2c1f", weight: 1.2, dashArray: "3 4", fillColor: "#9b2c1f", fillOpacity: .07 })
      .addTo(map).bindPopup(`<div class="wx-pop"><b>${s.name}</b><p>${s.note}</p></div>`);
  });
  MAP_STATE.markers.addTo(map);

  const sw = L.control({ position: "topright" });
  sw.onAdd = () => {
    const div = L.DomUtil.create("div", "wx-switch");
    div.setAttribute("role", "group");
    div.setAttribute("aria-label", "Variable del mapa");
    div.innerHTML = Object.entries(LAYERS).map(([k, l]) => `<button type="button" data-layer="${k}" aria-pressed="${k === MAP_STATE.layer}" class="${k === MAP_STATE.layer ? "is-active" : ""}">${l.label}</button>`).join("");
    L.DomEvent.disableClickPropagation(div);
    div.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      MAP_STATE.layer = b.dataset.layer;
      div.querySelectorAll("button").forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-pressed", x === b); });
      updateMap();
    });
    return div;
  };
  sw.addTo(map);
  const lg = L.control({ position: "topleft" });
  lg.onAdd = () => { const d = L.DomUtil.create("div", "wx-legend"); d.id = "wxLegend"; return d; };
  lg.addTo(map);

  map.on("popupopen", (e) => {
    const a = e.popup.getElement().querySelector("[data-go]");
    if (a) a.addEventListener("click", (ev) => { ev.preventDefault(); map.closePopup(); selectStation(a.dataset.go, true); });
  });
  MAP_STATE.wind = windOverlay(map);
  map.on("zoomend", declutter);
  updateMap();
}

function updateMap() {
  const map = MAP_STATE.map;
  if (!map) return;
  const L_ = LAYERS[MAP_STATE.layer];
  document.getElementById("wxLegend").innerHTML = `<div class="wx-legend__title">${L_.label}</div>${L_.legend()}`;
  MAP_STATE.markers.clearLayers();
  const typeLabel = { uni: "Sede Uniguajira", met: "Punto meteorológico", air: "Zona minera · calidad del aire" };
  STATIONS.forEach((s) => {
    const n = s.now;
    const has = n && L_.value(n) != null;
    const bg = has ? L_.color(n) : "#8a9aa5";
    const fg = textOnColor(bg);
    const arrow = n && n.wind_direction_10m != null ? `<i class="wx-pin__arrow" style="transform:rotate(${(n.wind_direction_10m + 180) % 360}deg)"></i>` : "";
    const html = `<div class="wx-pin wx-pin--${s.type}" style="--pin:${bg};--pin-fg:${fg}"><b>${arrow}${has ? L_.show(n) : "··"}</b><span>${s.name}</span></div>`;
    const icon = L.divIcon({ className: "", html, iconSize: [0, 0], iconAnchor: [0, 0] });
    const [desc, ic] = n ? wmo(n.weather_code, n.is_day) : ["Sin datos", ICONS + "thermometer.svg"];
    const a25 = n ? toAQI(n.pm2_5, "pm2_5") : null, a10 = n ? toAQI(n.pm10, "pm10") : null;
    const worst = Math.max(a25 ?? -1, a10 ?? -1);
    const cat = worst >= 0 ? aqiCat(worst) : null;
    const pop = `<div class="wx-pop">
        <div class="wx-pop__head"><img src="${ic}" alt=""><div><b>${s.name}</b><small>${typeLabel[s.type]}</small></div></div>
        ${n ? `<div class="wx-pop__now"><span class="wx-pop__t">${fmt(n.temperature_2m, 1)} °C</span><span>${desc}</span></div>
        <table class="wx-pop__tbl">
          <tr><th>Humedad</th><td>${fmt(n.relative_humidity_2m)} %</td></tr>
          <tr><th>Viento</th><td>${fmt(n.wind_speed_10m, 1)} m/s ${n.wind_direction_10m != null ? "del " + dirName(n.wind_direction_10m) : ""}</td></tr>
          <tr><th>Presión</th><td>${fmt(n.surface_pressure, 0)} hPa</td></tr>
          <tr><th>PM2.5 / PM10</th><td>${fmt(n.pm2_5)} / ${fmt(n.pm10)} µg/m³</td></tr>
        </table>
        ${cat ? `<div class="wx-pop__aqi" style="background:${cat.color};color:${cat.text}">AQI ${worst} · ${cat.name}</div>` : ""}` : "<p>Cargando datos…</p>"}
        <a href="#pronostico" data-go="${s.id}" class="wx-pop__link">Ver pronóstico horario →</a>
      </div>`;
    L.marker([s.lat, s.lon], { icon, riseOnHover: true, keyboard: true, title: s.name })
      .bindPopup(pop, { maxWidth: 260, className: "wx-popup" }).addTo(MAP_STATE.markers);
  });
  renderMapRanking();
  setTimeout(declutter, 0);
  MAP_STATE.wind?.setField(STATIONS.filter((s) => s.now && s.now.wind_speed_10m != null));
}
window.updateMap = updateMap;

function renderMapRanking() {
  const box = document.getElementById("mapRanking");
  if (!box) return;
  const L_ = LAYERS[MAP_STATE.layer];
  const rows = STATIONS.filter((s) => s.now && L_.value(s.now) != null).sort((a, b) => L_.value(b.now) - L_.value(a.now));
  document.getElementById("mapRankingTitle").textContent = `${L_.label} ahora`;
  box.innerHTML = rows.length ? rows.map((s) => `<li><button type="button" data-id="${s.id}">
      <span class="rk__dot" style="background:${L_.color(s.now)}"></span><span class="rk__name">${s.name}</span>
      <span class="rk__val">${L_.show(s.now)}${MAP_STATE.layer === "wind" ? " m/s" : ""}</span></button></li>`).join("") : `<li class="muted">Cargando…</li>`;
  box.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    const s = STATIONS.find((x) => x.id === b.dataset.id);
    MAP_STATE.map.flyTo([s.lat, s.lon], 10, { duration: .8 });
    MAP_STATE.markers.eachLayer((m) => { if (m.options.title === s.name) setTimeout(() => m.openPopup(), 850); });
  }));
}

/* ---------- Líneas de viento (interpoladas entre estaciones) ---------- */
function windOverlay(map) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pane = map.createPane("windPane");
  pane.style.zIndex = 450;
  pane.style.pointerEvents = "none";
  const canvas = L.DomUtil.create("canvas", "wx-wind", pane);
  const ctx = canvas.getContext("2d");
  let pts = [], parts = [], running = false, w = 0, h = 0;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  function vecAt(lat, lon) {
    let su = 0, sv = 0, sw = 0;
    for (const p of pts) { const d2 = (p.lat - lat) ** 2 + (p.lon - lon) ** 2 + 1e-4; const wgt = 1 / d2; su += p.u * wgt; sv += p.v * wgt; sw += wgt; }
    return sw ? [su / sw, sv / sw] : [0, 0];
  }
  const spawn = () => ({ x: Math.random() * w, y: Math.random() * h, age: Math.floor(Math.random() * 80) });
  function reset() {
    const s = map.getSize(); w = s.x; h = s.y;
    canvas.width = w * dpr; canvas.height = h * dpr;
    canvas.style.width = w + "px"; canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
    parts = Array.from({ length: Math.round((w * h) / 2600) }, spawn);
    ctx.clearRect(0, 0, w, h);
  }
  function frame() {
    if (!running) return;
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = "rgba(0,0,0,.93)"; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    ctx.lineWidth = 1; ctx.strokeStyle = "rgba(20,24,27,.55)";
    const scale = .55 + map.getZoom() * .04;
    ctx.beginPath();
    for (const p of parts) {
      const ll = map.containerPointToLatLng([p.x, p.y]);
      const [u, v] = vecAt(ll.lat, ll.lng);
      const nx = p.x + u * scale, ny = p.y - v * scale;
      ctx.moveTo(p.x, p.y); ctx.lineTo(nx, ny);
      p.x = nx; p.y = ny; p.age++;
      if (p.age > 90 || p.x < 0 || p.x > w || p.y < 0 || p.y > h) Object.assign(p, spawn(), { age: 0 });
    }
    ctx.stroke();
    requestAnimationFrame(frame);
  }
  map.on("movestart zoomstart", () => ctx.clearRect(0, 0, w, h));
  map.on("moveend zoomend resize", reset);
  reset();
  new IntersectionObserver(([en]) => { running = en.isIntersecting && !reduce && pts.length > 0; if (running) requestAnimationFrame(frame); }).observe(map.getContainer());
  return {
    reset,
    setField(stations) {
      pts = stations.map((s) => { const toRad = ((s.now.wind_direction_10m + 180) % 360) * Math.PI / 180; return { lat: s.lat, lon: s.lon, u: Math.sin(toRad) * s.now.wind_speed_10m, v: Math.cos(toRad) * s.now.wind_speed_10m }; });
      if (!running && pts.length && !reduce) { running = true; requestAnimationFrame(frame); }
    },
  };
}

function declutter() {
  const map = MAP_STATE.map; if (!map) return;
  map.getContainer().classList.toggle("zoom-far", map.getZoom() < 8);
  const placed = [], items = [];
  MAP_STATE.markers.eachLayer((m) => items.push(m));
  items.sort((a, b) => b.getLatLng().lat - a.getLatLng().lat);
  for (const m of items) {
    const pin = m.getElement()?.querySelector(".wx-pin"); if (!pin) continue;
    const p = map.latLngToContainerPoint(m.getLatLng());
    let dx = 0, dy = 0;
    const hit = (x, y) => placed.some((q) => Math.abs(q.x - x) < 64 && Math.abs(q.y - y) < 40);
    const tries = [[0, 0], [62, 0], [-62, 0], [62, 30], [-62, 30], [62, -30], [-62, -30], [0, 44]];
    for (const [tx, ty] of tries) { if (!hit(p.x + tx, p.y + ty)) { dx = tx; dy = ty; break; } }
    placed.push({ x: p.x + dx, y: p.y + dy });
    pin.style.marginLeft = dx + "px"; pin.style.marginTop = dy + "px";
    pin.classList.toggle("is-nudged", dx !== 0 || dy !== 0);
  }
}

/* ---------- Publicaciones ---------- */
function renderPubs() {
  $("#pubFilters").innerHTML = Object.entries(PUB_TAGS).map(([k, v]) =>
    `<button type="button" class="chip ${k === state.pubTag ? "is-active" : ""}" aria-pressed="${k === state.pubTag}" data-tag="${k}">${v}</button>`).join("");
  document.querySelectorAll("#pubFilters .chip").forEach((b) => b.addEventListener("click", () => { state.pubTag = b.dataset.tag; renderPubs(); }));
  const list = PUBLICATIONS.filter((p) => state.pubTag === "all" || p.tags.includes(state.pubTag)).sort((a, b) => (b.year || 0) - (a.year || 0));
  $("#pubList").innerHTML = list.map((p) => `
    <li class="pub">
      <span class="pub__year">${p.year || "s. f."}</span>
      <div class="pub__body">
        <p class="pub__title">${p.url ? `<a href="${p.url}" target="_blank" rel="noopener">${p.title}</a>` : p.title}</p>
        <p class="pub__meta">${p.authors} · <em>${p.venue}</em></p>
        <p class="pub__tags">${p.tags.map((t) => `<span>${PUB_TAGS[t]}</span>`).join("")}</p>
      </div>
    </li>`).join("");
}

/* ---------- Inicio ---------- */
document.addEventListener("DOMContentLoaded", () => {
  $("#stationSelect").innerHTML = STATIONS.map((s) => `<option value="${s.id}">${s.name}</option>`).join("");
  $("#stationSelect").value = state.selected;
  $("#stationSelect").addEventListener("change", (e) => selectStation(e.target.value));
  const today = new Date();
  $("#edDate").textContent = today.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).replace(/^\w/, (c) => c.toUpperCase());
  renderPubs();
  initMap();
  loadCurrentAll();
  loadStationDetail();
  setInterval(loadCurrentAll, 15 * 60 * 1000);
});
