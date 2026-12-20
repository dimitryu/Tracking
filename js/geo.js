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
