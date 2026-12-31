/* =========================================================
   Opción C (Territorio) — copia adaptada de js/app.js
   Observatorio Atmosférico Uniguajira — lógica principal
   Fuente de datos provisional: Open-Meteo (pronóstico) y
   Open-Meteo Air Quality (CAMS). Sin API key.
   Cuando el proyecto tenga sus propias estaciones, se reemplazan
   las funciones fetch* por la API/archivos del proyecto.
   ========================================================= */

const API_WX = "https://api.open-meteo.com/v1/forecast";
const API_AQ = "https://air-quality-api.open-meteo.com/v1/air-quality";
const TZ = "America/Bogota";

const state = { selected: "riohacha", tempChart: null, aqChart: null, pubTag: "all" };

/* ---------- Utilidades ---------- */
const $ = (sel) => document.querySelector(sel);
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
// Idioma (js/idioma.js): GI.L(es, en), GI.T(texto), GI.loc, GI.num
const _GI = () => window.GI || { ui: "es", loc: "es-CO", T: (x) => x, L: (a) => a, num: (v, d) => Number(v).toFixed(d).replace(".", ",") };
const LL = (es, en) => _GI().L(es, en);
const TT = (x) => _GI().T(x);
const fmt = (v, d = 0) => (v === null || v === undefined || Number.isNaN(v) ? "--" : _GI().num(v, d));
const DIRS16 = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSO","SO","OSO","O","ONO","NO","NNO"];
const DIRS16_EN = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
const dirName = (deg) => (_GI().ui === "en" ? DIRS16_EN : DIRS16)[Math.round(((deg % 360) / 22.5)) % 16];

// Código WMO → [descripción, ícono de día, ícono de noche] (íconos animados Meteocons en assets/icons)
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
// Devuelve [descripción, ruta del ícono]
const wmo = (c, isDay = 1) => {
  const w = WMO[c];
  if (!w) return [TT("Sin dato"), ICONS + "thermometer.svg"];
  return [TT(w[0]), ICONS + (isDay ? w[1] : w[2]) + ".svg"];
};

// Respuestas recibidas en esta sesión (sirve para generar data/snapshot.json)
window.__apiCache = {};
let snapshotPromise = null;
function loadSnapshot() {
  if (!snapshotPromise) snapshotPromise = fetch("data/snapshot.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return snapshotPromise;
}
function showSnapshotNotice(takenAt) {
  if (document.getElementById("snapshotNotice")) return;
  const d = takenAt ? new Date(takenAt).toLocaleString(_GI().loc, { dateStyle: "long", timeStyle: "short" }) : "";
  const el = document.createElement("div");
  el.id = "snapshotNotice";
  el.className = "snapshot-notice";
  el.setAttribute("role", "status");
  el.innerHTML = LL(`<span><b>Vista previa.</b> Datos de estaciones capturados el ${d.replace(/\.$/, "")}. En el sitio publicado se actualizan en vivo cada 15 minutos.</span><button type="button" aria-label="Cerrar aviso">×</button>`,
    `<span><b>Preview.</b> Station data captured on ${d}. On the published site they update live every 15 minutes.</span><button type="button" aria-label="Close notice">×</button>`);
  el.querySelector("button").addEventListener("click", () => el.remove());
  document.body.appendChild(el);
}

// Pide datos en vivo; si la conexión está bloqueada, usa la copia guardada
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
  if (value == null) return ["", LL("Sin dato", "No data")];
  if (value <= lim.who) return ["good", LL("Dentro de la guía OMS", "Within the WHO guideline")];
  if (value <= lim.col) return ["moderate", LL("Sobre la guía OMS, dentro de la norma nacional", "Above the WHO guideline, within the national standard")];
  return ["bad", LL("Sobre la norma colombiana", "Above the Colombian standard")];
}

