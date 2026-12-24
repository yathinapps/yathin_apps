/* Destin Time — free maps for Yathin Looops. No API keys, no paid services.
   Tiles: OpenFreeMap (OSM raster fallback), Esri World Imagery for satellite.
   Search: Photon + Nominatim raced on submit (Photon only for autocomplete), biased to your position and sorted by distance.
   Routing: OSRM demo (driving) and FOSSGIS OSRM (walking / cycling).
   Places: Overpass API.  AI: Yathin AI worker. */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const LS = {
  // saved data can be damaged (old versions, edits): lists stay lists of objects, a saved route must have its parts
  get(k, d) {
    let v; try { v = localStorage.getItem('destin.' + k); if (v == null) return d; v = JSON.parse(v); } catch { return d; }
    if (Array.isArray(d)) return Array.isArray(v) ? v.filter(x => x && typeof x === 'object' && !Array.isArray(x)) : d;
    if (k === 'lastRoute') return v && typeof v === 'object' && v.from && v.to && typeof v.to.name === 'string' && typeof v.from.name === 'string' && v.route && typeof v.route === 'object' ? v : null;
    if (k === 'view') return v && Array.isArray(v.c) && v.c.length === 2 && v.c.every(Number.isFinite) && Math.abs(v.c[0]) <= 180 && Math.abs(v.c[1]) <= 90 && Number.isFinite(v.z) && v.z >= 0 && v.z <= 22 ? v : null;
    if (d !== null && d !== undefined && typeof v !== typeof d) return d;
    return v;
  },
  set(k, v) { try { localStorage.setItem('destin.' + k, JSON.stringify(v)); return true; } catch { return false; } }
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const isMobile = () => matchMedia('(max-width: 767px)').matches;

/* ---------- units & formatting ---------- */
const REGION = ((navigator.language || 'en-US').split('-')[1] || (navigator.language === 'en' ? 'US' : '')).toUpperCase();
const MILES = ['US', 'LR', 'MM', 'GB'].includes(REGION);
function fmtDist(m) {
  if (m == null || isNaN(m)) return '—';
  if (MILES) {
    const mi = m / 1609.344;
    if (mi < 0.1) return Math.max(10, Math.round(m * 3.28084 / 50) * 50) + ' ft';
    return (mi < 10 ? mi.toFixed(1) : Math.round(mi)) + ' mi';
  }
  if (m < 1000) return Math.max(10, Math.round(m / 10) * 10) + ' m';
  return (m < 10000 ? (m / 1000).toFixed(1) : Math.round(m / 1000)) + ' km';
}
function spokenDist(m) {
  if (MILES) {
    const mi = m / 1609.344;
    if (mi < 0.15) return Math.max(50, Math.round(m * 3.28084 / 50) * 50) + ' feet';
    if (mi < 0.35) return 'a quarter mile';
    if (mi < 0.65) return 'half a mile';
    return mi.toFixed(mi < 10 ? 1 : 0) + ' miles';
  }
  if (m < 1000) return Math.round(m / 50) * 50 + ' meters';
  return (m / 1000).toFixed(1) + ' kilometers';
}
function fmtDur(s) {
  s = Math.max(0, Math.round(s));
  if (s < 60) return '1 min';
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h ? `${h} hr${m ? ' ' + m + ' min' : ''}` : `${m} min`;
}
const fmtClock = d => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const arriveAt = s => 'Arrive ' + fmtClock(new Date(Date.now() + s * 1000));

/* ---------- geo helpers ---------- */
const R = 6371008.8, rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
function hav(a, b) { // [lon,lat]
  const dLat = rad(b[1] - a[1]), dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function bearing(a, b) {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
  const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}
const compass = b => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(b / 45) % 8];

/* ---------- state ---------- */
const S = {
  online: navigator.onLine,
  style: LS.get('style', 'liberty'),
  avatar: LS.get('avatar', 'car_blue'),
  me: null,             // {lat, lon, heading, acc}
  place: null,          // selected place
  A: null, B: null, via: [],
  mode: 'driving',
  routes: [], sel: 0, routeFromCache: false,
  nav: null,
  photonDown: false,
  voice: LS.get('voice', true),
  aiMsgs: [],
  areaName: '',
  lastResults: [],
};

/* ---------- toast ---------- */
let toastT;
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms);
}

/* ---------- fetch helpers ---------- */
async function fetchT(url, opts = {}, ms = 10000) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(new Error('timeout')), ms);
  try { return await fetch(url, { ...opts, signal: c.signal }); }
  catch (e) { if (c.signal.aborted || (e && e.name === 'AbortError')) throw new Error('timeout'); throw e; }
  finally { clearTimeout(t); }
}
async function getJSON(url, opts, ms) {
  const r = await fetchT(url, opts, ms);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
// polite queues: Nominatim and OSRM demo both ask for at most 1 request per second
function limiter(gap) { let last = 0, chain = Promise.resolve();
  return fn => (chain = chain.then(async () => { const w = last + gap - Date.now(); if (w > 0) await sleep(w); last = Date.now(); }).then(fn, fn)); }
const nomQ = limiter(1100), osrmQ = limiter(1000), ovQ = limiter(1000);

/* ---------- avatars (original SVG art) ---------- */
function carSVG(c, d) {
  return `<svg viewBox="0 0 48 48"><g fill="#222"><rect x="10.5" y="9" width="4" height="8" rx="1.5"/><rect x="33.5" y="9" width="4" height="8" rx="1.5"/><rect x="10.5" y="31" width="4" height="8" rx="1.5"/><rect x="33.5" y="31" width="4" height="8" rx="1.5"/></g>
<rect x="12.5" y="4" width="23" height="40" rx="8.5" fill="${c}" stroke="${d}" stroke-width="1.3"/>
<path d="M15.8 15.5Q24 11.2 32.2 15.5L30.6 21.6Q24 20 17.4 21.6Z" fill="#1d2b3a" opacity=".88"/>
<rect x="17.6" y="22.3" width="12.8" height="10" rx="2.2" fill="#fff" opacity=".18"/>
<path d="M17.4 33.4Q24 35 30.6 33.4L31.6 38Q24 40 16.4 38Z" fill="#1d2b3a" opacity=".8"/>
<rect x="15" y="5.2" width="5" height="2.4" rx="1.1" fill="#fff6b0"/><rect x="28" y="5.2" width="5" height="2.4" rx="1.1" fill="#fff6b0"/>
<rect x="15" y="41" width="4.6" height="2" rx="1" fill="#e53935"/><rect x="28.4" y="41" width="4.6" height="2" rx="1" fill="#e53935"/></svg>`;
}
const AVATARS = {
  car_blue: { label: 'Blue car', svg: carSVG('#1e6ff2', '#0b3d91') },
  car_red: { label: 'Red car', svg: carSVG('#e53935', '#8e1b18') },
  car_white: { label: 'White car', svg: carSVG('#f5f7fa', '#6b7280') },
  car_black: { label: 'Black car', svg: carSVG('#2b2f36', '#000') },
  car_yellow: { label: 'Yellow car', svg: carSVG('#fbc02d', '#9a6b00') },
  car_green: { label: 'Green car', svg: carSVG('#16a34a', '#0b5d2a') },
  suv: { label: 'SUV', svg: `<svg viewBox="0 0 48 48"><g fill="#1a1a1a"><rect x="9" y="8" width="4.5" height="9" rx="1.5"/><rect x="34.5" y="8" width="4.5" height="9" rx="1.5"/><rect x="9" y="31" width="4.5" height="9" rx="1.5"/><rect x="34.5" y="31" width="4.5" height="9" rx="1.5"/></g>
<rect x="11" y="3" width="26" height="42" rx="5.5" fill="#455a64" stroke="#1c2a31" stroke-width="1.3"/>
<path d="M14 13.5Q24 10 34 13.5L32.6 19.5Q24 18 15.4 19.5Z" fill="#14202a" opacity=".9"/>
<rect x="15.5" y="20.5" width="17" height="16" rx="2" fill="#37474f"/><g stroke="#cfd8dc" stroke-width="1.2"><line x1="17.5" y1="21.5" x2="17.5" y2="35.5"/><line x1="30.5" y1="21.5" x2="30.5" y2="35.5"/></g>
<path d="M15.4 38Q24 39.2 32.6 38L33.2 42Q24 43.4 14.8 42Z" fill="#14202a" opacity=".85"/>
<rect x="13.5" y="4" width="6" height="2.4" rx="1" fill="#fff6b0"/><rect x="28.5" y="4" width="6" height="2.4" rx="1" fill="#fff6b0"/></svg>` },
  bike: { label: 'Bike', svg: `<svg viewBox="0 0 48 48"><rect x="22.4" y="2.5" width="3.2" height="14" rx="1.6" fill="#222"/><rect x="22.4" y="31.5" width="3.2" height="14" rx="1.6" fill="#222"/>
<line x1="24" y1="10" x2="24" y2="39" stroke="#e53935" stroke-width="3.2" stroke-linecap="round"/><line x1="14.5" y1="12" x2="33.5" y2="12" stroke="#333" stroke-width="2.6" stroke-linecap="round"/>
<path d="M17 13.5L21 22M31 13.5L27 22" stroke="#1565c0" stroke-width="3" stroke-linecap="round"/><ellipse cx="24" cy="24" rx="8.5" ry="5" fill="#1e88e5"/><circle cx="24" cy="21.5" r="4.6" fill="#ffb300" stroke="#a66f00" stroke-width="1"/></svg>` },
  scooter: { label: 'Scooter', svg: `<svg viewBox="0 0 48 48"><rect x="21.5" y="3" width="5" height="9" rx="2.5" fill="#222"/><rect x="21.5" y="37" width="5" height="9" rx="2.5" fill="#222"/>
<rect x="19.5" y="9" width="9" height="32" rx="4.5" fill="#7e57c2" stroke="#4527a0" stroke-width="1.2"/><line x1="13" y1="9.5" x2="35" y2="9.5" stroke="#333" stroke-width="2.8" stroke-linecap="round"/>
<ellipse cx="24" cy="22" rx="8" ry="4.8" fill="#26a69a"/><circle cx="24" cy="20" r="4.4" fill="#fafafa" stroke="#9e9e9e"/></svg>` },
  runner: { label: 'Runner', svg: `<svg viewBox="0 0 48 48"><path d="M24 1.5L30.5 10H17.5Z" fill="#ff7043"/><circle cx="24" cy="26" r="17" fill="#fff" stroke="#ff7043" stroke-width="3"/>
<g stroke="#ff7043" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M26.5 19.5L22.5 28.5"/><path d="M18 22.5L24 20.5L29.5 24.5"/><path d="M22.5 28.5L27.5 33L26.5 38.5"/><path d="M22.5 28.5L18 32.5L14.5 31.5"/></g><circle cx="28" cy="15" r="3.2" fill="#ff7043"/></svg>` },
  rocket: { label: 'Rocket', svg: `<svg viewBox="0 0 48 48"><path d="M19.5 34Q24 48 28.5 34Z" fill="#ff9800"/><path d="M21.5 34Q24 43 26.5 34Z" fill="#ffeb3b"/>
<path d="M18 25L10.5 36.5L18.5 34.5ZM30 25L37.5 36.5L29.5 34.5Z" fill="#e53935"/>
<path d="M24 2.5C31.5 9.5 32.5 22 30.2 35H17.8C15.5 22 16.5 9.5 24 2.5Z" fill="#eceff1" stroke="#546e7a" stroke-width="1.2"/>
<circle cx="24" cy="16" r="4.2" fill="#42a5f5" stroke="#1565c0" stroke-width="1.6"/><path d="M20 8.5Q24 4.5 28 8.5" stroke="#e53935" stroke-width="2.4" fill="none"/></svg>` },
  arrow: { label: 'Blue arrow', svg: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="19" fill="#fff"/><circle cx="24" cy="24" r="19" fill="#1a73e8" opacity=".12"/><path d="M24 7.5L36 38L24 31.2L12 38Z" fill="#1a73e8" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>` },
};
const PIN_SVG = `<svg viewBox="0 0 30 40"><path d="M15 39C15 39 28 22.5 28 14A13 13 0 0 0 2 14C2 22.5 15 39 15 39Z" fill="#ea4335" stroke="#b31412" stroke-width="1.2"/><circle cx="15" cy="14" r="5" fill="#7a0c0a"/></svg>`;

/* ---------- map ---------- */
const OFM = 'https://tiles.openfreemap.org/styles/';
const ESRI_ATTR = 'Imagery © <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>, Maxar, Earthstar Geographics, and the GIS User Community';
const OSM_ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>';
function rasterStyle(kind) {
  const sat = kind === 'satellite';
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: sat
      ? { r: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: ESRI_ATTR } }
      : { r: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: OSM_ATTR } },
    layers: [{ id: 'bg', type: 'background', paint: { 'background-color': sat ? '#1b2a1b' : '#f2efe9' } }, { id: 'r', type: 'raster', source: 'r' }]
  };
}
async function resolveStyle(key) {
  if (key === 'satellite') return rasterStyle('satellite');
  const url = OFM + key;
  try { const r = await fetchT(url, {}, 8000); if (!r.ok) throw 0; return await r.json(); }
  catch { if (S.online) toast('OpenFreeMap unavailable — using OpenStreetMap tiles'); return rasterStyle('osm'); }
}

function parseHash() {
  let h = location.hash.slice(1); try { h = decodeURIComponent(h); } catch { } // a broken %-code in a link used to stop the whole app
  const [pos, ...rest] = h.split('&');
  const out = {};
  const m = pos && pos.split('/').map(Number);
  // shared links can carry anything: only real map positions count (lat 999 used to crash the map)
  if (m && m.length >= 3 && m.every(n => isFinite(n)) && Math.abs(m[1]) <= 85 && Math.abs(m[2]) <= 180) Object.assign(out, { zoom: Math.min(22, Math.max(0, m[0])), lat: m[1], lon: m[2] });
  rest.forEach(kv => { const i = kv.indexOf('='); if (i > 0) { const k = kv.slice(0, i); if (/^[a-z]{1,12}$/i.test(k) && !(k in out)) out[k] = kv.slice(i + 1).slice(0, 200); } });
  return out;
}
const H = parseHash();
const lastView = LS.get('view', null);
const startCenter = H.lat != null ? [H.lon, H.lat] : lastView ? lastView.c : (REGION === 'US' ? [-96.7, 37.5] : [10, 25]);
const startZoom = H.zoom != null ? H.zoom : lastView ? lastView.z : (REGION === 'US' ? 3.4 : 1.6);

const map = new maplibregl.Map({
  container: 'map', style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e9e6df' } }] },
  center: startCenter, zoom: startZoom, attributionControl: false, maxPitch: 70, dragRotate: true,
});
window.__destin = { map, S };
map.addControl(new maplibregl.AttributionControl({ compact: false, customAttribution: OSM_ATTR }), 'bottom-right');
if (!isMobile()) map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

async function applyStyle(key) {
  S.style = key; LS.set('style', key);
  $$('.layer-opt').forEach(b => b.classList.toggle('active', b.dataset.style === key));
  const st = await resolveStyle(key);
  map.setStyle(st, { diff: false });
}
map.on('style.load', () => { addRouteLayers(); drawRoutes(); });
// a few OpenFreeMap sprite names are missing at some zooms; give MapLibre a blank image instead of console noise
map.on('styleimagemissing', e => { if (!map.hasImage(e.id)) map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }); });
applyStyle(S.style);

let hashT;
map.on('moveend', () => {
  clearTimeout(hashT);
  hashT = setTimeout(() => {
    if (S.nav) return;
    const c = map.getCenter(), z = map.getZoom();
    LS.set('view', { c: [c.lng, c.lat], z });
    let h = `#${z.toFixed(2)}/${c.lat.toFixed(5)}/${c.lng.toFixed(5)}`;
    if (S.place) h += '&p=' + encodeURIComponent(S.place.name);
    history.replaceState(null, '', h);
  }, 300);
});

