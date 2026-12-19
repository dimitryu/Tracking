import { safeUrl, matchesTitle } from './lib.js';

const withTimeout = async (url, ms = 5000) => {
  const c = new AbortController();
  const id = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { signal: c.signal }); return r.ok ? await r.json() : null; }
  catch { return null; } finally { clearTimeout(id); }
};
const httpsOnly = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : null);

// 1) the place's own website (og:image via Microlink), 2) Wikipedia, 3) Wikimedia Commons.
// Never throws; returns an https image URL or null.
export async function findPhoto({ name, city, country, url, lang = 'en' }) {
  const site = safeUrl(url);
  if (site) {
    const d = await withTimeout('https://api.microlink.io/?url=' + encodeURIComponent(site));
    const img = httpsOnly(d?.data?.image?.url);
    if (img) return img;
  }
  const q = [name, city].filter(Boolean).join(' ');
  if (!q) return null;
  for (const l of [...new Set([lang, 'en'])]) {
    const d = await withTimeout(`https://${l}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=3&prop=pageimages&piprop=thumbnail&pithumbsize=640`);
    const pages = Object.values(d?.query?.pages || {}).sort((a, b) => a.index - b.index);
    const hit = pages.find((p) => p.thumbnail && matchesTitle(name, p.title));
    if (hit && httpsOnly(hit.thumbnail.source)) return hit.thumbnail.source;
  }
  const d = await withTimeout(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=3&prop=imageinfo&iiprop=url&iiurlwidth=640`);
  const files = Object.values(d?.query?.pages || {}).sort((a, b) => a.index - b.index);
  const f = files.find((p) => p.imageinfo?.[0]?.thumburl && matchesTitle(name, p.title));
  return f ? httpsOnly(f.imageinfo[0].thumburl) : null;
}