/* ---------- Condiciones actuales (todas las estaciones) ---------- */
async function loadCurrentAll() {
  const lat = STATIONS.map((s) => s.lat).join(",");
  const lon = STATIONS.map((s) => s.lon).join(",");
  const wxUrl = `${API_WX}?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code,is_day,wind_speed_10m,wind_direction_10m,precipitation,surface_pressure&wind_speed_unit=ms&timezone=${TZ}`;
  const aqUrl = `${API_AQ}?latitude=${lat}&longitude=${lon}&current=pm10,pm2_5&timezone=${TZ}`;

  const box = $("#stationCards");
  try {
    const [wx, aq] = await Promise.all([getJSON(wxUrl), getJSON(aqUrl).catch(() => null)]);
    const wxArr = Array.isArray(wx) ? wx : [wx];
    const aqArr = aq ? (Array.isArray(aq) ? aq : [aq]) : [];

    box.innerHTML = "";
    STATIONS.forEach((s, i) => {
      const c = wxArr[i]?.current || {};
      const a = aqArr[i]?.current || {};
      s.now = { ...c, pm10: a.pm10, pm2_5: a.pm2_5 };
      const [desc, icon] = wmo(c.weather_code, c.is_day);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "srow" + (s.id === state.selected ? " is-active" : "");
      btn.dataset.id = s.id;
      btn.innerHTML = `
        <img class="srow__icon" src="${icon}" alt="${desc}" title="${desc}" width="44" height="44">
        <span class="srow__name"><b>${s.name}</b><small>${TT(s.zone)}</small></span>
        <span class="srow__t">${fmt(c.temperature_2m, 1)}°</span>
        <span class="srow__m"><span>${LL("HR", "RH")} <b>${fmt(c.relative_humidity_2m)} %</b></span><span>${LL("Viento", "Wind")} <b>${fmt(c.wind_speed_10m, 1)} m/s ${c.wind_direction_10m != null ? dirName(c.wind_direction_10m) : ""}</b></span><span>PM10 <b>${fmt(a.pm10)}</b> · PM2.5 <b>${fmt(a.pm2_5)}</b></span></span>`;
      btn.addEventListener("click", () => selectStation(s.id, true));
      box.appendChild(btn);
    });

    window.updateMap?.();
    window.fx?.refresh(box);
  } catch (err) {
    box.innerHTML = `<div class="error-box">${LL("No fue posible cargar los datos en este momento", "The data could not be loaded right now")} (${err.message}). ${LL("Intenta recargar la página.", "Try reloading the page.")}</div>`;
  }
}

/* ---------- Estación seleccionada ---------- */
function selectStation(id, scroll = false) {
  state.selected = id;
  document.querySelectorAll("#stationCards .srow").forEach((c) => c.classList.toggle("is-active", c.dataset.id === id));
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
    renderTempChart(wx.daily);
    // Rosa de vientos: solo horas pasadas (últimos 7 días)
    const now = Date.now();
    const sp = [], dr = [];
    wx.hourly.time.forEach((t, i) => {
      if (new Date(t).getTime() <= now) { sp.push(wx.hourly.wind_speed_10m[i]); dr.push(wx.hourly.wind_direction_10m[i]); }
    });
    renderWindRose(sp.slice(-168), dr.slice(-168));
  } catch (err) {
    $("#dailyStrip").innerHTML = `<div class="error-box">${LL("No se pudo cargar el pronóstico", "The forecast could not be loaded")} (${err.message}).</div>`;
  }

  try {
    const aq = await getJSON(aqUrl);
    renderAQNow(aq.current);
    renderAQChart(aq.hourly);
  } catch (err) {
    $("#aqNow").innerHTML = `<div class="error-box">${LL("No se pudo cargar la calidad del aire", "Air quality could not be loaded")} (${err.message}).</div>`;
  }
}

function renderDaily(d) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  $("#dailyStrip").innerHTML = d.time.map((t, i) => {
    const date = new Date(t + "T12:00:00");
    const cls = t < today ? "is-past" : t === today ? "is-today" : "";
    const [desc, icon] = wmo(d.weather_code[i]);
    const name = t === today ? LL("Hoy", "Today") : date.toLocaleDateString(_GI().loc, { weekday: "short", day: "numeric" });
    return `<div class="day ${cls}" title="${desc}">
      <div class="day__name">${name}</div>
      <img class="day__icon" src="${icon}" alt="${desc}" loading="lazy">
      <div class="day__t"><b>${fmt(d.temperature_2m_max[i])}°</b> <span>${fmt(d.temperature_2m_min[i])}°</span></div>
      <div class="day__rain">${d.precipitation_sum[i] > 0 ? fmt(d.precipitation_sum[i], 1) + " mm" : "&nbsp;"}</div>
    </div>`;
  }).join("");
  const todayEl = $("#dailyStrip .is-today");
  if (todayEl) $("#dailyStrip").scrollLeft = todayEl.offsetLeft - 120;
  window.fx?.stagger("#dailyStrip .day");
}