/* ---------- markers ---------- */
let meMarker = null, placeMarker = null, poiMarkers = [];
function meEl() {
  const el = document.createElement('div'); el.className = 'me-marker';
  el.innerHTML = AVATARS[S.avatar]?.svg || AVATARS.arrow.svg; return el;
}
function updateMe(lat, lon, heading) {
  if (!meMarker) {
    meMarker = new maplibregl.Marker({ element: meEl(), rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([lon, lat]).addTo(map);
  } else meMarker.setLngLat([lon, lat]);
  if (heading != null && !isNaN(heading)) meMarker.setRotation(heading);
}
function refreshAvatar() {
  $('#btnAvatar .ms').textContent = { bike: 'pedal_bike', scooter: 'electric_scooter', runner: 'directions_run', rocket: 'rocket_launch', arrow: 'navigation', suv: 'airport_shuttle' }[S.avatar] || 'directions_car';
  if (meMarker) { const ll = meMarker.getLngLat(), rot = meMarker.getRotation(); meMarker.remove(); meMarker = null; updateMe(ll.lat, ll.lng, rot); }
}
function setPlaceMarker(p) {
  if (placeMarker) placeMarker.remove();
  if (!p) { placeMarker = null; return; }
  const el = document.createElement('div'); el.className = 'pin'; el.innerHTML = PIN_SVG;
  placeMarker = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lon, p.lat]).addTo(map);
}
function clearPOIs() { poiMarkers.forEach(m => m.remove()); poiMarkers = []; $$('.chip[data-cat]').forEach(c => c.classList.remove('active')); }

/* ---------- geolocation ---------- */
let geoWatch = null;
function startWatch() {
  if (geoWatch != null || !navigator.geolocation) return;
  geoWatch = navigator.geolocation.watchPosition(onGeo, () => {}, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
}
function onGeo(p) {
  const c = p.coords;
  S.me = { lat: c.latitude, lon: c.longitude, heading: c.heading, speed: c.speed, acc: c.accuracy, t: Date.now() };
  if (S.nav && !S.nav.sim) navUpdate({ lat: c.latitude, lon: c.longitude, heading: (c.speed > 1 && c.heading != null) ? c.heading : null, acc: c.accuracy });
  else if (!S.nav) updateMe(c.latitude, c.longitude, c.heading);
}
function locateOnce(fly = true) {
  return new Promise(res => {
    if (!navigator.geolocation) { toast('Location is not available in this browser'); return res(null); }
    navigator.geolocation.getCurrentPosition(p => {
      onGeo(p); startWatch();
      if (fly) map.flyTo({ center: [S.me.lon, S.me.lat], zoom: Math.max(map.getZoom(), 15) });
      res(S.me);
    }, e => { toast(e.code === 1 ? 'Location permission denied' : 'Could not get your location'); res(null); },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 });
  });
}

