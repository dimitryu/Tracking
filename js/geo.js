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

// Airports: look at several hits, keep only real aerodromes and always prefer the "International" one (or the one with an IATA code).
export async function geocodeAirport(text) {
  const base = String(text || '').trim();
  if (!base) return null;
  const core = base.replace(/international|intl|airport|aeroport|аэропорт|международный|נמל התעופה|נמל תעופה|שדה התעופה|בינלאומי/gi, ' ').replace(/\s+/g, ' ').trim() || base;
  const queries = [`${core} International Airport`, `${base} airport`].filter((q, i, a) => a.indexOf(q) === i);
  const cands = [];
  for (let i = 0; i < queries.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1100));
    try {
      const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=8&extratags=1&namedetails=1&accept-language=en&q=' + encodeURIComponent(queries[i]);
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) continue;
      (await res.json()).filter((h) => h.class === 'aeroway' && h.type === 'aerodrome').forEach((h) => cands.push(h));
    } catch { /* try the next query */ }
    if (cands.some(isIntl)) break;
  }
  if (!cands.length) return null;
  const best = cands.find(isIntl) || cands.find((h) => h.extratags?.iata) || cands[0];
  return { lat: parseFloat(best.lat), lon: parseFloat(best.lon), display: best.display_name };
}
const INTL_RE = /international|intl|საერთაშორისო|международн|בינלאומי|internacional|internationale/i;
function isIntl(h) {
  return INTL_RE.test(Object.values(h.namedetails || {}).join(' ') + ' ' + (h.display_name || '').split(',')[0]);
}
