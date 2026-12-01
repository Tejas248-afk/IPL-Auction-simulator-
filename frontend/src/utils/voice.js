// Live voice commentary using the browser's built-in Web Speech API (free, no API key).
// A small real-time scheduler keeps speech in step with the auction:
//  - SOLD / UNSOLD interrupt everything (the big moment is never late)
//  - a new bid replaces any older bid line still WAITING (latest price only, never a backlog); the line being
//    spoken is allowed to finish, so sentences are never chopped mid-word
//  - a player intro waits for the current line to finish
const KEY = 'ipl_voice';
const LANG_KEY = 'ipl_commentary_lang';
let enabled = (() => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } })();
let language = (() => { try { return localStorage.getItem(LANG_KEY) || 'hi'; } catch { return 'hi'; } })();
const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
let voices = { hi: null, en: null };

function score(v, lang) {
  let s = 0;
  const l = (v.lang || '').toLowerCase();
  if (lang === 'hi') { if (l === 'hi-in') s += 10; else if (l.startsWith('hi')) s += 8; else return -1; }
  else { if (l === 'en-in') s += 10; else if (l === 'en-gb') s += 6; else if (l.startsWith('en')) s += 4; else return -1; }
  if (/natural/i.test(v.name)) s += 5; // Edge neural voices sound the most human
  if (/online/i.test(v.name)) s += 3;
  if (/google/i.test(v.name)) s += 2;
  return s;
}
function pickVoices() {
  if (!synth) return;
  const all = synth.getVoices();
  for (const lang of ['hi', 'en']) {
    voices[lang] = all.map((v) => [v, score(v, lang)]).filter(([, s]) => s >= 0).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  }
}
if (synth) { pickVoices(); synth.addEventListener?.('voiceschanged', pickVoices); }

export const voiceSupported = () => !!synth;
export const isVoiceOn = () => enabled && !!synth;
export function setVoiceOn(v) {
  enabled = v; try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* ignore */ }
  if (!v) stop();
}
export const getLanguage = () => language;
export function setLanguage(l) { language = l; try { localStorage.setItem(LANG_KEY, l); } catch { /* ignore */ } stop(); }
/** Name of the voice that will be used, or null if the OS has no voice for that language. */
export function voiceName(lang = language) { pickVoices(); return voices[lang]?.name || null; }

// ---------- real-time scheduler ----------
let current = null; // { kind }
let queue = [];

function stop() { queue = []; current = null; synth?.cancel(); }

function playNext() {
  if (!queue.length) { current = null; return; }
  const item = queue.shift();
  const v = voices[item.lang];
  if (!v && item.lang === 'hi') { current = null; return; } // no Hindi voice installed: stay silent rather than garble Devanagari
  const u = new SpeechSynthesisUtterance(item.speech);
  if (v) u.voice = v;
  u.lang = v?.lang || (item.lang === 'hi' ? 'hi-IN' : 'en-IN');
  // Excitement: faster and a little higher in a bidding war
  const base = item.lang === 'hi' ? 1.0 : 1.05;
  u.rate = base + [0, 0.06, 0.12, 0.18][item.level || 0];
  u.pitch = 1 + [0, 0.04, 0.08, 0.12][item.level || 0];
  u.volume = 1;
  current = item;
  const done = () => { if (current === item) { current = null; playNext(); } };
  u.onend = done; u.onerror = done;
  synth.resume?.(); // Chrome sometimes leaves the engine paused
  synth.speak(u);
}

/** Say a commentator line: { speech, kind: 'lot'|'bid'|'going'|'sold'|'info', level } */
export function say(lineObj) {
  if (!isVoiceOn() || !lineObj?.speech) return;
  pickVoices();
  const item = { ...lineObj, lang: lineObj.lang || language };
  if (item.kind === 'sold') { stop(); queue = [item]; playNext(); return; }
  if (item.kind === 'bid' || item.kind === 'going') {
    queue = queue.filter((q) => q.kind !== 'bid' && q.kind !== 'going'); // drop stale prices
    queue.push(item);
    if (!current) playNext();
    return;
  }
  // lot / info: wait for the current line
  queue = queue.filter((q) => q.kind !== 'lot');
  queue.push(item);
  if (!current) playNext();
}

export function stopSpeaking() { stop(); }
