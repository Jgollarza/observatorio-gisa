/* =========================================================
   DATOS EDITABLES DEL SITIO
   - STATIONS: puntos de consulta (reemplazar por estaciones reales del proyecto)
   - PUBLICATIONS: producción científica (validar con el director)
   ========================================================= */

// type: "uni" = sede Uniguajira con punto meteorológico | "met" = punto meteorológico | "air" = zona de interés en calidad del aire
const STATIONS = [
  { id: "riohacha",  name: "Riohacha",           zone: "Sede principal · costa",  lat: 11.527, lon: -72.868, type: "uni" },
  { id: "maicao",    name: "Maicao",             zone: "Sede Maicao · frontera",  lat: 11.378, lon: -72.240, type: "uni" },
  { id: "uribia",    name: "Uribia",             zone: "Media Guajira",           lat: 11.714, lon: -72.266, type: "met" },
  { id: "manaure",   name: "Manaure",            zone: "Costa · salinas",         lat: 11.775, lon: -72.444, type: "met" },
  { id: "nazareth",  name: "Nazareth",           zone: "Alta Guajira",            lat: 12.176, lon: -71.284, type: "met" },
  { id: "albania",   name: "Albania",            zone: "Zona minera",             lat: 11.160, lon: -72.592, type: "air" },
  { id: "barrancas", name: "Barrancas",          zone: "Zona minera",             lat: 10.957, lon: -72.787, type: "air" },
  { id: "fonseca",   name: "Fonseca",            zone: "Sede Fonseca · sur",      lat: 10.886, lon: -72.848, type: "uni" },
  { id: "villanueva",name: "Villanueva",         zone: "Sede Villanueva · sur",   lat: 10.605, lon: -72.980, type: "uni" },
];

// Zonas sin tarjeta, solo marcador en el mapa
const MAP_EXTRAS = [
  { name: "Mina de carbón a cielo abierto (Cerrejón)", lat: 11.06, lon: -72.67, type: "air",
    note: "Área de estudio principal de las campañas de PM10 del grupo GISA." },
  { name: "Hatonuevo", lat: 11.069, lon: -72.767, type: "air", note: "Municipio del área de influencia minera." },
];

// tags: pm | model | met | health | events
const PUBLICATIONS = [
  { year: 2025, tags: ["pm"],
    title: "Analysis of PM10 trends in open-pit mining: Assessing emission controls and WHO guideline compliance",
    authors: "Grupo GISA – Universidad de La Guajira",
    venue: "Heliyon", url: "https://www.cell.com/heliyon/fulltext/S2405-8440(25)00657-7" },
  { year: 2025, tags: ["events", "pm"],
    title: "Interannual variations in PM10 and PM2.5 due to wildfires in four air quality monitoring networks in the Colombian Caribbean",
    authors: "R. Rojano, H. A. Arregocés, G. Restrepo",
    venue: "Elsevier (ScienceDirect)", url: "https://www.sciencedirect.com/science/article/pii/S2667010025002793" },
  { year: 2024, tags: ["pm", "events"],
    title: "Characterization of water-soluble ions in PM10 over an industrial area in northern Colombia: Temporal variations and correlation with satellite data",
    authors: "R. Rojano, H. A. Arregocés, G. Restrepo",
    venue: "Heliyon 10(6), e28159", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC10956067" },
  { year: 2023, tags: ["health"],
    title: "Health risk assessment for particulate matter: application of AirQ+ model in the northern Caribbean region of Colombia",
    authors: "H. A. Arregocés y coautores",
    venue: "Air Quality, Atmosphere & Health 16, 897–912", url: "https://link.springer.com/article/10.1007/s11869-023-01304-5" },
  { year: 2022, tags: ["met", "pm"],
    title: "Meteorological factors contributing to organic and elemental carbon concentrations in PM10 near an open-pit coal mine",
    authors: "H. A. Arregocés y coautores",
    venue: "Environmental Science and Pollution Research", url: "https://link.springer.com/article/10.1007/s11356-022-18505-7" },
  { year: 2022, tags: ["pm", "model"],
    title: "Contaminación atmosférica urbana e industrial: estado de la calidad del aire y contribución de fuentes de PM10 y PM2.5 en La Guajira (libro)",
    authors: "H. A. Arregocés, G. Restrepo, R. Rojano",
    venue: "Editorial Universidad de La Guajira", url: "https://redcol.minciencias.gov.co/Record/Uniguajra2_2a1d9d02756d8a1d1335932ea4ac9cea/Details" },
  { year: 2021, tags: ["events", "pm"],
    title: "Effects of Lockdown due to the COVID-19 Pandemic on Air Quality at Latin America's Largest Open-pit Coal Mine",
    authors: "Grupo GISA – Universidad de La Guajira",
    venue: "Aerosol and Air Quality Research", url: "https://aaqr.org/articles/aaqr-20-12-oa-0664" },
  { year: null, tags: ["events", "pm"],
    title: "Changes in ambient particulate matter during the COVID-19 and associations with biomass burning and Sahara dust in northern Colombia",
    authors: "H. A. Arregocés y coautores",
    venue: "Por confirmar", url: "https://www.researchgate.net/publication/357045143" },
  { year: null, tags: ["met", "model"],
    title: "Sensitivity analysis of planetary boundary layer schemes using the WRF model in Northern Colombia",
    authors: "H. A. Arregocés y coautores",
    venue: "Por confirmar", url: "" },
  { year: 2018, tags: ["health"],
    title: "Intake Fraction of PM10 from Coal Mine Emissions in the North of Colombia",
    authors: "H. A. Arregocés, R. Rojano, L. Angulo, G. Restrepo",
    venue: "Journal of Environmental and Public Health", url: "" },
  { year: 2017, tags: ["pm"],
    title: "Potential local and regional impacts of particulate matter emitted from one of the world's largest open-pit coal mines",
    authors: "Grupo GISA – Universidad de La Guajira",
    venue: "Air Quality, Atmosphere & Health", url: "https://link.springer.com/article/10.1007/s11869-017-0542-4" },
  { year: 2016, tags: ["model"],
    title: "Using CALPUFF to determine the environmental impact of a coal mine open pit",
    authors: "H. Arregocés, R. Rojano, G. Restrepo, L. Angulo",
    venue: "Por confirmar", url: "https://www.researchgate.net/publication/304614775" },
];

const PUB_TAGS = {
  all: "Todas",
  pm: "Material particulado",
  model: "Modelación",
  met: "Meteorología",
  health: "Salud",
  events: "Eventos y satélite",
};
