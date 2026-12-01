/* =========================================================
   Opción C (Territorio) — copia adaptada de js/map.js
   Mapa de estaciones — estilo de los portales meteorológicos
   de EE. UU. (NWS/weather.gov, Weather Underground, AirNow, Windy):
   - Etiquetas de valor por estación coloreadas por escala
   - Selector de variable: temperatura, viento, PM2.5 y PM10 (AQI EPA)
   - Barra de color como leyenda
   - Partículas de viento animadas interpoladas entre estaciones
   - Mapas base: oscuro, claro y satélite
   ========================================================= */

const MAP_STATE = { map: null, layer: "temp", markers: L.layerGroup(), wind: null };

/* ---------- Escalas de color ---------- */
// Temperatura (°C) — escala continua tipo NWS/Windy
const TEMP_STOPS = [
  [16, "#4b6fd8"], [20, "#3fa6e0"], [23, "#3cc3a3"], [26, "#9ad04a"],
  [29, "#f2d43a"], [32, "#f59a2c"], [35, "#e5482d"], [38, "#b4206a"],
];
// Viento (m/s) — escala tipo Windy
const WIND_STOPS = [
  [0, "#6271b7"], [2, "#3e8fc4"], [4, "#4bb08f"], [6, "#8cc449"],
  [8, "#e9c53a"], [10, "#e8822f"], [13, "#d8432f"], [16, "#a3245e"],
];
// Índice de calidad del aire (AQI) de la EPA de EE. UU. — colores oficiales AirNow
const AQI_CATS = [
  { max: 50, name: "Buena", color: "#00e400", text: "#0b2a00" },
  { max: 100, name: "Moderada", color: "#ffff00", text: "#2a2a00" },
  { max: 150, name: "Dañina a grupos sensibles", color: "#ff7e00", text: "#2b1400" },
  { max: 200, name: "Dañina", color: "#ff0000", text: "#ffffff" },
  { max: 300, name: "Muy dañina", color: "#8f3f97", text: "#ffffff" },
  { max: Infinity, name: "Peligrosa", color: "#7e0023", text: "#ffffff" },
];
// Puntos de corte EPA (PM2.5 revisión 2024; PM10) → AQI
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
// Texto oscuro o claro según la luminancia del fondo
function textOn(color) {
  const m = color.startsWith("#") ? hexToRgb(color) : color.match(/\d+/g).map(Number);
  return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) > 150 ? "#10202b" : "#ffffff";
}

/* ---------- Definición de capas ---------- */
const LAYERS = {
  temp: {
    label: "Temperatura", unit: "°C",
    value: (n) => n.temperature_2m,
    show: (n) => `${fmt(n.temperature_2m, 0)}°`,
    color: (n) => rampColor(TEMP_STOPS, n.temperature_2m),
    legend: () => gradientLegend(TEMP_STOPS, "°C"),
  },
  wind: {
    label: "Viento", unit: "m/s",
    value: (n) => n.wind_speed_10m,
    show: (n) => `${fmt(n.wind_speed_10m, 1)}`,
    color: (n) => rampColor(WIND_STOPS, n.wind_speed_10m),
    legend: () => gradientLegend(WIND_STOPS, "m/s"),
  },
  pm2_5: {
    label: "PM2.5 (AQI)", unit: "AQI",
    value: (n) => toAQI(n.pm2_5, "pm2_5"),
    show: (n) => `${toAQI(n.pm2_5, "pm2_5") ?? "--"}`,
    color: (n) => (n.pm2_5 == null ? "#8a9aa5" : aqiCat(toAQI(n.pm2_5, "pm2_5")).color),
    legend: () => aqiLegend(),
  },
  pm10: {
    label: "PM10 (AQI)", unit: "AQI",
    value: (n) => toAQI(n.pm10, "pm10"),
    show: (n) => `${toAQI(n.pm10, "pm10") ?? "--"}`,
    color: (n) => (n.pm10 == null ? "#8a9aa5" : aqiCat(toAQI(n.pm10, "pm10")).color),
    legend: () => aqiLegend(),
  },
};

