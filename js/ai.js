import { cleanForSpeech, splitSpeech } from './lib.js';
// AI helper. The key lives only in this device's localStorage and is sent only to the chosen provider.
export const PROVIDERS = {
  claude: { label: 'Claude (Anthropic)', model: 'claude-haiku-5-5' },
  openai: { label: 'OpenAI', model: 'gpt-4o-mini' },
  gemini: { label: 'Gemini (Google)', model: 'gemini-2.0-flash' },
};
const LANG_NAME = { he: 'Hebrew', ru: 'Russian', en: 'English' };

export async function askAI(prompt, lang, key, provider = 'claude', opts = {}) {
  if (!key) throw new Error('no_key');
  const system = opts.system || `You are a concise travel guide assistant. Always answer in ${LANG_NAME[lang] || 'English'}. Keep answers under 150 words unless asked for more.`;
  const p = PROVIDERS[provider] || PROVIDERS.claude;
  let res, data;
  if (provider === 'openai') {
    res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model: p.model, max_tokens: opts.maxTokens || 600, ...(opts.json ? { response_format: { type: 'json_object' } } : {}), messages: [{ role: 'system', content: system }, { role: 'user', content: opts.image ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${opts.image.mime};base64,${opts.image.b64}` } }] : prompt }] }),
    });
    data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || 'AI error ' + res.status);
    return data.choices[0].message.content.trim();
  }
  if (provider === 'gemini') {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${p.model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [...(opts.image ? [{ inline_data: { mime_type: opts.image.mime, data: opts.image.b64 } }] : []), { text: prompt }] }], generationConfig: { maxOutputTokens: opts.maxTokens || 600, ...(opts.json ? { responseMimeType: 'application/json' } : {}) } }),
    });
    data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || 'AI error ' + res.status);
    return data.candidates[0].content.parts.map((x) => x.text).join('').trim();
  }
  const call = (tools) => fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({ model: p.model, max_tokens: opts.maxTokens || 600, system, ...(tools ? { tools } : {}), messages: [{ role: 'user', content: opts.image ? [{ type: 'image', source: { type: 'base64', media_type: opts.image.mime, data: opts.image.b64 } }, { type: 'text', text: prompt }] : prompt }] }),
  });
  // Live web search is optional: if the account does not allow the tool, fall back to the model's own knowledge.
  res = await call(opts.web ? [{ type: 'web_search_20250305', name: 'web_search', max_uses: 4 }] : null);
  if (!res.ok && opts.web) res = await call(null);
  data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'AI error ' + res.status);
  return data.content.map((x) => x.text || '').join('').trim();
}

// Speak text with a voice matching the language. Returns false if the device has no such voice.
// Long texts are spoken piece by piece (one long utterance goes silent on many phones).
let speakId = 0;
export const isSpeaking = () => 'speechSynthesis' in window && (speechSynthesis.speaking || speechSynthesis.pending);
export function stopSpeaking() { speakId++; if ('speechSynthesis' in window) speechSynthesis.cancel(); }
// Phones allow speech only after a tap: call this inside the tap handler, before any waiting (e.g. for the AI answer).
export function unlockSpeech() {
  try { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch { /* ignore */ }
}
// Voices for a language. Android reports 'he_IL' or the old code 'iw_IL' for Hebrew, so compare loosely.
export function voicesFor(base) {
  if (!('speechSynthesis' in window)) return [];
  const codes = base === 'he' ? ['he', 'iw'] : [base];
  return speechSynthesis.getVoices().filter((v) => { const l = String(v.lang || '').toLowerCase().replace('_', '-'); return codes.some((c) => l === c || l.startsWith(c + '-')); });
}
export function speak(text, ttsLang, onEnd, onFail, onStart) {
  if (!('speechSynthesis' in window)) return false;
  const base = ttsLang.split('-')[0];
  let saved = null; try { saved = localStorage.getItem('tts.voice.' + base); } catch { /* ignore */ }
  const mine = voicesFor(base);
  const voice = (saved && speechSynthesis.getVoices().find((v) => v.voiceURI === saved)) || mine.find((v) => String(v.lang).replace('_', '-').toLowerCase() === ttsLang.toLowerCase()) || mine[0];
  // No matching voice listed (or the list has not loaded yet): still try with just the language; the engine may know it.
  const chunks = splitSpeech(cleanForSpeech(text));
  if (!chunks.length) return false;
  speechSynthesis.cancel();
  try { speechSynthesis.resume(); } catch { /* a paused engine queues silently */ }
  const id = ++speakId;
  let pitch = 1; try { pitch = Number(localStorage.getItem('tts.pitch')) || 1; } catch { /* ignore */ }
  // If the chosen voice cannot synthesize (data not installed / offline), try the other voices, then just the language.
  const cands = [voice, ...mine.filter((v) => v !== voice), null].filter((v, k, arr) => arr.indexOf(v) === k);
  let ci = 0, i = 0, started = false;
  setTimeout(() => { if (id === speakId && !started) { speakId++; speechSynthesis.cancel(); if (onFail) onFail('silent'); if (onEnd) onEnd(); } }, 4000); // nothing began: tell the user
  const next = () => {
    if (id !== speakId) return;
    if (i >= chunks.length) { if (onEnd) onEnd(); return; }
    const u = new SpeechSynthesisUtterance(chunks[i++]);
    const cv = cands[ci];
    if (cv) { u.voice = cv; u.lang = cv.lang; } else u.lang = ttsLang;
    u.pitch = pitch;
    u.onstart = () => { if (!started && onStart) onStart(cv ? cv.name : ttsLang); started = true; };
    u.onend = next;
    u.onerror = (e) => {
      if (id !== speakId || e.error === 'interrupted' || e.error === 'canceled') return;
      if (!started && ci < cands.length - 1) { ci++; i--; next(); return; }
      { speakId++; if (onFail) onFail(e.error); if (onEnd) onEnd(); } };
    speechSynthesis.speak(u);
  };
  setTimeout(next, 60); // Chrome drops a speak() issued in the same tick as cancel()
  return true;
}