function chartDefaults() {
  Chart.defaults.font.family = css("--font");
  Chart.defaults.color = css("--muted");
  Chart.defaults.borderColor = css("--line");
}

function renderTempChart(d) {
  chartDefaults();
  const labels = d.time.map((t) => new Date(t + "T12:00:00").toLocaleDateString(_GI().loc, { day: "numeric", month: "short" }));
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  const todayIdx = d.time.indexOf(today);
  if (state.tempChart) state.tempChart.destroy();
  state.tempChart = new Chart($("#tempChart"), {
    data: {
      labels,
      datasets: [
        { type: "line", label: LL("Máx (°C)", "High (°C)"), data: d.temperature_2m_max, borderColor: css("--sun"), backgroundColor: css("--sun"), tension: .35, pointRadius: 2, yAxisID: "y" },
        { type: "line", label: LL("Mín (°C)", "Low (°C)"), data: d.temperature_2m_min, borderColor: css("--accent"), backgroundColor: css("--accent"), tension: .35, pointRadius: 2, yAxisID: "y" },
        { type: "bar", label: LL("Lluvia (mm)", "Rain (mm)"), data: d.precipitation_sum, backgroundColor: "rgba(63,140,201,.35)", borderRadius: 4, yAxisID: "y1" },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "bottom", labels: { boxWidth: 12 } }, todayLine: { idx: todayIdx } },
      scales: {
        y: { title: { display: true, text: "°C" }, grid: { color: css("--line") } },
        y1: { position: "right", beginAtZero: true, suggestedMax: 10, title: { display: true, text: "mm" }, grid: { display: false } },
        x: { grid: { display: false } },
      },
    },
    plugins: [todayLinePlugin],
  });
}

const todayLinePlugin = {
  id: "todayLine",
  afterDraw(chart, _a, opts) {
    if (opts.idx == null || opts.idx < 0) return;
    const x = chart.scales.x.getPixelForValue(opts.idx);
    const { top, bottom } = chart.chartArea;
    const ctx = chart.ctx;
    ctx.save(); ctx.strokeStyle = css("--muted"); ctx.setLineDash([4, 4]); ctx.beginPath();
    ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
    ctx.fillStyle = css("--muted"); ctx.font = `11px ${css("--font")}`; ctx.fillText(LL("Hoy", "Today"), x + 4, top + 12);
    ctx.restore();
  },
};