function gradientLegend(stops, unit) {
  const min = stops[0][0], max = stops[stops.length - 1][0];
  const grad = stops.map(([v, c]) => `${c} ${((v - min) / (max - min)) * 100}%`).join(",");
  return `<div class="wx-legend__bar" style="background:linear-gradient(90deg,${grad})"></div>
    <div class="wx-legend__ticks">${stops.map(([v]) => `<span>${v}</span>`).join("")}<em>${unit}</em></div>`;
}
function aqiLegend() {
  return `<div class="wx-legend__aqi">${AQI_CATS.map((c, i) => {
    const lo = i === 0 ? 0 : AQI_CATS[i - 1].max + 1;
    return `<span style="background:${c.color};color:${c.text}" title="${c.name}">${lo}${c.max === Infinity ? "+" : "–" + c.max}</span>`;
  }).join("")}</div><div class="wx-legend__note">Índice de calidad del aire (escala EPA de EE. UU.)</div>`;
}

/* ---------- Inicialización ---------- */
function initMap() {
  const el = document.getElementById("map");
  const map = L.map(el, { scrollWheelZoom: false, zoomControl: false, attributionControl: true }).setView([11.35, -72.55], 8);
  MAP_STATE.map = map;
  L.control.zoom({ position: "bottomright" }).addTo(map);

  // Mapa base vectorial propio (se ve aunque las teselas externas no carguen)
  fetch("assets/geo/region.geojson").then((r) => r.json()).then((geo) => {
    L.geoJSON(geo, {
      interactive: false,
      style: (f) => ({ color: "#46574f", weight: 1, fillColor: f.properties.name === "Colombia" ? "#1d2a27" : "#151f1d", fillOpacity: 1 }),
    }).addTo(map).bringToBack();
  }).catch(() => {});

  // Mapas base de Esri (sin clave de acceso). Cada uno con su capa de nombres y fronteras encima.
  const ESRI = "https://services.arcgisonline.com/ArcGIS/rest/services/";
  const esri = (path, attr) => L.tileLayer(`${ESRI}${path}/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16, attribution: attr });
  const ATTR = "Mapa base © Esri, HERE, Garmin, © OpenStreetMap";
  const bases = {
    "Oscuro": L.layerGroup([esri("Canvas/World_Dark_Gray_Base", ATTR), esri("Canvas/World_Dark_Gray_Reference", "")]),
    "Claro": L.layerGroup([esri("Canvas/World_Light_Gray_Base", ATTR), esri("Canvas/World_Light_Gray_Reference", "")]),
    "Satélite": L.layerGroup([
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 18, attribution: "Imágenes © Esri, Maxar, Earthstar Geographics" }),
      esri("Reference/World_Boundaries_and_Places", ""),
    ]),
  };
  // El mapa base sigue al tema de la página (claro u oscuro) hasta que el visitante elija otro
  let baseNow = window.GI && GI.theme === "light" ? "Claro" : "Oscuro", baseByUser = false;
  bases[baseNow].addTo(map);
  el.classList.toggle("base-dark", baseNow === "Oscuro");
  map.on("baselayerchange", (e) => { baseNow = e.name; baseByUser = true; el.classList.toggle("base-dark", e.name === "Oscuro"); });
  window.GI?.onTheme((t) => {
    if (baseByUser) return;
    const next = t === "light" ? "Claro" : "Oscuro";
    if (next === baseNow) return;
    map.removeLayer(bases[baseNow]); bases[next].addTo(map); baseNow = next;
    el.classList.toggle("base-dark", next === "Oscuro");
    // Marcar en el selector la opción que quedó activa
    // (se compara la capa, no el texto, porque el texto cambia con el idioma)
    layersCtl.getContainer().querySelectorAll("input[type=radio]").forEach((inp) => {
      const o = layersCtl._getLayer?.(inp.layerId);
      if (o) inp.checked = map.hasLayer(o.layer);
    });
  });
  const layersCtl = L.control.layers(bases, null, { position: "bottomleft" }).addTo(map);

  // Zonas de referencia (mina y municipios del área de influencia)
  MAP_EXTRAS.forEach((s) => {
    L.circle([s.lat, s.lon], { radius: s.name.includes("Mina") ? 9000 : 2500, color: "#ef9aac", weight: 1.5, dashArray: "4 4", fillColor: "#ef9aac", fillOpacity: .1 })
      .addTo(map).bindPopup(`<div class="wx-pop"><b>${s.name}</b><p>${s.note}</p></div>`);
  });

  MAP_STATE.markers.addTo(map);

  // Selector de variable (estilo Windy)
  const sw = L.control({ position: "topright" });
  sw.onAdd = () => {
    const div = L.DomUtil.create("div", "wx-switch");
    div.setAttribute("role", "group");
    div.setAttribute("aria-label", "Variable del mapa");
    div.innerHTML = Object.entries(LAYERS).map(([k, l]) =>
      `<button type="button" data-layer="${k}" class="${k === MAP_STATE.layer ? "is-active" : ""}">${l.label}</button>`).join("");
    L.DomEvent.disableClickPropagation(div);
    div.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      MAP_STATE.layer = b.dataset.layer;
      div.querySelectorAll("button").forEach((x) => x.classList.toggle("is-active", x === b));
      updateMap();
    });
    return div;
  };
  sw.addTo(map);

  // Leyenda (barra de color)
  const lg = L.control({ position: "topleft" });
  lg.onAdd = () => { const d = L.DomUtil.create("div", "wx-legend"); d.id = "wxLegend"; return d; };
  lg.addTo(map);

  // Pantalla completa
  const fs = L.control({ position: "bottomright" });
  fs.onAdd = () => {
    const b = L.DomUtil.create("button", "wx-full");
    b.type = "button"; b.title = "Ampliar mapa"; b.setAttribute("aria-label", "Ampliar mapa");
    b.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
    L.DomEvent.disableClickPropagation(b);
    b.addEventListener("click", () => {
      document.querySelector(".map-layout").classList.toggle("is-full"); document.body.classList.toggle("map-full");
      setTimeout(() => { map.invalidateSize(); MAP_STATE.wind?.reset(); }, 260);
    });
    return b;
  };
  fs.addTo(map);

  map.on("popupopen", (e) => {
    const a = e.popup.getElement().querySelector("[data-go]");
    if (a) a.addEventListener("click", (ev) => { ev.preventDefault(); map.closePopup(); selectStation(a.dataset.go, true); });
  });

  MAP_STATE.wind = windOverlay(map);
  map.on("zoomend", declutter);
  updateMap();
}

/* ---------- Marcadores con valor (estilo Weather Underground) ---------- */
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
    const fg = textOn(bg);
    const arrow = n && n.wind_direction_10m != null
      ? `<i class="wx-pin__arrow" style="transform:rotate(${(n.wind_direction_10m + 180) % 360}deg)"></i>` : "";
    const html = `<div class="wx-pin wx-pin--${s.type}" style="--pin:${bg};--pin-fg:${fg}">
        <b>${arrow}${has ? L_.show(n) : "··"}</b><span>${s.name}</span></div>`;
    const icon = L.divIcon({ className: "", html, iconSize: [0, 0], iconAnchor: [0, 0] });

    const [desc, ic] = n ? wmo(n.weather_code, n.is_day) : ["Sin datos", ICONS + "thermometer.svg"];
    const a25 = n ? toAQI(n.pm2_5, "pm2_5") : null, a10 = n ? toAQI(n.pm10, "pm10") : null;
    const worst = Math.max(a25 ?? -1, a10 ?? -1);
    const cat = worst >= 0 ? aqiCat(worst) : null;
    const pop = `<div class="wx-pop">
        <div class="wx-pop__head"><img src="${ic}" alt=""><div><b>${s.name}</b><small>${typeLabel[s.type]}</small></div></div>
        ${n ? `<div class="wx-pop__now"><span class="wx-pop__t">${fmt(n.temperature_2m, 1)}°C</span><span>${desc}</span></div>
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
      .bindPopup(pop, { maxWidth: 260, className: "wx-popup" })
      .addTo(MAP_STATE.markers);
  });

  renderMapRanking();
  setTimeout(declutter, 0);
  MAP_STATE.wind?.setField(STATIONS.filter((s) => s.now && s.now.wind_speed_10m != null));
}

/* ---------- Lista ordenada de estaciones (panel lateral) ---------- */
function renderMapRanking() {
  const box = document.getElementById("mapRanking");
  if (!box) return;
  const L_ = LAYERS[MAP_STATE.layer];
  const rows = STATIONS.filter((s) => s.now && L_.value(s.now) != null)
    .sort((a, b) => L_.value(b.now) - L_.value(a.now));
  document.getElementById("mapRankingTitle").textContent = `${L_.label} ahora`;
  box.innerHTML = rows.length ? rows.map((s) => {
    const bg = L_.color(s.now);
    return `<li><button type="button" data-id="${s.id}">
      <span class="rk__dot" style="background:${bg}"></span><span class="rk__name">${s.name}</span>
      <span class="rk__val">${L_.show(s.now)}${MAP_STATE.layer === "wind" ? " m/s" : ""}</span></button></li>`;
  }).join("") : `<li class="muted">Cargando…</li>`;
  box.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    const s = STATIONS.find((x) => x.id === b.dataset.id);
    MAP_STATE.map.flyTo([s.lat, s.lon], 10, { duration: .8 });
    MAP_STATE.markers.eachLayer((m) => { if (m.options.title === s.name) setTimeout(() => m.openPopup(), 850); });
  }));
}

/* ---------- Partículas de viento (estilo Windy / earth.nullschool) ---------- */
function windOverlay(map) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Capa propia dentro del mapa: queda debajo de las etiquetas (600) y las ventanas emergentes (700)
  const pane = map.createPane("windPane");
  pane.style.zIndex = 450;
  pane.style.pointerEvents = "none";
  const canvas = L.DomUtil.create("canvas", "wx-wind", pane);
  const ctx = canvas.getContext("2d");
  let pts = [], parts = [], running = false, w = 0, h = 0, dpr = Math.min(devicePixelRatio || 1, 2);

  // Componentes u/v (hacia dónde sopla) por interpolación IDW entre estaciones
  function vecAt(lat, lon) {
    let su = 0, sv = 0, sw = 0;
    for (const p of pts) {
      const d2 = (p.lat - lat) ** 2 + (p.lon - lon) ** 2 + 1e-4;
      const wgt = 1 / d2; su += p.u * wgt; sv += p.v * wgt; sw += wgt;
    }
    return sw ? [su / sw, sv / sw] : [0, 0];
  }
  const spawn = () => ({ x: Math.random() * w, y: Math.random() * h, age: Math.floor(Math.random() * 80) });
  function reset() {
    const s = map.getSize();
    w = s.x; h = s.y;
    canvas.width = w * dpr; canvas.height = h * dpr;
    canvas.style.width = w + "px"; canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Compensa el desplazamiento del panel del mapa para que el lienzo quede fijo en pantalla
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
    parts = Array.from({ length: Math.round((w * h) / 2200) }, spawn);
    ctx.clearRect(0, 0, w, h);
  }
  function frame() {
    if (!running) return;
    // Desvanecer estelas
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = "rgba(0,0,0,.92)";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    ctx.lineWidth = 1.2;
    const scale = .55 + map.getZoom() * .04;
    for (const p of parts) {
      const ll = map.containerPointToLatLng([p.x, p.y]);
      const [u, v] = vecAt(ll.lat, ll.lng);
      const spd = Math.hypot(u, v);
      const nx = p.x + u * scale, ny = p.y - v * scale;
      ctx.strokeStyle = rampColor(WIND_STOPS, spd).replace("rgb", "rgba").replace(")", ",.85)");
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(nx, ny); ctx.stroke();
      p.x = nx; p.y = ny; p.age++;
      if (p.age > 90 || p.x < 0 || p.x > w || p.y < 0 || p.y > h) Object.assign(p, spawn(), { age: 0 });
    }
    requestAnimationFrame(frame);
  }
  map.on("movestart zoomstart", () => ctx.clearRect(0, 0, w, h));
  map.on("moveend zoomend resize", () => { reset(); });
  reset();
  new IntersectionObserver(([en]) => {
    running = en.isIntersecting && !reduce && pts.length > 0;
    if (running) requestAnimationFrame(frame);
  }).observe(map.getContainer());

  return {
    reset,
    setField(stations) {
      pts = stations.map((s) => {
        const toRad = ((s.now.wind_direction_10m + 180) % 360) * Math.PI / 180; // dirección hacia donde va
        return { lat: s.lat, lon: s.lon, u: Math.sin(toRad) * s.now.wind_speed_10m, v: Math.cos(toRad) * s.now.wind_speed_10m };
      });
      if (!running && pts.length && !reduce) { running = true; requestAnimationFrame(frame); }
    },
  };
}

/* ---------- Evitar que las etiquetas se monten (desplaza las que chocan) ---------- */
function declutter() {
  const map = MAP_STATE.map; if (!map) return;
  map.getContainer().classList.toggle("zoom-far", map.getZoom() < 8);
  const placed = [];
  const items = [];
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
    pin.style.setProperty("--nudge-x", Math.abs(dx) - 30 + "px");
  }
}
