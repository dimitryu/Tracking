// Nominatim geocoding. Returns {lat, lon, display} or null (never throws).
// opts.airport: ask for several hits and take the real aerodrome (a plain first hit can be a street or a nearby military field).
export async function geocode(query, lang = 'en', opts = {}) {
  const q = String(query || '').trim();
  if (!q) return null;
  try {
    const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=' + (opts.airport ? 8 : 1) + '&accept-language=' +
      encodeURIComponent(lang) + '&q=' + encodeURIComponent(q);
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const hits = await res.json();
    const hit = (opts.airport && hits.find((h) => h.class === 'aeroway' && h.type === 'aerodrome')) || hits[0];
    return hit ? { lat: parseFloat(hit.lat), lon: parseFloat(hit.lon), display: hit.display_name } : null;
  } catch {
    return null;
  }
}

// Airports: collect real aerodromes from several searches (by name, by IATA code, and by "airport" around the city) and pick the
// international one; if none is international, the one closest to the city. Hebrew / Russian / "City (TBS)" texts are handled too.
const INTL_RE = /international|intl|საერთაშორისო|международн|בינלאומי|internacional|internationale/i;
const isIntl = (h) => INTL_RE.test(Object.values(h.namedetails || {}).join(' ') + ' ' + (h.display_name || '').split(',')[0]);
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 111 * Math.cos((a.lat * Math.PI) / 180));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function nominatim(params) {
  try {
    const res = await fetch('https://nominatim.openstreetmap.org/search?format=json&extratags=1&namedetails=1&accept-language=en&' + params, { headers: { Accept: 'application/json' } });
    return res.ok ? await res.json() : [];
  } catch { return []; }
}
const aero = (hits) => hits.filter((h) => h.class === 'aeroway' && h.type === 'aerodrome').map((h) => ({ ...h, lat: parseFloat(h.lat), lon: parseFloat(h.lon) }));
export async function geocodeAirport(text) {
  const base = String(text || '').trim();
  if (!base) return null;
  const code = (base.match(/\b([A-Z]{3})\b/) || [])[1] || '';
  const core = base.replace(/\([^)]*\)/g, ' ').replace(/international|intl|airport|aeroport|аэропорт|международный|נמל התעופה|נמל תעופה|שדה התעופה|בינלאומי/gi, ' ').replace(/\s+/g, ' ').trim() || base;
  const q = (x) => 'limit=8&q=' + encodeURIComponent(x);
  let cands = aero(await nominatim(q(`${core} International Airport`)));
  if (!cands.some(isIntl) && code) { await wait(1100); cands = cands.concat(aero(await nominatim(q(`${code} airport ${core}`)))); }
  // the city itself, then every airport inside a box around it
  await wait(1100);
  const [city] = await nominatim('limit=1&q=' + encodeURIComponent(core));
  const c = city ? { lat: parseFloat(city.lat), lon: parseFloat(city.lon) } : null;
  if (c && !cands.some(isIntl)) {
    await wait(1100);
    const d = 0.45;
    cands = cands.concat(aero(await nominatim(`limit=15&bounded=1&viewbox=${c.lon - d},${c.lat + d},${c.lon + d},${c.lat - d}&q=airport`)));
  }
  if (c) cands = cands.filter((h) => km(h, c) < 120);
  if (!cands.length) return null;
  const byDist = (a, b) => (c ? km(a, c) - km(b, c) : 0);
  const intl = cands.filter(isIntl).sort(byDist);
  const best = intl[0] || cands.filter((h) => h.extratags?.iata).sort(byDist)[0] || cands.sort(byDist)[0];
  return { lat: best.lat, lon: best.lon, display: best.display_name };
}
