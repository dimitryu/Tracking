// Nominatim geocoding. Returns {lat, lon, display} or null (never throws).
export async function geocode(query, lang = 'en') {
  const q = String(query || '').trim();
  if (!q) return null;
  try {
    const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=' +
      encodeURIComponent(lang) + '&q=' + encodeURIComponent(q);
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const [hit] = await res.json();
    return hit ? { lat: parseFloat(hit.lat), lon: parseFloat(hit.lon), display: hit.display_name } : null;
  } catch {
    return null;
  }
}