/* ---------- search ---------- */
const PRETTY = s => String(s || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
function photonPlace(f) {
  const p = f.properties, [lon, lat] = f.geometry.coordinates;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const name = p.name || street || p.city || p.county || p.state || 'Place';
  const addr = [street !== name ? street : '', p.district, p.city !== name ? p.city : '', p.state !== name ? p.state : '', p.country !== name ? p.country : ''].filter(Boolean).join(', ');
  return { name, lat, lon, address: addr, cat: PRETTY(p.osm_value), osm: p.osm_type && p.osm_id ? { type: p.osm_type, id: p.osm_id } : null, extent: p.extent };
}
// where to bias results: the user's GPS position if we have it, else the map center
function searchOrigin() {
  if (S.me) return { lat: S.me.lat, lon: S.me.lon, me: true };
  const c = map.getCenter(); return { lat: c.lat, lon: c.lng, me: false };
}
function byDistance(list, o) {
  return list.map(p => ({ ...p, _d: hav([o.lon, o.lat], [p.lon, p.lat]) })).sort((a, b) => a._d - b._d);
}
async function photon(q, limit = 7, o = searchOrigin(), ms = 6000) {
  const lang = /^(en|de|fr|it)/.test(navigator.language) ? '&lang=' + navigator.language.slice(0, 2) : '';
  const j = await getJSON(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=${limit}&lat=${o.lat.toFixed(4)}&lon=${o.lon.toFixed(4)}&location_bias_scale=0.1&zoom=12${lang}`, {}, ms);
  return (j.features || []).map(photonPlace);
}
async function nominatim(q, limit = 7, o = searchOrigin(), ms = 8000) {
  const d = 0.25; // ~25 km box around the origin: look inside it first, then anywhere
  const vb = [o.lon - d, o.lat + d, o.lon + d, o.lat - d].map(n => n.toFixed(4)).join(',');
  const url = bounded => `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&limit=${limit}&addressdetails=1&extratags=1&namedetails=0&viewbox=${vb}&bounded=${bounded}&accept-language=${encodeURIComponent(navigator.language || 'en')}`;
  let j = await nomQ(() => getJSON(url(1), {}, ms));
  if (!j.length) j = await nomQ(() => getJSON(url(0), {}, ms));
  return j.map(r => ({
    name: r.name || r.display_name.split(',')[0], lat: +r.lat, lon: +r.lon,
    address: r.display_name.split(',').slice(1).join(',').trim(), cat: PRETTY(r.type),
    tags: r.extratags || null, osm: r.osm_type ? { type: r.osm_type[0].toUpperCase(), id: r.osm_id } : null,
  }));
}
const nonEmpty = pr => pr.then(r => { if (!r || !r.length) throw new Error('empty'); return r; });
// A submitted search races Photon and Nominatim (first non-empty answer wins), 9 s cap, one retry.
async function searchPlaces(q, limit = 10) {
  if (!S.online) throw new Error('offline');
  const o = searchOrigin();
  const attempt = () => Promise.race([
    // ask for more than we show, so sorting by distance can surface the closest ones
    Promise.any([nonEmpty(photon(q, Math.max(limit, 20), o, 7000)), nonEmpty(nominatim(q, Math.max(limit, 30), o, 8000))]),
    sleep(9000).then(() => { throw new Error('timeout'); }),
  ]);
  let res;
  try { res = await attempt(); }
  catch (e) {
    // both answered "nothing found": that's a real empty result, not a failure
    if (e instanceof AggregateError && e.errors.every(x => x && x.message === 'empty')) return [];
    await sleep(600);
    try { res = await attempt(); }
    catch (e2) {
      if (e2 instanceof AggregateError && e2.errors.every(x => x && x.message === 'empty')) return [];
      throw new Error('search_unavailable');
    }
  }
  return byDistance(res, o).slice(0, limit);
}
// Autocomplete uses Photon only (Nominatim's policy forbids autocomplete); a submitted search races both.
async function geocode(q, { submit = false, limit = 7 } = {}) {
  if (!S.online) throw new Error('offline');
  if (submit) return searchPlaces(q, limit);
  if (S.photonDown) return null;
  try { const o = searchOrigin(); return byDistance(await photon(q, limit, o), o); }
  catch (e) { S.photonDown = true; setTimeout(() => (S.photonDown = false), 30000); return null; }
}
async function reverse(lat, lon, zoom = 18) {
  try {
    const r = await getJSON(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=1`, {}, 5000);
    if (r.features?.length) return photonPlace(r.features[0]);
  } catch {}
  const j = await nomQ(() => getJSON(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=${zoom}&extratags=1`, {}, 8000));
  return { name: j.name || j.display_name?.split(',')[0] || 'Dropped pin', lat, lon, address: j.display_name || '', cat: PRETTY(j.type), tags: j.extratags };
}
function localMatches(q) {
  q = q.trim().toLowerCase();
  const pool = [...LS.get('saved', []).map(p => ({ ...p, _src: 'saved' })), ...LS.get('recent', []).filter(r => r.lat != null).map(p => ({ ...p, _src: 'recent' }))];
  const seen = new Set();
  return pool.filter(p => (!q || (p.name + ' ' + (p.address || '')).toLowerCase().includes(q)) && !seen.has(p.name + p.lat) && seen.add(p.name + p.lat)).slice(0, 8);
}
function addRecent(p) {
  const r = LS.get('recent', []).filter(x => !(x.name === p.name && Math.abs(x.lat - p.lat) < 1e-5));
  r.unshift({ name: p.name, lat: p.lat, lon: p.lon, address: p.address || '', cat: p.cat || '', osm: p.osm || null, ts: Date.now() });
  LS.set('recent', r.slice(0, 15)); renderHome();
}
function addRecentQuery(q) {
  const r = LS.get('recent', []).filter(x => x.q !== q);
  r.unshift({ q, ts: Date.now() }); LS.set('recent', r.slice(0, 15));
}

/* suggestion dropdown, shared by the top bar and the A/B inputs */
function renderSuggest(box, items, { note = '', onPick, extra = [] } = {}) {
  box.innerHTML = '';
  if (note) box.insertAdjacentHTML('beforeend', `<div class="sg-note">${esc(note)}</div>`);
  [...extra, ...items].forEach(p => {
    const b = document.createElement('button'); b.className = 'sg'; b.type = 'button';
    const ico = p._icon || (p._src === 'saved' ? 'bookmark' : p._src === 'recent' ? 'history' : p.q ? 'search' : 'location_on');
    b.innerHTML = `<span class="ms">${ico}</span><span class="tx"><div class="t">${esc(p.name || p.q)}</div>${p.address ? `<div class="st">${esc(p.address)}</div>` : ''}</span>`;
    b.onmousedown = e => e.preventDefault();
    b.onclick = () => onPick(p);
    box.appendChild(b);
  });
  box.hidden = !box.children.length;
}
function wireAutocomplete(input, box, { onPick, onSubmit, extra = () => [] }) {
  let t, seq = 0;
  const run = async () => {
    if (document.activeElement !== input) return;
    const q = input.value.trim(), my = ++seq;
    if (!q) { renderSuggest(box, [...localMatches(''), ...LS.get('recent', []).filter(r => r.q).slice(0, 4)], { onPick, extra: extra() }); return; }
    if (!S.online) { renderSuggest(box, localMatches(q), { note: 'Offline — showing saved and recent places only', onPick }); return; }
    let res = null;
    try { res = await geocode(q); } catch {}
    if (my !== seq || document.activeElement !== input) return;
    if (res) renderSuggest(box, res, { onPick, extra: [...extra(), ...localMatches(q).slice(0, 2)] });
    else renderSuggest(box, localMatches(q), { note: 'Press Enter to search', onPick, extra: extra() });
  };
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 280); });
  input.addEventListener('focus', run);
  input.addEventListener('blur', () => setTimeout(() => (box.hidden = true), 150));
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); box.hidden = true; onSubmit(input.value.trim()); }
    if (e.key === 'Escape') { box.hidden = true; input.blur(); }
  });
}

/* ---------- sheet & views ---------- */
const sheet = $('#sheet');
let viewStack = ['vHome'];
function setSheet(state) {
  sheet.classList.remove('peek', 'half', 'full', 'hidden-sheet'); sheet.classList.add(state);
  document.body.classList.toggle('sheet-half', state === 'half');
  document.body.classList.toggle('sheet-full', state === 'full');
}
function showView(id, { push = true, state } = {}) {
  $$('.view').forEach(v => (v.hidden = v.id !== id));
  if (push && viewStack[viewStack.length - 1] !== id) viewStack.push(id);
  if (id === 'vHome') viewStack = ['vHome'];
  if (state) setSheet(state);
  $('#sheetBody').scrollTop = 0;
}
function back() {
  viewStack.pop(); const id = viewStack[viewStack.length - 1] || 'vHome';
  if (id === 'vHome') { S.place = null; setPlaceMarker(null); }
  showView(id, { push: false, state: id === 'vHome' ? 'peek' : 'half' });
}
$$('[data-back]').forEach(b => (b.onclick = () => { if (viewStack[viewStack.length - 1] === 'vDir') clearRoute(); back(); }));
(() => { // drag handle
  const h = $('#handle'); let y0 = null, moved = false;
  h.addEventListener('pointerdown', e => { y0 = e.clientY; moved = false; h.setPointerCapture(e.pointerId); });
  h.addEventListener('pointermove', e => { if (y0 != null && Math.abs(e.clientY - y0) > 8) moved = true; });
  h.addEventListener('pointerup', e => {
    const dy = e.clientY - y0; y0 = null;
    const order = ['peek', 'half', 'full'], cur = order.find(s => sheet.classList.contains(s)) || 'peek';
    let i = order.indexOf(cur);
    if (!moved) i = cur === 'peek' ? 1 : 0; else i = Math.max(0, Math.min(2, i + (dy < 0 ? 1 : -1)));
    setSheet(order[i]);
  });
})();

/* ---------- home: saved / recent / offline ---------- */
function itemHTML(ico, t, st, extra = '') {
  return `<span class="ico">${ico}</span><span class="tx"><div class="t">${esc(t)}</div>${st ? `<div class="st">${esc(st)}</div>` : ''}</span>${extra}`;
}
function renderHome() {
  const saved = LS.get('saved', []), recent = LS.get('recent', []);
  const sl = $('#savedList'); sl.innerHTML = saved.length ? '' : '<div class="empty">Save places to find them fast, even offline.</div>';
  saved.forEach((p, i) => {
    const b = document.createElement('div'); b.className = 'item'; b.role = 'button';
    b.innerHTML = itemHTML('<span class="ms fill" style="color:#1a73e8">bookmark</span>', p.name, p.address || p.cat, `<button class="icon-btn rm" title="Remove" aria-label="Remove"><span class="ms">close</span></button>`);
    b.onclick = e => { if (e.target.closest('.rm')) { saved.splice(i, 1); LS.set('saved', saved); renderHome(); return; } showPlace(p); };
    sl.appendChild(b);
  });
  const rl = $('#recentList'); rl.innerHTML = recent.length ? '' : '<div class="empty">Your recent searches show up here.</div>';
  recent.slice(0, 8).forEach(p => {
    const b = document.createElement('button'); b.className = 'item';
    b.innerHTML = itemHTML(`<span class="ms">${p.q ? 'search' : 'history'}</span>`, p.name || p.q, p.address || '');
    b.onclick = () => p.q ? ($('#q').value = p.q, submitSearch(p.q)) : showPlace(p);
    rl.appendChild(b);
  });
  const lr = LS.get('lastRoute', null), box = $('#lastRouteBox'); box.innerHTML = '';
  if (lr) {
    const b = document.createElement('button'); b.className = 'item';
    b.innerHTML = itemHTML('<span class="ms" style="color:#188038">route</span>', 'Last route: ' + lr.to.name, `${fmtDur(lr.route.duration)} · ${fmtDist(lr.route.distance)} from ${lr.from.name} · works offline`);
    b.onclick = () => openLastRoute(); box.appendChild(b);
  }
  const ol = $('#offlineList'), areas = LS.get('offline', []);
  ol.innerHTML = areas.length ? '' : '<div class="empty">Use the download button on the map to save an area for offline use.</div>';
  areas.forEach(a => {
    const b = document.createElement('div'); b.className = 'item'; b.role = 'button';
    b.innerHTML = itemHTML('<span class="ms">offline_pin</span>', a.name, `${a.count} tiles · ${(a.bytes / 1048576).toFixed(1)} MB · zoom ≤ ${a.maxZ} · ${new Date(a.ts).toLocaleDateString()}`, `<button class="icon-btn rm" title="Delete all offline tiles"><span class="ms">delete</span></button>`);
    b.onclick = async e => {
      if (e.target.closest('.rm')) { if (!confirm('Delete all downloaded offline map tiles?')) return; await caches.delete(TILE_CACHE); LS.set('offline', []); renderHome(); toast('Offline tiles deleted'); return; }
      map.fitBounds(a.bounds, { padding: 30 });
    };
    ol.appendChild(b);
  });
}

/* ---------- results list ---------- */
const CATS = {
  Restaurants: { q: 'nwr["amenity"~"^(restaurant|fast_food|food_court)$"]', icon: 'restaurant' },
  Gas: { q: 'nwr["amenity"="fuel"]', icon: 'local_gas_station' },
  Coffee: { q: 'nwr["amenity"="cafe"]', icon: 'local_cafe' },
  Groceries: { q: 'nwr["shop"~"^(supermarket|grocery|greengrocer|convenience)$"]', icon: 'local_grocery_store' },
  Hotels: { q: 'nwr["tourism"~"^(hotel|motel|guest_house|hostel)$"]', icon: 'hotel' },
  Parks: { q: 'nwr["leisure"~"^(park|nature_reserve)$"]["name"]', icon: 'park' },
};
function showResults(title, list, { note = '', icon = 'location_on', markers = true } = {}) {
  S.lastResults = list;
  $('#resTitle').textContent = title;
  $('#resNote').hidden = !note; $('#resNote').textContent = note;
  const rl = $('#resList'); rl.innerHTML = list.length ? '' : '<div class="empty">Nothing found here. Try zooming out or another search.</div>';
  const o = searchOrigin();
  list.forEach(p => {
    const b = document.createElement('button'); b.className = 'item';
    const d = p._along != null ? `${fmtDist(p._off)} off route` : fmtDist(hav([o.lon, o.lat], [p.lon, p.lat]));
    const sub = [d, p.cat, p.address].filter(Boolean).join(' · ');
    b.innerHTML = itemHTML(`<span class="ms">${icon}</span>`, p.name, sub);
    b.onclick = () => showPlace(p);
    rl.appendChild(b);
  });
  clearPOIs();
  if (markers) list.forEach(p => {
    const el = document.createElement('div'); el.className = 'poi-dot'; el.innerHTML = `<span class="ms fill">${icon}</span>`; el.title = p.name;
    el.onclick = e => { e.stopPropagation(); showPlace(p); };
    poiMarkers.push(new maplibregl.Marker({ element: el }).setLngLat([p.lon, p.lat]).addTo(map));
  });
  showView('vResults', { state: 'half' });
  if (list.length > 1 && !S.routes.length) {
    const b = new maplibregl.LngLatBounds(); list.forEach(p => b.extend([p.lon, p.lat]));
    map.fitBounds(b, { padding: fitPad(), maxZoom: 15 });
  }
}
function fitPad() {
  return isMobile() ? { top: 130, bottom: Math.round(innerHeight * 0.5), left: 40, right: 40 } : { top: 80, bottom: 60, left: 440, right: 60 };
}
async function submitSearch(q) {
  if (!q) return;
  $('#suggest').hidden = true; $('#q').blur();
  if (!S.online) { const l = localMatches(q); showResults('Saved & recent', l, { note: 'Offline — showing saved and recent places only', markers: true }); return; }
  addRecentQuery(q);
  showResults('Searching…', [], { markers: false });
  $('#resList').innerHTML = '<div class="empty">Searching…</div>';
  try {
    const res = await geocode(q, { submit: true, limit: 10 });
    if (res && res.length === 1) return showPlace(res[0]);
    showResults(`Results for “${q}”`, res || [], { note: res?.length ? (S.me ? 'Closest to you first' : 'Closest to the map center first') : '' });
  } catch (e) {
    $('#resTitle').textContent = `Results for “${q}”`;
    $('#resList').innerHTML = `<div class="note err search-err"><span>Couldn't search right now.</span><button class="act primary" type="button" id="btnSearchRetry"><span class="ms">refresh</span>Retry</button></div>`;
    $('#btnSearchRetry').onclick = () => submitSearch(q);
  }
}

/* ---------- Overpass (nearby + place details) ---------- */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
async function overpass(q) {
  let err;
  for (const ep of OVERPASS) {
    try {
      const r = await ovQ(() => fetchT(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, 15000));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const txt = await r.text(); if (txt.trim()[0] !== '{') throw new Error('bad response');
      return JSON.parse(txt);
    } catch (e) { err = e; }
  }
  throw err || new Error('Overpass unavailable');
}
function elToPlace(e, cat) {
  const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
  const addr = [[t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), t['addr:city']].filter(Boolean).join(', ');
  return { name: t.name || t.brand || PRETTY(t.amenity || t.shop || t.tourism || t.leisure), lat, lon, address: addr, cat: PRETTY(t.cuisine ? `${t.cuisine.split(';')[0]} ${t.amenity}` : (t.amenity || t.shop || t.tourism || t.leisure || cat)), tags: t, osm: { type: e.type[0].toUpperCase(), id: e.id } };
}
async function nearby(cat, { alongRoute = !!S.routes.length } = {}) {
  const C = CATS[cat]; if (!C) return toast('Unknown category: ' + cat);
  if (!S.online) return toast('Nearby search needs a connection — you are offline');
  $$('.chip[data-cat]').forEach(c => c.classList.toggle('active', c.dataset.cat === cat));
  let area, title, route = alongRoute && S.routes[S.sel];
  if (route) {
    const b = new maplibregl.LngLatBounds(); route.geometry.coordinates.forEach(p => b.extend(p));
    const pad = 0.01; area = `(${(b.getSouth() - pad).toFixed(5)},${(b.getWest() - pad).toFixed(5)},${(b.getNorth() + pad).toFixed(5)},${(b.getEast() + pad).toFixed(5)})`;
    title = `${cat} along your route`;
  } else if (map.getZoom() >= 12) {
    const b = map.getBounds(); area = `(${b.getSouth().toFixed(5)},${b.getWest().toFixed(5)},${b.getNorth().toFixed(5)},${b.getEast().toFixed(5)})`;
    title = `${cat} in this area`;
  } else { const c = map.getCenter(); area = `(around:5000,${c.lat.toFixed(5)},${c.lng.toFixed(5)})`; title = `${cat} near the map center`; }
  showResults('Searching ' + cat.toLowerCase() + '…', [], { markers: false, icon: C.icon });
  $('#resList').innerHTML = '<div class="empty">Looking up OpenStreetMap…</div>';
  try {
    const j = await overpass(`[out:json][timeout:25];${C.q}${area};out center tags ${route ? 400 : 80};`);
    let list = j.elements.map(e => elToPlace(e, cat)).filter(p => p.lat != null);
    if (route) {
      const prep = prepRoute(route);
      list = list.map(p => { const s = snapTo(prep, [p.lon, p.lat]); return { ...p, _off: s.off, _along: s.along }; })
        .filter(p => p._off < 1500).sort((a, b) => a._along - b._along).slice(0, 40);
    } else {
      const c = map.getCenter();
      list.sort((a, b) => hav([c.lng, c.lat], [a.lon, a.lat]) - hav([c.lng, c.lat], [b.lon, b.lat])); list = list.slice(0, 40);
    }
    showResults(title, list, { icon: C.icon, note: route ? 'Within ~1.5 km of your route, in driving order. Prices are not in OpenStreetMap.' : '' });
    return list;
  } catch (e) {
    $('#resList').innerHTML = `<div class="note err">Couldn't reach the Overpass API (${esc(e.message)}). It is a free shared service and may be busy — try again in a minute.</div>`;
    return [];
  }
}
async function fetchTags(p) {
  if (!S.online) return null;
  try {
    let q;
    if (p.osm) q = `[out:json][timeout:10];${{ N: 'node', W: 'way', R: 'relation' }[p.osm.type]}(${p.osm.id});out tags;`;
    else q = `[out:json][timeout:10];nwr(around:40,${p.lat},${p.lon})["name"="${p.name.replace(/"/g, '\\"')}"];out tags 1;`;
    const j = await overpass(q); return j.elements[0]?.tags || null;
  } catch { return null; }
}

/* ---------- place card ---------- */
function isSaved(p) { return LS.get('saved', []).some(x => x.name === p.name && Math.abs(x.lat - p.lat) < 1e-5); }
function hoursHTML(oh) {
  return `<ul class="hours">${oh.split(';').map(s => `<li>${esc(s.trim())}</li>`).join('')}</ul>`;
}
function renderPlaceInfo(p) {
  const t = p.tags || {}, rows = [];
  if (p.address) rows.push(['location_on', esc(p.address)]);
  if (t.opening_hours) rows.push(['schedule', hoursHTML(t.opening_hours)]);
  const phone = t.phone || t['contact:phone'];
  if (phone) rows.push(['call', phone.split(';').map(ph => `<a href="tel:${esc(ph.trim())}">${esc(ph.trim())}</a>`).join('<br>')]);
  const web = t.website || t['contact:website'] || t.url;
  if (web) { const u = /^https?:/.test(web) ? web : 'https://' + web; rows.push(['public', `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</a>`]); }
  if (t.cuisine) rows.push(['restaurant_menu', esc(PRETTY(t.cuisine.replace(/;/g, ', ')))]);
  if (t.wheelchair) rows.push(['accessible', 'Wheelchair: ' + esc(t.wheelchair)]);
  if (t.brand && t.brand !== p.name) rows.push(['storefront', esc(t.brand)]);
  rows.push(['my_location', `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`]);
  if (p.osm) rows.push(['map', `<a href="https://www.openstreetmap.org/${{ N: 'node', W: 'way', R: 'relation' }[p.osm.type]}/${p.osm.id}" target="_blank" rel="noopener">View or edit on OpenStreetMap</a>`]);
  $('#pInfo').innerHTML = rows.map(([i, h]) => `<div class="p-row"><span class="ms">${i}</span><div>${h}</div></div>`).join('');
}
async function showPlace(p, { fly = true, recent = true } = {}) {
  S.place = p;
  $('#pName').textContent = p.name;
  $('#pCat').textContent = [p.cat, p._along != null ? fmtDist(p._off) + ' off your route' : ''].filter(Boolean).join(' · ');
  $('#pSaveTxt').textContent = isSaved(p) ? 'Saved' : 'Save';
  $('#pSave .ms').classList.toggle('fill', isSaved(p));
  $('#pDir').innerHTML = S.routes.length && S.B ? '<span class="ms fill">add_location_alt</span>Add stop' : '<span class="ms fill">directions</span>Directions';
  renderPlaceInfo(p);
  setPlaceMarker(p);
  showView('vPlace', { state: 'half' });
  if (recent) addRecent(p);
  if (fly && !S.nav) {
    if (p.extent) map.fitBounds([[p.extent[0], p.extent[3]], [p.extent[2], p.extent[1]]], { padding: fitPad(), maxZoom: 16 });
    else map.flyTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), 15), offset: isMobile() ? [0, -Math.round(innerHeight * 0.22)] : [200, 0] });
  }
  if (!p.tags && S.online) {
    const tags = await fetchTags(p);
    if (tags && S.place === p) { p.tags = tags; if (!p.address) p.address = [[tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' '), tags['addr:city']].filter(Boolean).join(', '); renderPlaceInfo(p); }
  }
}
$('#btnClosePlace').onclick = () => { S.place = null; setPlaceMarker(null); showView('vHome', { state: 'peek' }); };
$('#pSave').onclick = () => {
  const p = S.place; if (!p) return;
  let saved = LS.get('saved', []);
  if (isSaved(p)) saved = saved.filter(x => !(x.name === p.name && Math.abs(x.lat - p.lat) < 1e-5));
  else saved.unshift({ name: p.name, lat: p.lat, lon: p.lon, address: p.address || '', cat: p.cat || '', tags: p.tags || null, osm: p.osm || null });
  LS.set('saved', saved); renderHome(); showPlace(p, { fly: false, recent: false }); toast(isSaved(p) ? 'Saved — available offline' : 'Removed from saved');
};
function shareURL(p) {
  const z = Math.max(map.getZoom(), 15).toFixed(2);
  return `${location.origin}${location.pathname}#${z}/${p.lat.toFixed(5)}/${p.lon.toFixed(5)}&p=${encodeURIComponent(p.name)}`;
}
$('#pShare').onclick = async () => {
  const p = S.place; if (!p) return; const url = shareURL(p);
  try { if (navigator.share && isMobile()) { await navigator.share({ title: p.name, text: p.name + ' on Destin Time', url }); return; } } catch {}
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { prompt('Copy this link', url); }
};
$('#pDir').onclick = () => {
  const p = S.place; if (!p) return;
  if (S.routes.length && S.B) { S.via = [...S.via, p]; setAB(); showView('vDir', { state: 'half' }); route(); toast('Stop added: ' + p.name); }
  else openDirections(p);
};
$('#pAsk').onclick = () => { openAI(); sendAI("How's this place?"); };

