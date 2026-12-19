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

// Scenic photo for a country: resolve its English article title through Wikipedia (works from any UI language), then pick a landscape-style JPEG from Commons.
export async function countryPhoto(name, lang = 'en') {
  const key = `cphoto:${lang}:${String(name).trim().toLowerCase()}`;
  try { const c = localStorage.getItem(key); if (c !== null) return c || null; } catch { /* ignore */ }
  let url = null;
  const d = await withTimeout(`https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent(name)}&gsrlimit=1&prop=pageimages|langlinks&piprop=thumbnail&pithumbsize=640&lllang=en`);
  const page = Object.values(d?.query?.pages || {})[0];
  const en = page?.langlinks?.[0]?.['*'] || (lang === 'en' ? page?.title : null) || name;
  const c = await withTimeout(`https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(en + ' landscape')}&gsrlimit=12&prop=imageinfo&iiprop=url|mime&iiurlwidth=480`);
  const files = Object.values(c?.query?.pages || {}).sort((a, b) => a.index - b.index)
    .filter((p) => p.imageinfo?.[0]?.mime === 'image/jpeg' && !/flag|map|coat|logo|locator|emblem|seal|stamp|poster/i.test(p.title));
  url = httpsOnly(files[0]?.imageinfo?.[0]?.thumburl) || httpsOnly(page?.thumbnail?.source);
  try { localStorage.setItem(key, url || ''); } catch { /* ignore */ }
  return url;
}