/* ---------- Rosa de vientos (SVG propio) ---------- */
function renderWindRose(speeds, dirs) {
  const bins = [
    { max: 2, label: "< 2" }, { max: 4, label: "2–4" }, { max: 6, label: "4–6" },
    { max: 8, label: "6–8" }, { max: Infinity, label: "> 8" },
  ];
  const colors = ["#bfe3ea", "#7cc5d3", "#3a9fb4", "#0b7a8f", "#06495a"];
  const counts = Array.from({ length: 16 }, () => bins.map(() => 0));
  let calm = 0, total = 0;
  speeds.forEach((v, i) => {
    if (v == null || dirs[i] == null) return;
    total++;
    if (v < 0.5) { calm++; return; }
    const sector = Math.round((dirs[i] % 360) / 22.5) % 16;
    const b = bins.findIndex((x) => v < x.max);
    counts[sector][b]++;
  });
  if (!total) { $("#windRose").innerHTML = `<p class="muted">${LL("Sin datos de viento.", "No wind data.")}</p>`; return; }

  const pct = counts.map((row) => row.map((c) => (c / total) * 100));
  const maxPct = Math.max(...pct.map((r) => r.reduce((a, b) => a + b, 0)), 5);
  const ringStep = maxPct > 30 ? 10 : 5;
  const maxRing = Math.ceil(maxPct / ringStep) * ringStep;
  const C = 170, R = 135;
  const rad = (p) => (p / maxRing) * R;
  const pt = (r, a) => [C + r * Math.sin(a), C - r * Math.cos(a)];

  let svg = `<svg viewBox="0 0 340 340" role="img" aria-label="${LL("Rosa de vientos", "Wind rose")}">`;
  for (let r = ringStep; r <= maxRing; r += ringStep) {
    svg += `<circle cx="${C}" cy="${C}" r="${rad(r)}" fill="none" stroke="${css("--line")}" />`;
    svg += `<text x="${C + 3}" y="${C - rad(r) + 11}" font-size="9" fill="${css("--muted")}">${r}%</text>`;
  }
  (_GI().ui === "en" ? ["N", "E", "S", "W"] : ["N", "E", "S", "O"]).forEach((l, i) => {
    const [x, y] = pt(R + 18, (i * Math.PI) / 2);
    svg += `<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="12" font-weight="600" fill="${css("--text")}">${l}</text>`;
  });
  const half = (Math.PI / 16) * 0.85;
  pct.forEach((row, s) => {
    const a = (s * Math.PI) / 8;
    let acc = 0;
    row.forEach((p, b) => {
      if (!p) return;
      const r0 = rad(acc), r1 = rad(acc + p);
      acc += p;
      const [x1, y1] = pt(r0, a - half), [x2, y2] = pt(r1, a - half), [x3, y3] = pt(r1, a + half), [x4, y4] = pt(r0, a + half);
      svg += `<path d="M${x1},${y1} L${x2},${y2} A${r1},${r1} 0 0 1 ${x3},${y3} L${x4},${y4} A${r0},${r0} 0 0 0 ${x1},${y1}Z" fill="${colors[b]}" stroke="${css("--surface")}" stroke-width=".6"><title>${(_GI().ui === "en" ? DIRS16_EN : DIRS16)[s]} · ${bins[b].label} m/s: ${p.toFixed(1)}%</title></path>`;
    });
  });
  svg += `</svg>`;

  // Dirección dominante
  const sums = pct.map((r) => r.reduce((a, b) => a + b, 0));
  const dom = sums.indexOf(Math.max(...sums));
  const legend = bins.map((b, i) => `<span><i style="background:${colors[i]}"></i>${b.label}</span>`).join("");
  $("#windRose").innerHTML = svg +
    `<div class="windrose__legend">${legend}</div>
     <p class="muted" style="font-size:.82rem;margin-top:8px">${LL("Dirección dominante", "Prevailing direction")}: <b>${(_GI().ui === "en" ? DIRS16_EN : DIRS16)[dom]}</b> · ${LL("Calmas (&lt; 0,5 m/s)", "Calms (&lt; 0.5 m/s)")}: ${fmt((calm / total) * 100, 1)}%</p>`;
  window.fx?.windrose($("#windRose svg"));
}

/* ---------- Calidad del aire ---------- */
function renderAQNow(c) {
  const tiles = [
    { k: "pm10", label: LL("PM10 actual", "Current PM10"), v: c.pm10, icon: "dust" },
    { k: "pm2_5", label: LL("PM2.5 actual", "Current PM2.5"), v: c.pm2_5, icon: "smoke" },
  ];
  let html = tiles.map((t) => {
    const [cls, status] = classifyPM(t.v, t.k === "pm10" ? "pm10" : "pm25");
    return `<div class="aq-tile ${cls}">
      <img src="${ICONS}${t.icon}.svg" alt="">
      <div class="aq-tile__label">${t.label}</div>
      <div class="aq-tile__value">${fmt(t.v)} <small>µg/m³</small></div>
      <div class="aq-tile__status">${status}</div>
    </div>`;
  }).join("");
  html += `<div class="aq-tile">
      <img src="${ICONS}dust-wind.svg" alt="">
      <div class="aq-tile__label">${LL("Polvo mineral (incl. Sahara)", "Mineral dust (incl. Sahara)")}</div>
      <div class="aq-tile__value">${fmt(c.dust)} <small>µg/m³</small></div>
      <div class="aq-tile__status muted">${LL("Estimación CAMS", "CAMS estimate")}</div>
    </div>`;
  $("#aqNow").innerHTML = html;
  window.fx?.stagger("#aqNow .aq-tile");
}