/* map clicks: POI labels and long-press drop pin */
map.on('click', e => {
  if (S.nav) return;
  const layers = (map.getStyle().layers || []).filter(l => /poi|transit|airport|aerodrome/.test(l.id) && l.type === 'symbol').map(l => l.id);
  const f = layers.length ? map.queryRenderedFeatures(e.point, { layers }).find(f => f.properties.name) : null;
  if (f) {
    const [lon, lat] = f.geometry.type === 'Point' ? f.geometry.coordinates : [e.lngLat.lng, e.lngLat.lat];
    showPlace({ name: f.properties['name:latin'] || f.properties.name, lat, lon, cat: PRETTY(f.properties.subclass || f.properties.class), address: '' }, { fly: false });
  }
});
map.on('contextmenu', async e => {
  if (S.nav) return;
  const { lat, lng } = e.lngLat;
  const p = { name: 'Dropped pin', lat, lon: lng, cat: 'Pinned location', address: '' };
  showPlace(p, { fly: false, recent: false });
  if (S.online) try { const r = await reverse(lat, lng); if (S.place === p) { p.address = [r.name !== 'Dropped pin' ? r.name : '', r.address].filter(Boolean).join(', '); renderPlaceInfo(p); } } catch {}
});

/* ---------- directions ---------- */
const OSRM = {
  driving: ['https://router.project-osrm.org/route/v1/driving/', 'https://routing.openstreetmap.de/routed-car/route/v1/driving/'],
  foot: ['https://routing.openstreetmap.de/routed-foot/route/v1/driving/'],
  bike: ['https://routing.openstreetmap.de/routed-bike/route/v1/driving/'],
};
function setAB() {
  $('#inA').value = S.A ? S.A.name : '';
  $('#inB').value = S.B ? S.B.name + (S.via.length ? `  (+${S.via.length} stop${S.via.length > 1 ? 's' : ''})` : '') : '';
}
async function openDirections(dest, from) {
  S.B = dest || S.B; S.via = [];
  if (from) S.A = from;
  else if (!S.A) S.A = S.me ? { name: 'Your location', lat: S.me.lat, lon: S.me.lon, isMe: true } : null;
  setAB(); showView('vDir', { state: 'half' });
  if (!S.A) {
    $('#routeStatus').hidden = false; $('#routeStatus').className = 'note'; $('#routeStatus').textContent = 'Finding your location… or type a starting point.';
    const me = await locateOnce(false);
    if (me && !S.A) S.A = { name: 'Your location', lat: me.lat, lon: me.lon, isMe: true };
    setAB();
    if (!S.A) { $('#routeStatus').textContent = 'Choose a starting point.'; $('#inA').focus(); return; }
  }
  route();
}
function maneuverIcon(m) {
  const t = m.type, mod = m.modifier || '';
  if (t === 'arrive') return 'flag';
  if (t === 'depart') return 'navigation';
  if (t === 'roundabout' || t === 'rotary' || t === 'roundabout turn') return 'roundabout_right';
  if (t === 'merge') return 'merge';
  if (t === 'fork') return mod.includes('left') ? 'fork_left' : 'fork_right';
  if (t === 'on ramp' || t === 'off ramp') return mod.includes('left') ? 'ramp_left' : 'ramp_right';
  return { 'left': 'turn_left', 'right': 'turn_right', 'slight left': 'turn_slight_left', 'slight right': 'turn_slight_right', 'sharp left': 'turn_sharp_left', 'sharp right': 'turn_sharp_right', 'uturn': 'u_turn_left', 'straight': 'straight' }[mod] || 'straight';
}
const ORD = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
function instr(st, isLastLeg = true) {
  const m = st.maneuver, mod = m.modifier || '', road = st.name || st.ref || '';
  const onto = road ? ` onto ${road}` : '';
  switch (m.type) {
    case 'depart': return `Head ${compass(m.bearing_after || 0)}${road ? ' on ' + road : ''}`;
    case 'arrive': return isLastLeg ? 'Arrive at your destination' + (mod && mod !== 'straight' ? `, on the ${mod.replace('slight ', '')}` : '') : 'Arrive at your stop';
    case 'merge': return `Merge ${mod.replace('slight ', '')}${onto}`.replace('Merge  ', 'Merge ');
    case 'on ramp': return `Take the ramp${mod ? ' on the ' + mod.replace('slight ', '') : ''}${onto}`;
    case 'off ramp': return `Take the exit${mod ? ' on the ' + mod.replace('slight ', '') : ''}${st.exits ? ' ' + st.exits : ''}${st.destinations ? ' toward ' + st.destinations.split(':').pop().trim() : onto}`;
    case 'fork': return `Keep ${mod.replace('slight ', '')} at the fork${onto}`;
    case 'end of road': return `Turn ${mod}${onto}`;
    case 'roundabout': case 'rotary': return `At the roundabout, take the ${ORD(m.exit || 1)} exit${onto}`;
    case 'exit roundabout': case 'exit rotary': return `Exit the roundabout${onto}`;
    case 'new name': case 'continue': return mod === 'uturn' ? `Make a U-turn${onto}` : (mod && mod !== 'straight' ? `Keep ${mod.replace('slight ', '')}${onto}` : `Continue${onto || ' straight'}`);
    case 'notification': case 'use lane': return `Continue${onto || ' straight'}`;
    default: return mod === 'uturn' ? `Make a U-turn${onto}` : mod === 'straight' ? `Continue straight${onto}` : `Turn ${mod}${onto}`;
  }
}
async function route({ keepNav = false, fromPos = null } = {}) {
  const st = $('#routeStatus');
  if (!S.A || !S.B) return;
  const pts = [fromPos || S.A, ...S.via, S.B];
  if (!S.online) {
    const lr = LS.get('lastRoute', null);
    if (lr && lr.to.name === S.B.name) return openLastRoute();
    st.hidden = false; st.className = 'note err'; st.textContent = 'You are offline. Directions need a connection; your last route stays available from Home.'; return;
  }
  st.hidden = false; st.className = 'note'; st.textContent = 'Finding the best routes…';
  if (!keepNav) { $('#routeList').innerHTML = ''; $('#steps').innerHTML = ''; $('#routeActions').hidden = true; }
  const coords = pts.map(p => `${(+p.lon).toFixed(6)},${(+p.lat).toFixed(6)}`).join(';');
  const qs = `?overview=full&geometries=geojson&steps=true&alternatives=${pts.length === 2 ? 'true' : 'false'}`;
  let data, err;
  for (const base of OSRM[S.mode]) {
    try {
      data = await osrmQ(() => getJSON(base + coords + qs, {}, 15000));
      if (data.code !== 'Ok') throw new Error(data.message || data.code); break;
    } catch (e) { err = e; data = null; }
  }
  if (!data) { st.className = 'note err'; st.textContent = `Couldn't get directions (${err?.message || 'network error'}). The free routing servers may be busy — try again shortly.`; return null; }
  st.hidden = true;
  S.routes = data.routes.slice(0, 3); S.sel = 0; S.routeFromCache = false;
  if (!keepNav) { renderRoutes(); drawRoutes(); fitRoute(); }
  saveLastRoute();
  return S.routes[0];
}
function saveLastRoute() {
  const r = S.routes[S.sel]; if (!r) return;
  const slim = { distance: r.distance, duration: r.duration, geometry: r.geometry, legs: r.legs.map(l => ({ summary: l.summary, distance: l.distance, duration: l.duration, steps: l.steps.map(s => ({ distance: s.distance, duration: s.duration, name: s.name, ref: s.ref, exits: s.exits, destinations: s.destinations, maneuver: { type: s.maneuver.type, modifier: s.maneuver.modifier, bearing_after: s.maneuver.bearing_after, exit: s.maneuver.exit, location: s.maneuver.location } })) })) };
  const strip = p => ({ name: p.name, lat: p.lat, lon: p.lon, isMe: !!p.isMe });
  LS.set('lastRoute', { from: strip(S.A), to: strip(S.B), via: S.via.map(strip), mode: S.mode, route: slim, ts: Date.now() });
  renderHome();
}
function openLastRoute() {
  const lr = LS.get('lastRoute', null); if (!lr) return;
  S.A = lr.from; S.B = lr.to; S.via = lr.via || []; S.mode = lr.mode; S.routes = [lr.route]; S.sel = 0; S.routeFromCache = true;
  $$('.mode').forEach(m => m.classList.toggle('active', m.dataset.mode === S.mode));
  setAB(); showView('vDir', { state: 'half' });
  const st = $('#routeStatus'); st.hidden = false; st.className = 'note'; st.textContent = `Saved route from ${new Date(lr.ts).toLocaleString()} — works offline. Traffic and closures may have changed.`;
  renderRoutes(); drawRoutes(); fitRoute();
}
function routeVia(r) { return r.legs.map(l => l.summary).filter(Boolean).join(' · ') || ''; }
function renderRoutes() {
  const box = $('#routeList'); box.innerHTML = '';
  S.routes.forEach((r, i) => {
    const b = document.createElement('button'); b.className = 'route' + (i === S.sel ? ' sel' : '');
    b.innerHTML = `<div><div class="r-time">${fmtDur(r.duration)}</div><div class="r-sub">${fmtDur(r.duration)} · ${fmtDist(r.distance)}${routeVia(r) ? ' · via ' + esc(routeVia(r)) : ''}</div></div><div class="r-arr">${arriveAt(r.duration)}${i === 0 ? '<div class="r-sub">Best route</div>' : ''}</div>`;
    b.onclick = () => selectRoute(i);
    box.appendChild(b);
  });
  $('#routeActions').hidden = !S.routes.length;
  $('#btnSim').innerHTML = `<span class="ms">play_circle</span>Simulate ${S.mode === 'driving' ? 'drive' : S.mode === 'bike' ? 'ride' : 'walk'}`;
  renderSteps();
}
function renderSteps() {
  const r = S.routes[S.sel], box = $('#steps'); box.innerHTML = '';
  if (!r) return;
  r.legs.forEach((leg, li) => leg.steps.forEach(st => {
    const d = document.createElement('div'); d.className = 'step';
    d.innerHTML = `<span class="ms">${maneuverIcon(st.maneuver)}</span><div><div>${esc(instr(st, li === r.legs.length - 1))}</div>${st.distance > 0 ? `<div class="sd">${fmtDist(st.distance)}</div>` : ''}</div>`;
    d.onclick = () => map.flyTo({ center: st.maneuver.location, zoom: 17 });
    box.appendChild(d);
  }));
}
function selectRoute(i) { S.sel = i; renderRoutes(); drawRoutes(); saveLastRoute(); }
function fitRoute() {
  const r = S.routes[S.sel]; if (!r) return;
  const b = new maplibregl.LngLatBounds(); r.geometry.coordinates.forEach(p => b.extend(p));
  map.fitBounds(b, { padding: fitPad(), maxZoom: 16, duration: 600 });
}
function addRouteLayers() {
  if (map.getSource('rt')) return;
  map.addSource('rt', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addSource('ends', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id: 'rt-alt-case', type: 'line', source: 'rt', filter: ['==', ['get', 'sel'], 0], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#7c9bd6', 'line-width': 9 } });
  map.addLayer({ id: 'rt-alt', type: 'line', source: 'rt', filter: ['==', ['get', 'sel'], 0], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#bccff5', 'line-width': 6 } });
  map.addLayer({ id: 'rt-case', type: 'line', source: 'rt', filter: ['==', ['get', 'sel'], 1], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#174ea6', 'line-width': 10 } });
  map.addLayer({ id: 'rt-line', type: 'line', source: 'rt', filter: ['all', ['==', ['get', 'sel'], 1], ['!=', ['get', 'mode'], 'foot']], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['match', ['get', 'mode'], 'bike', '#0f9d58', '#4285f4'], 'line-width': 6 } });
  map.addLayer({ id: 'rt-walk', type: 'line', source: 'rt', filter: ['all', ['==', ['get', 'sel'], 1], ['==', ['get', 'mode'], 'foot']], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#8ab4f8', 'line-width': 6, 'line-dasharray': [0.2, 1.6] } });
  map.addLayer({ id: 'ends', type: 'circle', source: 'ends', paint: { 'circle-radius': ['match', ['get', 'k'], 'a', 7, 6], 'circle-color': ['match', ['get', 'k'], 'a', '#ffffff', 'v', '#fbbc04', '#ea4335'], 'circle-stroke-color': ['match', ['get', 'k'], 'a', '#5f6368', '#ffffff'], 'circle-stroke-width': 3 } });
  if (!S._altClick) { S._altClick = 1; map.on('click', 'rt-alt', e => { const i = e.features[0]?.properties.i; if (i != null && !S.nav) selectRoute(+i); }); }
}
function drawRoutes() {
  if (!map.getSource('rt')) return;
  const feats = S.routes.map((r, i) => ({ type: 'Feature', properties: { i, sel: i === S.sel ? 1 : 0, mode: S.mode }, geometry: r.geometry }));
  feats.sort((a, b) => a.properties.sel - b.properties.sel);
  map.getSource('rt').setData({ type: 'FeatureCollection', features: feats });
  const ends = [];
  if (S.routes.length) {
    const c = S.routes[S.sel].geometry.coordinates;
    ends.push({ type: 'Feature', properties: { k: 'a' }, geometry: { type: 'Point', coordinates: c[0] } });
    S.via.forEach(v => ends.push({ type: 'Feature', properties: { k: 'v' }, geometry: { type: 'Point', coordinates: [v.lon, v.lat] } }));
    ends.push({ type: 'Feature', properties: { k: 'b' }, geometry: { type: 'Point', coordinates: c[c.length - 1] } });
  }
  map.getSource('ends').setData({ type: 'FeatureCollection', features: ends });
}
function clearRoute() { S.routes = []; S.via = []; drawRoutes(); $('#routeList').innerHTML = ''; $('#steps').innerHTML = ''; $('#routeActions').hidden = true; }
$$('.mode').forEach(b => (b.onclick = () => { S.mode = b.dataset.mode; $$('.mode').forEach(m => m.classList.toggle('active', m === b)); route(); }));
$('#btnSwap').onclick = () => { [S.A, S.B] = [S.B, S.A]; S.via.reverse(); setAB(); route(); };
const myLocOpt = () => [{ name: 'Your location', _icon: 'my_location', isMe: true }];
async function pickAB(which, p) {
  $('#abSuggest').hidden = true;
  if (p.q) { const r = await geocode(p.q, { submit: true, limit: 1 }).catch(() => null); p = r?.[0]; if (!p) return toast('Place not found'); }
  if (p.isMe) { const me = S.me || await locateOnce(false); if (!me) return; p = { name: 'Your location', lat: me.lat, lon: me.lon, isMe: true }; }
  S[which] = p; if (which === 'B') S.via = []; setAB(); if (!p.isMe) addRecent(p);
  if (S.A && S.B) route(); else $(which === 'A' ? '#inB' : '#inA').focus();
}
['A', 'B'].forEach(w => wireAutocomplete($('#in' + w), $('#abSuggest'), {
  onPick: p => pickAB(w, p), extra: myLocOpt,
  onSubmit: async q => { if (!q) return; try { const r = await geocode(q, { submit: true, limit: 1 }); if (r?.[0]) pickAB(w, r[0]); else toast('Place not found'); } catch { toast(S.online ? 'Search failed' : 'Offline'); } }
}));
$('#btnDirTop').onclick = () => openDirections(S.place || null);

/* ---------- navigation ---------- */
function prepRoute(r) {
  const c = r.geometry.coordinates, cum = [0];
  for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + hav(c[i - 1], c[i]));
  const total = cum[cum.length - 1] || 1;
  const steps = [], legLast = [];
  r.legs.forEach((l, li) => l.steps.forEach(s => { steps.push(s); legLast.push(li === r.legs.length - 1); }));
  const k = total / (r.distance || total), starts = []; let acc = 0;
  steps.forEach(s => { starts.push(acc * k); acc += s.distance; });
  return { r, c, cum, total, steps, starts, legLast, last: 0 };
}
function snapTo(P, pt, hint = null) {
  const c = P.c, lat0 = rad(pt[1]), kx = R * Math.cos(lat0) * Math.PI / 180, ky = R * Math.PI / 180;
  let best = { off: Infinity, along: 0, i: 0, p: c[0] };
  const lo = hint != null ? Math.max(0, hint - 30) : 0, hi = hint != null ? Math.min(c.length - 1, hint + 400) : c.length - 1;
  for (let i = lo; i < hi; i++) {
    const ax = (c[i][0] - pt[0]) * kx, ay = (c[i][1] - pt[1]) * ky, bx = (c[i + 1][0] - pt[0]) * kx, by = (c[i + 1][1] - pt[1]) * ky;
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? -(ax * dx + ay * dy) / L : 0; t = Math.max(0, Math.min(1, t));
    const px = ax + t * dx, py = ay + t * dy, d = Math.hypot(px, py);
    if (d < best.off) best = { off: d, i, along: P.cum[i] + t * (P.cum[i + 1] - P.cum[i]), p: [c[i][0] + t * (c[i + 1][0] - c[i][0]), c[i][1] + t * (c[i + 1][1] - c[i][1])] };
  }
  if (hint != null && best.off > 80) return snapTo(P, pt, null);
  return best;
}
function pointAt(P, along) {
  const cum = P.cum; along = Math.max(0, Math.min(P.total, along));
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= along) lo = m; else hi = m; }
  const seg = cum[hi] - cum[lo] || 1, t = (along - cum[lo]) / seg, a = P.c[lo], b = P.c[hi];
  return { p: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], i: lo, brg: bearing(a, b) };
}
function speak(text) {
  if (!S.voice || !('speechSynthesis' in window)) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = navigator.language || 'en-US'; u.rate = 1.02; speechSynthesis.speak(u); } catch {}
}
function startNav({ sim = false } = {}) {
  const r = S.routes[S.sel]; if (!r) return;
  const P = prepRoute(r);
  S.nav = { P, sim, step: 0, spoken: {}, offCount: 0, lastReroute: 0, along: 0, heading: 0, follow: true, arrived: false };
  document.body.classList.add('navigating');
  $('#navBanner').hidden = false; $('#navBar').hidden = false; $('#ai').hidden = true;
  $('#voiceIco').textContent = S.voice ? 'volume_up' : 'volume_off';
  clearPOIs(); setPlaceMarker(null);
  try { screen.orientation?.lock?.('portrait').catch(() => {}); } catch {}
  try { navigator.wakeLock?.request('screen').then(l => (S.nav && (S.nav.lock = l))).catch(() => {}); } catch {}
  const first = P.steps[0];
  speak(instr(first) + (P.steps[1] ? `, then ${instr(P.steps[1], P.legLast[1]).replace(/^\w/, c => c.toLowerCase())}` : ''));
  if (sim) startSim();
  else {
    if (!navigator.geolocation) { toast('No GPS here — simulating instead'); S.nav.sim = true; startSim(); return; }
    startWatch();
    if (S.me) navUpdate({ lat: S.me.lat, lon: S.me.lon, heading: S.me.heading });
    else { const s = P.c[0]; navUpdate({ lat: s[1], lon: s[0], heading: null, fake: true }); }
  }
}
function startSim() {
  const n = S.nav; const mps = { driving: 17, bike: 5.5, foot: 1.5 }[S.mode] || 15;
  const speedup = +(new URLSearchParams(location.search).get('simspeed') || (S.mode === 'driving' ? 4 : 8));
  let last = performance.now(); n.along = 0;
  n.simT = setInterval(() => {
    if (!S.nav) return;
    const now = performance.now(), dt = (now - last) / 1000; last = now;
    n.along = Math.min(n.P.total, n.along + mps * speedup * dt);
    const pa = pointAt(n.P, n.along), ahead = pointAt(n.P, n.along + 25);
    navUpdate({ lat: pa.p[1], lon: pa.p[0], heading: bearing(pa.p, ahead.p) || pa.brg, simAlong: n.along });
  }, 250);
}
function navUpdate(pos) {
  const n = S.nav; if (!n) return;
  const P = n.P, pt = [pos.lon, pos.lat];
  const sn = pos.simAlong != null ? { off: 0, along: pos.simAlong, i: pointAt(P, pos.simAlong).i, p: pt } : snapTo(P, pt, P.last);
  P.last = sn.i;
  // off-route → reroute (real GPS only)
  if (!n.sim && !pos.fake && S.online && sn.off > 60 && (pos.acc == null || pos.acc < 60)) {
    if (++n.offCount >= 2 && Date.now() - n.lastReroute > 10000) { n.lastReroute = Date.now(); n.offCount = 0; reroute(pos); }
  } else n.offCount = 0;
  const along = sn.along; n.along = along;
  const heading = pos.heading != null ? pos.heading : pointAt(P, along).brg;
  n.heading = heading;
  updateMe(pos.lat, pos.lon, heading);
  // current step
  let i = n.step; while (i + 1 < P.steps.length && P.starts[i + 1] <= along + 3) i++;
  n.step = i;
  const next = P.steps[i + 1], toNext = next ? P.starts[i + 1] - along : P.total - along;
  const remain = Math.max(0, P.total - along);
  // remaining time from step durations
  const cur = P.steps[i], curFrac = cur.distance ? Math.max(0, Math.min(1, (P.starts[i] + cur.distance * (P.total / (P.r.distance || P.total)) - along) / (cur.distance * (P.total / (P.r.distance || P.total))))) : 0;
  let tLeft = cur.duration * curFrac; for (let j = i + 1; j < P.steps.length; j++) tLeft += P.steps[j].duration;
  n.tLeft = tLeft; n.remain = remain;
  // banner
  const tgt = next || { maneuver: { type: 'arrive' } };
  $('#nbIcon').textContent = maneuverIcon(tgt.maneuver);
  $('#nbDist').textContent = fmtDist(toNext);
  $('#nbText').textContent = next ? instr(next, P.legLast[i + 1]) : 'Arrive at your destination';
  const then = P.steps[i + 2];
  $('#nbThen').hidden = !(then && next && next.distance < 400);
  if (then) $('#nbThen').innerHTML = `Then <span class="ms" style="font-size:18px">${maneuverIcon(then.maneuver)}</span> ${esc(instr(then, P.legLast[i + 2]))}`;
  $('#nvEta').textContent = fmtDur(tLeft);
  $('#nvSub').textContent = `${fmtDist(remain)} · ${arriveAt(tLeft)}`;
  // voice prompts
  if (next) {
    const k = n.spoken[i + 1] || (n.spoken[i + 1] = {});
    const far = S.mode === 'driving' ? (MILES ? 805 : 1000) : 250, near = S.mode === 'driving' ? 160 : 40;
    const txt = instr(next, P.legLast[i + 1]);
    if (toNext <= 25 && !k.now) { k.now = k.near = k.far = 1; speak(txt); }
    else if (toNext <= near && !k.near) { k.near = k.far = 1; speak(`In ${spokenDist(toNext)}, ${txt.replace(/^\w/, c => c.toLowerCase())}`); }
    else if (toNext <= far && toNext > near * 2 && !k.far && next.maneuver.type !== 'arrive') { k.far = 1; speak(`In ${spokenDist(toNext)}, ${txt.replace(/^\w/, c => c.toLowerCase())}`); }
  }
  if (remain < 20 && !n.arrived) {
    n.arrived = true; speak('You have arrived at your destination');
    $('#nbText').textContent = 'You have arrived'; $('#nbDist').textContent = S.B?.name || '';
    $('#nvEta').textContent = 'Arrived'; clearInterval(n.simT);
  }
  // camera: heading-up and tilted
  if (n.follow) map.easeTo({ center: [pos.lon, pos.lat], bearing: heading, pitch: 58, zoom: S.mode === 'driving' ? 16.6 : 17.5, duration: n.sim ? 260 : 900, easing: t => t, offset: [0, Math.round(innerHeight * 0.18)] });
}
async function reroute(pos) {
  toast('Rerouting…'); speak('Rerouting');
  const from = { name: 'Your location', lat: pos.lat, lon: pos.lon, isMe: true };
  const r = await route({ keepNav: true, fromPos: from });
  if (r && S.nav) { S.A = from; S.sel = 0; drawRoutes(); renderRoutes(); S.nav.P = prepRoute(r); S.nav.step = 0; S.nav.spoken = {}; }
}
function endNav() {
  const n = S.nav; if (!n) return;
  clearInterval(n.simT); try { n.lock?.release(); } catch {} try { speechSynthesis.cancel(); } catch {}
  S.nav = null; document.body.classList.remove('navigating');
  $('#navBanner').hidden = true; $('#navBar').hidden = true;
  map.easeTo({ pitch: 0, bearing: 0, duration: 600 }); fitRoute();
}
$('#btnStart').onclick = () => startNav({ sim: false });
$('#btnSim').onclick = () => startNav({ sim: true });
$('#btnEndNav').onclick = endNav;
$('#btnRecenter').onclick = () => { if (S.nav) S.nav.follow = true; };
$('#btnVoice').onclick = () => { S.voice = !S.voice; LS.set('voice', S.voice); $('#voiceIco').textContent = S.voice ? 'volume_up' : 'volume_off'; if (!S.voice) try { speechSynthesis.cancel(); } catch {} };
map.on('dragstart', () => { if (S.nav) S.nav.follow = false; });

/* ---------- avatar picker ---------- */
function renderAvatars() {
  const g = $('#avatarGrid'); g.innerHTML = '';
  Object.entries(AVATARS).forEach(([k, a]) => {
    const b = document.createElement('button'); b.className = 'av' + (k === S.avatar ? ' sel' : '');
    b.innerHTML = a.svg + `<span>${a.label}</span>`;
    b.onclick = () => { S.avatar = k; LS.set('avatar', k); renderAvatars(); refreshAvatar(); };
    g.appendChild(b);
  });
}
$('#btnAvatar').onclick = () => { renderAvatars(); $('#dlgAvatar').showModal(); };

/* ---------- layers ---------- */
$('#btnLayers').onclick = e => { e.stopPropagation(); $('#layersPop').hidden = !$('#layersPop').hidden; };
$$('.layer-opt').forEach(b => (b.onclick = () => { applyStyle(b.dataset.style); $('#layersPop').hidden = true; }));
document.addEventListener('click', e => { if (!e.target.closest('#layersPop,#btnLayers')) $('#layersPop').hidden = true; });

/* ---------- top search ---------- */
wireAutocomplete($('#q'), $('#suggest'), {
  onPick: p => { $('#suggest').hidden = true; $('#q').blur(); if (p.q) { $('#q').value = p.q; return submitSearch(p.q); } $('#q').value = p.name; showPlace(p); },
  onSubmit: submitSearch,
});
$('#q').addEventListener('input', () => ($('#btnClear').hidden = !$('#q').value));
$('#btnClear').onclick = () => { $('#q').value = ''; $('#btnClear').hidden = true; clearPOIs(); S.place = null; setPlaceMarker(null); showView('vHome', { state: 'peek' }); };
$('#btnMenu').onclick = () => { if (!S.routes.length) { clearPOIs(); S.place = null; setPlaceMarker(null); } showView('vHome', { state: 'half' }); };
$$('.chip[data-cat]').forEach(c => (c.onclick = () => nearby(c.dataset.cat, { alongRoute: false })));
$('#btnLocate').onclick = () => {
  if (S.nav) { S.nav.follow = true; return; }
  if (S.me && Date.now() - S.me.t < 15000) map.flyTo({ center: [S.me.lon, S.me.lat], zoom: Math.max(map.getZoom(), 15) });
  else locateOnce(true);
};

/* ---------- offline: status + area download ---------- */
const TILE_CACHE = 'destin-tiles-v1', MAP_CACHE = 'destin-map-v1';
const MAX_TILES = 3000, MAX_BYTES = 50 * 1048576, PAR = 4, EST_TILE = 90 * 1024;
function setOnline(v) {
  S.online = v; $('#offlineBadge').hidden = v;
  document.body.classList.toggle('offline', !v);
}
addEventListener('online', () => { setOnline(true); toast('Back online'); });
addEventListener('offline', () => setOnline(false));
setOnline(navigator.onLine);
const lon2x = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
const lat2y = (lat, z) => { const r = rad(Math.max(-85.0511, Math.min(85.0511, lat))); return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z); };
function tileList(b, maxZ) {
  const out = [];
  for (let z = 0; z <= maxZ; z++) {
    const x0 = lon2x(b.getWest(), z), x1 = lon2x(b.getEast(), z), y0 = lat2y(b.getNorth(), z), y1 = lat2y(b.getSouth(), z);
    for (let x = Math.max(0, x0); x <= Math.min(2 ** z - 1, x1); x++) for (let y = Math.max(0, y0); y <= Math.min(2 ** z - 1, y1); y++) out.push([z, x, y]);
  }
  return out;
}
let offPlan = null, offCancel = false;
$('#btnOffline').onclick = () => {
  const b = map.getBounds(); let maxZ = 14, tiles = tileList(b, maxZ);
  while (tiles.length > MAX_TILES && maxZ > 0) tiles = tileList(b, --maxZ);
  const tooBig = maxZ < Math.min(14, Math.floor(map.getZoom()));
  offPlan = { bounds: b, maxZ, tiles };
  $('#offInfo').className = 'note' + (tooBig ? ' err' : '');
  $('#offInfo').innerHTML = `<b>${tiles.length.toLocaleString()} tiles</b> · zoom 0–${maxZ} · about <b>${(tiles.length * EST_TILE / 1048576).toFixed(0)}–${(tiles.length * EST_TILE * 2 / 1048576).toFixed(0)} MB</b>` +
    (tooBig ? `<br>This view is large, so street detail stops at zoom ${maxZ}. Zoom in and download smaller areas one at a time for full detail.` : maxZ < 14 ? `<br>Detail limited to zoom ${maxZ} to stay under 3,000 tiles.` : '');
  $('#offProg').hidden = true; $('#offStatus').textContent = S.online ? '' : 'You are offline — connect to download.';
  $('#offGo').disabled = !S.online || !('caches' in window); if (!('caches' in window)) $('#offStatus').textContent = 'This browser does not support offline storage.';
  $('#dlgOffline').showModal();
};
$('#offCancel').onclick = () => { offCancel = true; $('#dlgOffline').close(); };
async function tileTemplate() {
  const src = map.getSource('openmaptiles');
  if (src?.tiles?.[0]) return src.tiles[0];
  const tj = await getJSON('https://tiles.openfreemap.org/planet', {}, 8000); return tj.tiles[0];
}
async function cacheMapAssets() {
  const mc = await caches.open(MAP_CACHE);
  const urls = ['liberty', 'bright', 'positron', 'dark'].map(s => OFM + s).concat(['https://tiles.openfreemap.org/planet']);
  const sprite = 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm';
  try { const st = map.getStyle(); if (typeof st.sprite === 'string') urls.push(...['.json', '.png', '@2x.json', '@2x.png'].map(x => st.sprite + x)); } catch {}
  urls.push(...['.json', '.png', '@2x.json', '@2x.png'].map(x => sprite + x));
  for (const f of ['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic']) for (const r of ['0-255', '256-511', '8192-8447'])
    urls.push(`https://tiles.openfreemap.org/fonts/${encodeURIComponent(f)}/${r}.pbf`);
  await Promise.all([...new Set(urls)].map(async u => { try { if (await mc.match(u)) return; const r = await fetch(u); if (r.ok) await mc.put(u, r); } catch {} }));
}
$('#offGo').onclick = async () => {
  if (!offPlan) return;
  offCancel = false; $('#offGo').disabled = true; $('#offProg').hidden = false;
  const { tiles, maxZ, bounds } = offPlan, tc = await caches.open(TILE_CACHE);
  let done = 0, bytes = 0, failed = 0, idx = 0, stopped = '';
  const tpl = await tileTemplate().catch(() => null);
  if (!tpl) { $('#offStatus').textContent = 'Could not reach OpenFreeMap.'; $('#offGo').disabled = false; return; }
  await cacheMapAssets();
  const upd = () => { $('#offBar').style.width = (100 * done / tiles.length).toFixed(1) + '%'; $('#offStatus').textContent = `${done.toLocaleString()} / ${tiles.length.toLocaleString()} tiles · ${(bytes / 1048576).toFixed(1)} MB${failed ? ` · ${failed} failed` : ''}`; };
  async function worker() {
    while (idx < tiles.length && !offCancel && !stopped) {
      const [z, x, y] = tiles[idx++];
      const key = `https://tiles.openfreemap.org/__offline/${z}/${x}/${y}.pbf`;
      try {
        if (!(await tc.match(key))) {
          const r = await fetchT(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y), {}, 20000);
          if (!r.ok && r.status !== 204) throw 0;
          const blob = await r.blob(); bytes += blob.size;
          await tc.put(key, new Response(blob, { headers: { 'Content-Type': 'application/x-protobuf' } }));
          if (bytes > MAX_BYTES) stopped = '50 MB limit reached';
        }
      } catch { failed++; }
      done++; if (done % 10 === 0 || done === tiles.length) upd();
    }
  }
  await Promise.all(Array.from({ length: PAR }, worker));
  upd();
  if (!offCancel) {
    const areas = LS.get('offline', []);
    areas.unshift({ name: S.place?.name || S.areaName || `Area near ${map.getCenter().lat.toFixed(2)}, ${map.getCenter().lng.toFixed(2)}`, bounds: [[bounds.getWest(), bounds.getSouth()], [bounds.getEast(), bounds.getNorth()]], maxZ, count: done - failed, bytes, ts: Date.now() });
    LS.set('offline', areas.slice(0, 20)); renderHome();
    $('#offStatus').textContent += stopped ? ` · stopped: ${stopped}` : ' · done ✓ This area now works offline.';
    toast('Area saved for offline use');
  }
  $('#offGo').disabled = false;
};

/* ---------- Yathin AI ---------- */
const AI_URL = 'https://yathin-ai.yathinlooops.workers.dev';
const ai = $('#ai');
function openAI() { ai.hidden = false; if (!S.online) aiBubble('bot', 'You are offline. Yathin AI needs a connection; saved places and your last route still work.', 'err'); setTimeout(() => $('#aiIn').focus(), 50); areaName(); }
$('#btnAI').onclick = () => (ai.hidden ? openAI() : (ai.hidden = true));
$('#aiClose').onclick = () => (ai.hidden = true);
$('#btnRouteAI').onclick = () => { openAI(); sendAI('Plan a stop on my route'); };
$$('.ai-chips .chip').forEach(c => (c.onclick = () => sendAI(c.dataset.q)));
let aiBusy = false; // one question at a time: mashing Enter used to send the same question many times (QA r2)
$('#aiForm').onsubmit = e => { e.preventDefault(); if (aiBusy) return; const v = $('#aiIn').value.trim(); if (v) { $('#aiIn').value = ''; sendAI(v); } };
function aiBubble(who, text, extra = '') {
  const d = document.createElement('div'); d.className = `ai-msg ${who} ${extra}`; d.textContent = text;
  $('#aiLog').appendChild(d); $('#aiLog').scrollTop = 1e9; return d;
}
async function areaName() {
  const c = map.getCenter(), key = `${c.lat.toFixed(2)},${c.lng.toFixed(2)}`;
  if (S._areaKey === key || !S.online) return S.areaName;
  S._areaKey = key;
  try { const r = await reverse(c.lat, c.lng, 12); S.areaName = [r.name, r.address].filter(Boolean).join(', ').slice(0, 140); } catch {}
  return S.areaName;
}
async function aiContext() {
  const c = map.getCenter(), lines = [];
  lines.push(`Map center: ${c.lat.toFixed(5)}, ${c.lng.toFixed(5)} (zoom ${map.getZoom().toFixed(1)})${S.areaName ? ' — ' + S.areaName : ''}.`);
  if (S.me) lines.push(`User GPS location: ${S.me.lat.toFixed(5)}, ${S.me.lon.toFixed(5)}.`);
  if (S.place) {
    const t = S.place.tags || {};
    lines.push(`Selected place: ${S.place.name}${S.place.cat ? ' (' + S.place.cat + ')' : ''}${S.place.address ? ', ' + S.place.address : ''}. ` +
      ['opening_hours', 'cuisine', 'website', 'phone', 'brand', 'wheelchair', 'outdoor_seating', 'takeaway', 'delivery'].filter(k => t[k]).map(k => `${k}=${t[k]}`).join('; '));
  } else lines.push('No place card is open.');
  const r = S.routes[S.sel];
  if (r) {
    const P = S.nav?.P || prepRoute(r);
    const roads = [...new Set(P.steps.map(s => s.name).filter(Boolean))].slice(0, 8).join(', ');
    lines.push(`Active route (${S.mode}): from ${S.A?.name} to ${S.B?.name}${S.via.length ? ' via ' + S.via.map(v => v.name).join(', ') : ''}, ${fmtDist(r.distance)}, ${fmtDur(S.nav?.tLeft ?? r.duration)} left, ${arriveAt(S.nav?.tLeft ?? r.duration)}. Main roads: ${roads}.${S.nav ? ' The user is navigating now, ' + fmtDist(S.nav.remain) + ' remaining.' : ''}`);
  } else lines.push('No route is active.');
  if (S.lastResults?.length) lines.push('Places shown in the list: ' + S.lastResults.slice(0, 8).map(p => p.name + (p._off != null ? ` (${fmtDist(p._off)} off route)` : '')).join('; ') + '.');
  lines.push(`Units: ${MILES ? 'miles' : 'kilometers'}. Local time: ${fmtClock(new Date())}.`);
  return lines.join('\n');
}
const SYS = `You are Yathin AI inside Destin Time, a free map app (OpenStreetMap data). Be brief, friendly and practical: 1-4 short sentences.
You can make the app act by adding action tags on their own line. Use them whenever they help:
[[search:QUERY]] searches places by name or address (e.g. [[search:Klyde Warren Park]]).
[[nearby:CATEGORY]] lists places of a category in view, or ALONG the active route if there is one. CATEGORY is exactly one of: Restaurants, Gas, Coffee, Groceries, Hotels, Parks.
[[directions:PLACE NAME]] starts directions from the user's location (or the route start) to that place.
Rules: use at most 2 tags. For stops on a route or "on my way", use [[nearby:...]]. You cannot see live prices, reviews, traffic or ratings — say so briefly when asked, and suggest what to check instead. Never invent addresses or opening hours; use the context given. If asked about "this place" and none is selected, ask the user to tap a place.`;
async function sendAI(text) {
  if (typeof text !== 'string' || !text.trim() || aiBusy) return;
  aiBusy = true;
  try { await sendAI1(text); } finally { aiBusy = false; }
}
async function sendAI1(text) {
  if (ai.hidden) openAI();
  aiBubble('user', text);
  if (!S.online) { aiBubble('bot', 'Offline — I need a connection to answer.', 'err'); return; }
  S.aiMsgs.push({ role: 'user', content: text }); S.aiMsgs = S.aiMsgs.slice(-10);
  await Promise.race([areaName(), sleep(2500)]);
  const bubble = aiBubble('bot', '…');
  let full = '';
  try {
    const res = await fetchT(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'chat', auth: window.YAAccount ? window.YAAccount.sess() : undefined, messages: [{ role: 'system', content: SYS + '\n\nContext:\n' + await aiContext() }, ...S.aiMsgs] }) }, 60000);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const ct = res.headers.get('content-type') || '';
    const show = () => { bubble.textContent = full.replace(/\[\[[^\]]*\]?\]?/g, '').replace(/\n{3,}/g, '\n\n').trim() || '…'; $('#aiLog').scrollTop = 1e9; };
    // the answer can come back in odd shapes: only text counts
    const txt = (...v) => { for (const x of v) if (typeof x === 'string' && x) return x; return ''; };
    if (ct.includes('json')) { const j = await res.json(); const c0 = Array.isArray(j?.choices) ? j.choices[0] : null; full = txt(c0?.message?.content, j?.response, j?.text); show(); }
    else {
      const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { value, done } = await rd.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let k; while ((k = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1);
          if (!line.startsWith('data:')) continue;
          const d = line.slice(5).trim(); if (d === '[DONE]') continue;
          try { const j = JSON.parse(d); const c0 = Array.isArray(j?.choices) ? j.choices[0] : null; full += txt(c0?.delta?.content, c0?.message?.content, j?.response); show(); } catch {}
        }
      }
    }
    if (!full.trim()) throw new Error('empty');
    show();
    S.aiMsgs.push({ role: 'assistant', content: full });
    runTags(full, bubble);
  } catch (e) {
    bubble.classList.add('err');
    bubble.textContent = navigator.onLine === false ? "You're offline, so Yathin AI can't answer. The map still works." : "Yathin AI couldn't answer right now. Try again in a moment. The map still works.";
    S.aiMsgs.pop();
  }
}
function runTags(text, bubble) {
  const tags = [...text.matchAll(/\[\[\s*(search|directions|nearby)\s*:\s*([^\]]+?)\s*\]\]/gi)].map(m => ({ k: m[1].toLowerCase(), v: m[2] })).slice(0, 3);
  if (!tags.length) return;
  const row = document.createElement('div'); row.className = 'ai-acts'; bubble.appendChild(row);
  const ICON = { search: 'search', directions: 'directions', nearby: 'near_me' };
  tags.forEach((t, i) => {
    const b = document.createElement('button'); b.className = 'ai-act';
    b.innerHTML = `<span class="ms">${ICON[t.k]}</span>${esc(t.k === 'nearby' ? `${t.v}${S.routes.length ? ' on route' : ' nearby'}` : t.k === 'directions' ? 'Directions to ' + t.v : t.v)}`;
    b.onclick = () => doAction(t);
    row.appendChild(b);
    if (i === 0) setTimeout(() => doAction(t, true), 300);
  });
}
async function doAction(t, auto = false) {
  if (auto && isMobile()) ai.hidden = true;
  if (t.k === 'nearby') {
    const cat = Object.keys(CATS).find(c => c.toLowerCase() === t.v.toLowerCase()) || Object.keys(CATS).find(c => t.v.toLowerCase().includes(c.toLowerCase().replace(/s$/, ''))) || ({ food: 'Restaurants', fuel: 'Gas', cafe: 'Coffee', grocery: 'Groceries', hotel: 'Hotels', park: 'Parks' })[t.v.toLowerCase()];
    if (cat) return nearby(cat);
    return submitSearch(t.v);
  }
  if (t.k === 'search') { const q = t.v.replace(/\s+near me$/i, ''); $('#q').value = q; return submitSearch(q); }
  if (t.k === 'directions') {
    try {
      const r = await geocode(t.v, { submit: true, limit: 1 });
      if (!r?.[0]) return toast('Could not find ' + t.v);
      const from = S.me ? { name: 'Your location', lat: S.me.lat, lon: S.me.lon, isMe: true } : (S.A || (S.place ? { ...S.place } : { name: 'Map center', lat: map.getCenter().lat, lon: map.getCenter().lng }));
      S.A = from; S.place = r[0]; openDirections(r[0], from);
    } catch { toast('Search failed'); }
  }
}