function renderAQChart(h) {
  chartDefaults();
  const labels = h.time.map((t) => new Date(t));
  const nowIdx = h.time.findIndex((t) => new Date(t).getTime() > Date.now());
  if (state.aqChart) state.aqChart.destroy();
  const lbl = labels.map((d) => d.toLocaleString(_GI().loc, { day: "numeric", month: "short", hour: "2-digit" }));
  state.aqChart = new Chart($("#aqChart"), {
    type: "line",
    data: {
      labels: lbl,
      datasets: [
        { label: "PM10", data: h.pm10, borderColor: css("--accent"), backgroundColor: "transparent", pointRadius: 0, borderWidth: 2, tension: .3 },
        { label: "PM2.5", data: h.pm2_5, borderColor: css("--sun"), backgroundColor: "transparent", pointRadius: 0, borderWidth: 2, tension: .3 },
        { label: LL("Polvo", "Dust"), data: h.dust, borderColor: "#a07a4a", borderDash: [4, 3], backgroundColor: "transparent", pointRadius: 0, borderWidth: 1.5, tension: .3 },
        { label: LL("Guía OMS PM10 (24 h)", "WHO PM10 guideline (24 h)"), data: h.time.map(() => 45), borderColor: css("--bad"), borderDash: [6, 4], pointRadius: 0, borderWidth: 1 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "bottom", labels: { boxWidth: 12 } }, todayLine: { idx: nowIdx } },
      scales: {
        x: { ticks: { maxTicksLimit: 10, maxRotation: 0 }, grid: { display: false } },
        y: { beginAtZero: true, title: { display: true, text: "µg/m³" }, grid: { color: css("--line") } },
      },
    },
    plugins: [todayLinePlugin],
  });
}

/* ---------- Mapa: ver js/map.js (initMap, updateMap) ---------- */

/* ---------- Publicaciones ---------- */
function renderPubs() {
  if (window.__pubsFromJSON) return; // la lista viene de data/publicaciones.json (js/contenido.js)
  $("#pubFilters").innerHTML = Object.entries(PUB_TAGS).map(([k, v]) =>
    `<button class="chip ${k === state.pubTag ? "is-active" : ""}" data-tag="${k}">${TT(v)}</button>`).join("");
  document.querySelectorAll("#pubFilters .chip").forEach((b) =>
    b.addEventListener("click", () => { state.pubTag = b.dataset.tag; renderPubs(); }));

  const list = PUBLICATIONS
    .filter((p) => state.pubTag === "all" || p.tags.includes(state.pubTag))
    .sort((a, b) => (b.year || 0) - (a.year || 0));
  $("#pubList").innerHTML = list.map((p) => `
    <li class="pub">
      <div class="pub__year">${p.year || LL("s. f.", "n.d.")}</div>
      <div>
        <div class="pub__title">${p.url ? `<a href="${p.url}" target="_blank" rel="noopener">${p.title}</a>` : p.title}</div>
        <div class="pub__meta">${p.authors} · <em>${p.venue}</em></div>
        ${p.tags.map((t) => `<span class="pub__tag">${TT(PUB_TAGS[t])}</span>`).join(" ")}
      </div>
    </li>`).join("");
  window.fx?.stagger("#pubList .pub");
}

/* ---------- Inicio ---------- */
function init() {
  // Menú móvil
  const toggle = $(".nav-toggle"), nav = $(".nav");
  toggle.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    toggle.setAttribute("aria-expanded", open);
    document.body.classList.toggle("nav-open", open);
  });
  nav.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => { nav.classList.remove("open"); document.body.classList.remove("nav-open"); toggle.setAttribute("aria-expanded", false); }));

  // Selector de estación
  $("#stationSelect").innerHTML = STATIONS.map((s) => `<option value="${s.id}">${s.name}</option>`).join("");
  $("#stationSelect").value = state.selected;
  $("#stationSelect").addEventListener("change", (e) => selectStation(e.target.value));

  renderPubs();
  initMap();
  loadCurrentAll();
  loadStationDetail();
  // Refresco cada 15 minutos
  setInterval(loadCurrentAll, 15 * 60 * 1000);
  // Idioma y tema: se vuelven a pedir los datos (quedan en caché del navegador) y se redibuja
  window.GI?.on(() => { renderPubs(); loadCurrentAll(); loadStationDetail(); window.updateMap?.(); });
  window.GI?.onTheme(() => { loadStationDetail(); window.updateMap?.(); });
}

document.addEventListener("DOMContentLoaded", init);