/* ---------- boot ---------- */
renderHome(); refreshAvatar();
/* first-open location prompt; the choice is kept in localStorage.locAsked */
(function locPrompt() {
  const card = $('#locCard'); if (!card) return;
  let asked = null; try { asked = localStorage.getItem('locAsked'); } catch {}
  const center = () => { if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(p => { onGeo(p); startWatch(); map.jumpTo({ center: [S.me.lon, S.me.lat], zoom: Math.max(map.getZoom(), 14) }); }, () => {}, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }); };
  const remember = v => { try { localStorage.setItem('locAsked', v); } catch {} };
  if (asked === 'allow') { if (!H.p) center(); return; }
  if (asked) return;
  if (!navigator.geolocation) { remember('unavailable'); return; }
  card.hidden = false;
  $('#locAllow').onclick = () => { remember('allow'); card.hidden = true; locateOnce(true); };
  $('#locLater').onclick = () => { remember('later'); card.hidden = true; };
})();
$$('.layer-opt').forEach(b => b.classList.toggle('active', b.dataset.style === S.style));
if (H.p && H.lat != null) map.once('load', () => showPlace({ name: H.p, lat: H.lat, lon: H.lon, cat: 'Shared place', address: '' }, { fly: false, recent: false }));
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
// expose a tiny API for tests/demos
Object.assign(window.__destin, { showPlace, openDirections, route, startNav, endNav, nearby, sendAI, submitSearch, applyStyle });
})();
