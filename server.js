const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const GEMINI = process.env.GEMINI_API_KEY;          // FIRST: Gemini searches Google itself, then also judges the numbers
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const SERPER = process.env.SERPER_API_KEY;          // fallback engine 1: serper.dev (Google results)
const EXA = process.env.EXA_API_KEY;                // fallback engine 2: exa.ai
const TAVILY = process.env.TAVILY_API_KEY;          // fallback engine 3: tavily.com (also works without a key, with a lower limit)
const OR_KEY = process.env.OPENROUTER_API_KEY;      // LAST resort AI (DeepSeek or any OpenRouter model) if Gemini fails
const OR_MODEL = process.env.OPENROUTER_MODEL || 'openrouter/free';
const PIN = process.env.APP_PIN;                    // protects your keys from strangers
// fallback engine 4: DuckDuckGo (no key)

// ---- the 22 audited sites, in priority order ----
// tier 1 = real catalogs with diagrams (3 points) · tier 2 = OEM shops (2 points) · tier 3 = everything else (1 point)
const AUTH = ['partsouq.com', 'mbparts.mbusa.com', 'realoem.com', 'bimmercat.com', 'ilcats.ru', '7zap.com', 'catcar.info', 'bmwfans.info'];
const TRADE = ['lllparts.co.uk', 'mbpartsgiant.com', 'mbpartscenter.com', 'kunzmann.de', 'adsitco.com', 'schmiedmann.com', 'bmwpartsdeal.com', 'getbmwparts.com', 'eeuroparts.com', 'autohausaz.com', 'fcpeuro.com', 'ecstuning.com', 'pelicanparts.com'];
const OTHER = ['autodoc.co.uk'];
const SITES = [...AUTH, ...TRADE, ...OTHER];
const BMW_ONLY = ['realoem.com', 'bimmercat.com', 'bmwfans.info', 'bmwpartsdeal.com', 'getbmwparts.com'];
const MB_ONLY = ['mbparts.mbusa.com', 'mbpartsgiant.com', 'mbpartscenter.com', 'kunzmann.de', 'adsitco.com'];
const NON_DE = [];
const inList = (host, list) => list.some(d => host === d || host.endsWith('.' + d));
const tierOf = host => inList(host, AUTH) ? 3 : inList(host, TRADE) ? 2 : 1;
// only search the sites that can really have this brand (a Toyota shop never lists a Mercedes part)
function sitesFor(kind) {
  if (kind === 'mb') return SITES.filter(x => !BMW_ONLY.includes(x) && !NON_DE.includes(x));
  if (kind === 'bmw') return SITES.filter(x => !MB_ONLY.includes(x) && !NON_DE.includes(x));
  if (kind === 'vag') return SITES.filter(x => !BMW_ONLY.includes(x) && !MB_ONLY.includes(x) && !NON_DE.includes(x));
  if (kind === 'asia') return SITES.filter(x => !BMW_ONLY.includes(x) && !MB_ONLY.includes(x));
  return SITES.slice();
}
const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };

// ---- English part dictionary (used by layer 1 to understand what a result is about) ----
const DICT = ["Front Bumper Cover", "Rear Bumper Cover", "Front Bumper Absorber", "Front Bumper Reinforcement Bar", "Rear Bumper Reinforcement Bar", "Front Upper Grille", "Front Lower Bumper Grille", "Tow Hook Eye Cover", "Rear Bumper Diffuser", "Rear Trunk Spoiler", "Front Fender", "Rear Quarter Panel", "Fender Liner", "Wheel Arch Molding", "Hood Panel", "Hood Hinge", "Hood Latch Lock", "Hood Lift Support Strut", "Trunk Lid", "Tailgate Liftgate", "Trunk Hinge", "Trunk Lock Actuator", "Trunk Lift Support Strut", "Front Door Shell", "Rear Door Shell", "Exterior Door Handle", "Door Lock Actuator", "Window Regulator", "Door Hinge", "Rocker Panel Molding", "Side View Mirror Assembly", "Mirror Glass", "Mirror Cap Cover", "Engine Splash Shield", "Fuel Filler Door", "Sunroof Glass Panel", "Headlight Assembly", "Headlight Control Module Ballast", "Headlight Mounting Bracket", "Outer Tail Light Assembly", "Inner Tail Light Assembly", "Front Fog Light Assembly", "Rear Bumper Reflector", "Mirror Turn Signal Lamp", "Third Brake Light", "Parking Assist Sensor", "Front Distance Radar Sensor", "Surround View Camera", "Headlight Washer Nozzle", "Windshield Wiper Motor", "Windshield Wiper Arm", "Radiator Core Support", "Engine Coolant Radiator", "A/C Condenser", "Intercooler Charge Air Cooler", "Engine Oil Cooler", "Transmission Oil Cooler", "Radiator Cooling Fan Assembly", "Coolant Expansion Tank", "Windshield Washer Reservoir", "Air Cleaner Filter Box", "Air Intake Duct Hose", "Water Pump", "Engine Coolant Thermostat", "A/C Compressor", "Alternator", "Starter Motor", "Engine Mount", "Transmission Mount", "Mass Air Flow Sensor", "Oxygen O2 Sensor", "Front Lower Control Arm", "Front Upper Control Arm", "Rear Control Arm", "Front Strut Shock Absorber", "Rear Shock Absorber", "Coil Spring", "Strut Mount", "Front Steering Knuckle", "Wheel Hub Bearing Assembly", "Stabilizer Sway Bar Link", "Stabilizer Sway Bar", "Outer Tie Rod End", "Inner Tie Rod End", "Steering Rack and Pinion", "Front CV Axle Shaft", "Brake Caliper", "Brake Rotor Disc", "Brake Pad Set", "ABS Wheel Speed Sensor", "Front Subframe Crossmember", "Rear Subframe Crossmember", "Driver Steering Wheel Airbag", "Passenger Dashboard Airbag", "Curtain Side Airbag", "Seat Side Airbag", "Knee Airbag", "Front Seat Belt Assembly", "Rear Seat Belt Assembly", "Airbag Control Module SRS", "Hood", "Front Door", "Rear Door", "Front Door Handle", "Rear Door Handle", "Rocker Panel", "Front Grille", "Engine Cover", "Tail Light Assembly", "Fog Light", "Side View Mirror", "Control Arm", "Front Strut", "Steering Knuckle", "Sway Bar Link", "CV Axle", "Main Radiator", "Auxiliary Radiator / Intercooler", "Cooling Fan Assembly", "Air Intake Duct", "Headlight Bracket", "Front Bumper Bracket", "Rear Bumper Bracket", "Hood Strut", "Trunk Strut", "Hood Latch", "Trunk Lock Latch", "Curtain Airbag", "Steering Wheel Airbag", "Passenger Airbag", "Seat Belt", "Front View Camera", "Rear View Camera"];

const send = (res, code, type, body) => { res.writeHead(code, { 'Content-Type': type }); res.end(body); };
const sendJson = (res, code, obj) => send(res, code, 'application/json; charset=utf-8', JSON.stringify(obj));
const readBody = (req, max = 250000) => new Promise((ok, no) => {
  let b = '';
  req.on('data', c => { b += c; if (b.length > max) { req.destroy(); no(new Error('too big')); } });
  req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch (e) { no(e); } });
});

// ================= search engines =================
const T = ms => AbortSignal.timeout(ms);
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch (e) { return ''; } };

async function serperSearch(q) {
  const r = await fetch('https://google.serper.dev/search', {
    method: 'POST', headers: { 'X-API-KEY': SERPER, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q, num: 10 }), signal: T(15000)
  });
  if (!r.ok) throw new Error('serper ' + r.status);
  const j = await r.json();
  return (j.organic || []).map(x => ({ title: x.title || '', link: x.link || '', snippet: x.snippet || '' }));
}
async function exaSearch(query, domains) {
  const body = { query, numResults: 10, contents: { text: { maxCharacters: 600 } } };
  if (domains.length) body.includeDomains = domains;
  const r = await fetch('https://api.exa.ai/search', {
    method: 'POST', headers: { 'x-api-key': EXA, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: T(15000)
  });
  if (!r.ok) throw new Error('exa ' + r.status);
  const j = await r.json();
  return (j.results || []).map(x => ({ title: x.title || '', link: x.url || '', snippet: String(x.text || '').slice(0, 600) }));
}
async function tavilySearch(query, domains) {
  const headers = { 'Content-Type': 'application/json' };
  if (TAVILY) headers.Authorization = 'Bearer ' + TAVILY; else headers['X-Tavily-Access-Mode'] = 'keyless';
  const body = { query, max_results: 10 };
  if (domains.length) body.include_domains = domains;
  const r = await fetch('https://api.tavily.com/search', { method: 'POST', headers, body: JSON.stringify(body), signal: T(20000) });
  if (!r.ok) throw new Error('tavily ' + r.status);
  const j = await r.json();
  return (j.results || []).map(x => ({ title: x.title || '', link: x.url || '', snippet: String(x.content || '').slice(0, 600) }));
}
async function ddgSearch(q) { // best effort: hosting IPs are sometimes blocked
  const r = await fetch('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q), { headers: { 'User-Agent': 'AutoOnline/1.0' }, signal: T(15000) });
  if (!r.ok) throw new Error('ddg ' + r.status);
  const html = await r.text(), out = [];
  const re = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html)) && out.length < 10) {
    let link = m[1].replace(/&amp;/g, '&');
    const u = link.match(/uddg=([^&]+)/); if (u) link = decodeURIComponent(u[1]);
    const strip = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#x27;|&quot;/g, "'").trim();
    out.push({ title: strip(m[2]), link, snippet: strip(m[3]) });
  }
  return out;
}

// ================= layer 1: our own filter =================
function makeKind(make) {
  const m = String(make || '').toUpperCase();
  if (/MERCEDES/.test(m)) return 'mb';
  if (/BMW|MINI/.test(m)) return 'bmw';
  if (/VOLKSWAGEN|AUDI|PORSCHE|SKODA|SEAT/.test(m)) return 'vag';
  if (/TOYOTA|LEXUS|HYUNDAI|KIA|HONDA|NISSAN|MAZDA|MITSUBISHI|SUBARU/.test(m)) return 'asia';
  return 'any';
}
const RX = {
  mb: /\b(?:A[ -]?)?(?:\d{10}|\d{3}[ -]\d{3}[ -]\d{2}[ -]\d{2})\b/g,
  bmw: /\b\d{2}[ -]?\d{2}[ -]?\d[ -]?\d{3}[ -]?\d{3}\b/g,
  vag: /\b\d[A-Z0-9]\d[ -]?\d{3}[ -]?\d{3}[ -]?[A-Z]{1,3}\b/g,
  asia: /\b[0-9A-Z]{5}-[0-9A-Z]{5}\b/g
};
function extractNumbers(text, kind) {
  const kinds = kind === 'any' ? ['mb', 'bmw', 'vag', 'asia'] : [kind];
  const out = new Set();
  for (const k of kinds) {
    for (const m of String(text).matchAll(RX[k])) {
      let n = m[0].toUpperCase();
      if (k === 'mb') { const d = n.replace(/\D/g, ''); if (d.length !== 10) continue; n = 'A' + d; }
      else if (k === 'bmw') { n = n.replace(/\D/g, ''); if (n.length !== 11) continue; }
      else if (k === 'vag') n = n.replace(/[ -]/g, '');
      if (n.replace(/\D/g, '').length < 5 || /^(19|20)\d{2}$/.test(n)) continue;
      out.add(n);
    }
  }
  return [...out];
}
// the notes in (parentheses) such as "(Main Panel Only - Not Hinges or Latch)" are instructions for humans, not part words
const clean = x => String(x || '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
// words ignored when comparing part names; front/rear and left/right are handled separately
const STOP = new Set(['front', 'rear', 'assembly', 'assy', 'set', 'kit', 'the', 'and', 'of', 'for', 'exterior', 'complete', 'genuine', 'oem', 'original', 'new', 'left', 'right', 'lh', 'rh', 'a', 'c']);
const GENERIC = new Set(['panel', 'shell', 'module']); // extra words that do not make a different part
// catalog wording that means the same thing (so "headlamp" matches our "headlight")
const SYN = { lamp: ['light'], headlamp: ['headlight'], taillight: ['tail', 'light'], taillamp: ['tail', 'light'], bonnet: ['hood'], boot: ['trunk'], decklid: ['trunk'],
  wing: ['fender'], sill: ['rocker'], wishbone: ['control', 'arm'], grill: ['grille'], airbag: ['air', 'bag'], seatbelt: ['seat', 'belt'], strut: ['shock'], absorber: ['shock'] };
const tokens = s => (String(s).toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !STOP.has(w))
  .map(w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)).flatMap(w => SYN[w] || [w]);
const DICT_TOK = DICT.map(d => ({ name: d, t: tokens(d) })).filter(d => d.t.length);
// different wording for the SAME part (our list vs the dictionary vs catalogs): never treated as a conflict
const ALIAS = [['Hood', 'Hood Panel'], ['Hood Latch', 'Hood Latch Lock'], ['Hood Strut', 'Hood Lift Support Strut'], ['Trunk Lock Latch', 'Trunk Lock Actuator'],
  ['Trunk Strut', 'Trunk Lift Support Strut'], ['Front Door', 'Front Door Shell'], ['Rear Door', 'Rear Door Shell'], ['Front Door Handle', 'Rear Door Handle', 'Exterior Door Handle'],
  ['Rocker Panel', 'Rocker Panel Molding'], ['Side View Mirror', 'Side View Mirror Assembly'], ['Headlight Bracket', 'Headlight Mounting Bracket'],
  ['Tail Light Assembly', 'Outer Tail Light Assembly'], ['Fog Light', 'Front Fog Light Assembly'], ['Main Radiator', 'Engine Coolant Radiator'],
  ['Auxiliary Radiator / Intercooler', 'Intercooler', 'Intercooler Charge Air Cooler'], ['Cooling Fan Assembly', 'Radiator Cooling Fan Assembly'], ['Air Intake Duct', 'Air Intake Duct Hose'],
  ['Control Arm', 'Front Lower Control Arm'], ['Front Strut', 'Front Strut Shock Absorber'], ['Steering Knuckle', 'Front Steering Knuckle'], ['Sway Bar Link', 'Stabilizer Sway Bar Link'],
  ['CV Axle', 'Front CV Axle Shaft'], ['Steering Wheel Airbag', 'Driver Steering Wheel Airbag'], ['Passenger Airbag', 'Passenger Dashboard Airbag'],
  ['Curtain Airbag', 'Curtain Side Airbag'], ['Seat Belt', 'Front Seat Belt Assembly']];
const ALIAS_OF = {}; ALIAS.forEach((g, i) => g.forEach(n => { ALIAS_OF[n.toLowerCase()] = i; }));
const sameThing = (a, b) => { const x = ALIAS_OF[String(a).toLowerCase()]; return x !== undefined && x === ALIAS_OF[String(b).toLowerCase()]; };
// a name with "/" lists alternatives ("Auxiliary Radiator / Intercooler"): matching any one of them is enough
function relevant(part, title, snippet) {
  const alts = clean(part.en).split(/\s\/\s/).map(x => x.trim()).filter(Boolean);
  return alts.length > 1 ? alts.some(a => relevantOne({ ...part, en: a }, title, snippet)) : relevantOne(part, title, snippet);
}
function relevantOne(part, title, snippet) {
  const req = clean(part.en), dir = String(part.dir || '');
  const rt = tokens(req);
  if (!rt.length) return true;
  const all = tokens(title + ' ' + snippet), tl = tokens(title);
  if (rt.filter(t => all.includes(t)).length < Math.ceil(rt.length * 0.5)) return false;    // not about this part (half of its words must appear)
  const text = (title + ' ' + snippet).toLowerCase();
  const wantsFront = /\bfront\b/i.test(req) || /^F\b/.test(dir), wantsRear = /\brear\b/i.test(req) || /^R\b/.test(dir);
  if (wantsFront && !wantsRear && /\brear\b/.test(text) && !/\bfront\b/.test(text)) return false; // wrong end of the car
  if (wantsRear && !wantsFront && /\bfront\b/.test(text) && !/\brear\b/.test(text)) return false;
  // the title starts with a more specific part (e.g. "Hood Hinge ..." when we want "Hood")
  const head = tl.slice(0, 5);
  for (const d of DICT_TOK) {
    if (d.t.length > rt.length && !sameThing(d.name, req) && rt.every(t => d.t.includes(t)) && d.t.every(t => head.includes(t))) {
      const extra = d.t.filter(t => !rt.includes(t));
      if (!extra.every(t => GENERIC.has(t))) return false;
    }
  }
  if (rt.length >= 2) {
    for (const d of DICT_TOK) {
      if (d.t.length >= 2 && d.t[0] === rt[0] && !sameThing(d.name, req) && d.t.every(t => head.includes(t))) {
        const extra = d.t.filter(t => !rt.includes(t));
        if (extra.length && !extra.every(t => GENERIC.has(t))) return false;
      }
    }
  }
  return true;
}
const SMALL = /\b(bolt|screw|nut|clip|washer|bracket|cap|seal|gasket)\b/i;
const MAIN = /(bumper cover|headlight|door|fender|hood|trunk lid|quarter panel|tail light|radiator|condenser|side view mirror|liftgate|tailgate)/i;
const rejectSmall = (req, title) => MAIN.test(req) && !SMALL.test(req) && SMALL.test(title.split(/\s+/).slice(0, 6).join(' '));
function rejectDir(q, text) {
  if (/\bRight\b/i.test(q)) return /\b(LH|Left)\b/i.test(text) && !/\b(RH|Right)\b/i.test(text);
  if (/\bLeft\b/i.test(q)) return /\b(RH|Right)\b/i.test(text) && !/\b(LH|Left)\b/i.test(text);
  return false;
}
function collect(results, part, kind, map, eng) {
  let added = 0;
  results.forEach(r => {
    const text = r.title + ' ' + r.snippet, host = hostOf(r.link);
    if (!host || rejectSmall(part.en || part.query, r.title) || rejectDir(part.query, text) || !relevant(part, r.title, r.snippet)) return;
    const pts = tierOf(host);
    extractNumbers(text, kind).forEach(n => {
      const c = map.get(n) || { number: n, score: 0, hosts: {}, engines: {}, ev: [] };
      if (!c.hosts[host]) { c.hosts[host] = r.link; c.score += pts; }                 // a new site saw this number
      if (eng && !c.engines[eng]) { if (Object.keys(c.engines).length) c.score += 1; c.engines[eng] = 1; } // another engine confirms it
      if (c.ev.length < 2) c.ev.push((r.title + ' - ' + r.snippet).slice(0, 170));
      map.set(n, c);
      added++;                                                                         // any accepted number = usable results
    });
  });
  return added;
}
// ---------- Gemini (Google Search grounding) ----------
async function geminiCall(prompt, search) {
  const models = [GEMINI_MODEL];                               // gemini-2.5-flash only, no other model
  const errs = [];
  for (const model of models) {
    const body = { contents: [{ parts: [{ text: prompt }] }] };
    if (search) body.tools = [{ google_search: {} }]; else body.generationConfig = { responseMimeType: 'application/json' };
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI }, body: JSON.stringify(body), signal: T(90000)
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      const c = (j.candidates || [])[0] || {};
      const text = ((c.content || {}).parts || []).map(p => p.text || '').join('');
      const titles = (((c.groundingMetadata || {}).groundingChunks) || []).map(x => ((x.web && x.web.title) || '').toLowerCase());
      return { text, titles, model };
    }
    errs.push(`${model} [${r.status}]: ` + String((j.error && j.error.message) || 'no message').slice(0, 220));
    if (![400, 403, 404].includes(r.status)) break;             // quota or server trouble: another model will not help
  }
  throw new Error(errs.join(' | '));
}
// Gemini searches Google for one part (the 30 sites first), then we keep only findings whose website really appears in Google's own sources
async function geminiSearch(part, car, kind, map, stat, list) {
  const s = stat.gemini; s.a++;
  try {
    const { text, titles } = await geminiCall(`Find the genuine OEM part number for this car part by searching Google.
Car: ${car.make} ${car.model} ${car.year}${car.engine ? ', engine ' + car.engine : ''}, VIN ${car.vin}
Part: ${part.query}${part.hint ? ' [' + part.hint + ']' : ''}
Search these websites first (catalog sites before shops), then other reliable catalogs: ${list.join(', ')}.
Return ONLY this JSON, no other text:
{"findings":[{"site":"domain","number":"OEM part number","url":"exact page URL","title":"page title","text":"short exact text from the page that contains the number"}]}
Rules: report only numbers you actually saw on a page; never guess or invent; it must fit this model, year, body style and side/position (left and right parts normally have DIFFERENT numbers); give the genuine manufacturer OEM number only, never aftermarket brand numbers (Febi, Meyle, Gemo, Hella...) or Partslink numbers; if a page says "replaced by" report the newest number; if nothing found return {"findings":[]}.`, true);
    let data = {}; try { data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch (e) {}
    const results = (Array.isArray(data.findings) ? data.findings : []).filter(f => {
      const h = hostOf(f.url || ''); return h && titles.some(t => t && (h.includes(t) || t.includes(h)));
    }).map(f => ({ title: String(f.title || f.site || ''), link: f.url, snippet: String(f.text || '') + ' ' + String(f.number || '') }));
    if (collect(results, part, kind, map, 'gemini') > 0) s.ok++;
  } catch (e) { s.e++; s.msg = String(e.message || e).slice(0, 400); }
}

// ---------- fallback engines: used only for parts Gemini did not find; the brand's sites are shared out between the engines that are switched on ----------
const ENGINES = [
  { name: 'serper', on: () => !!SERPER, run: (q, d) => serperSearch('(' + d.map(x => 'site:' + x).join(' OR ') + ') ' + q) },
  { name: 'exa', on: () => !!EXA, run: (q, d) => exaSearch(q, d) },
  { name: 'tavily', on: () => true, run: (q, d) => tavilySearch(q, d) },
  { name: 'duckduckgo', on: () => true, run: (q, d) => ddgSearch(d.map(x => 'site:' + x).join(' OR ') + ' ' + q) }
];
const shareOf = (list, k, n) => list.filter((_, i) => i % n === k).slice(0, 10);   // round-robin keeps catalogs spread over all engines
const scopesFor = list => { const en = ENGINES.filter(e => e.on()), o = { gemini: list.length }; en.forEach((e, k) => { o[e.name] = shareOf(list, k, en.length).length; }); return o; };
const topScore = map => Math.max(0, ...[...map.values()].map(c => c.score));
async function searchPart(part, car, stat, list) {
  const kind = makeKind(car.make), map = new Map(), base = part.query + ' OEM part number';
  const one = async (name, run, domains) => {
    const s = stat[name]; s.a++;
    let res = []; try { res = await run(base, domains); } catch (e) { s.e++; s.msg = String(e.message || e).slice(0, 300); return; }
    if (collect(res, part, kind, map, name) > 0) s.ok++;
  };
  const g = stat.gemini;
  if (GEMINI && !(g.ok === 0 && g.e >= 2)) await geminiSearch(part, car, kind, map, stat, list);   // first; stop trying after two failures in a row
  if (topScore(map) < 3) {                                                                          // Gemini did not find it: the engines search together
    const en = ENGINES.filter(e => e.on());
    await Promise.all(en.map((e, k) => one(e.name, e.run, shareOf(list, k, en.length))));
    if (!map.size) await one('tavily', tavilySearch, []);                                           // nothing anywhere: one open-web try
  }
  const candidates = [...map.values()].sort((m, n) => n.score - m.score).slice(0, 4)
    .map(c => ({ number: c.number, score: c.score, engines: Object.keys(c.engines), hosts: Object.entries(c.hosts).slice(0, 4).map(([h, u]) => ({ h, u })), ev: c.ev }));
  return { id: part.id, candidates };
}
async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

// ================= layer 2: AI filter =================
const norm = n => String(n || '').toUpperCase().replace(/[\s.]/g, '');
const carLine = c => `${c.make} ${c.model} ${c.year}${c.engine ? ', engine ' + c.engine : ''}, VIN ${c.vin}`;
async function orChat(prompt) {
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + OR_KEY, 'Content-Type': 'application/json', 'HTTP-Referer': process.env.APP_URL || 'https://auto-online.local', 'X-Title': 'Auto Online' },
    body: JSON.stringify({ model: OR_MODEL, messages: [{ role: 'user', content: prompt }] }), signal: T(120000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    let m = j && j.error && (j.error.message || j.error); if (m && typeof m !== 'string') m = JSON.stringify(m);
    throw new Error(r.status === 429 ? 'حد الاستخدام المجاني' : r.status === 402 ? 'الرصيد غير كافٍ' : (m || ('خطأ ' + r.status)));
  }
  const text = (((j.choices || [])[0] || {}).message || {}).content;
  return String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}
async function aiJudge(prompt) {
  let err;
  if (GEMINI) { try { const r = await geminiCall(prompt, false); if (r.text.trim()) return { text: r.text, who: 'gemini' }; } catch (e) { err = e; } }
  if (OR_KEY) return { text: await orChat(prompt), who: 'deepseek' };                      // last resort
  throw err || new Error('no AI available');
}
function aiPrompt({ car, parts, evidence }) {
  const block = parts.map(p => {
    const e = [...((evidence.find(x => x.id === p.id) || {}).candidates || [])].sort((a, b) => a.number.localeCompare(b.number)); // no ranking hint: the AI judges on its own
    const lines = e.length ? e.map(c => `   - ${c.number} (seen on: ${c.hosts.map(x => x.h).join(', ')}) e.g. "${(c.ev[0] || '').slice(0, 120)}"`).join('\n') : '   (no candidates)';
    return `${p.id}. ${p.query}\n${lines}`;
  }).join('\n');
  return `You verify OEM part numbers. Car: ${carLine(car)}
Parts and the candidate numbers found by real web search:
${block}

Rules:
1. Choose ONLY from the candidate numbers listed for each part. Never invent or guess a number.
2. Respect part type and side/position (RH right, LH left, F front, R rear). A small sub-part (bolt, clip, bracket) is not the full part.
3. Never give the same number to two different parts.
4. If you are not 100% sure, leave the number empty.
Return ONLY JSON: {"parts":[{"id":1,"number":"","note":"short reason"}]}`;
}

// ================= compare layer 1 with layer 2 =================
async function matchStage({ car, parts, evidence }) {
  const cand = id => ((evidence.find(x => x.id === id) || {}).candidates || []);
  const local = {};                                                // layer 1 pick: the leader if at least one top-10 site has it
  parts.forEach(p => { const t = cand(p.id)[0]; local[p.id] = t && t.score >= 3 ? t.number : ''; });
  let ai = null, warn = '', who = '';                              // layer 2 picks (null = did not run)
  if ((GEMINI || OR_KEY) && evidence.some(e => e.candidates && e.candidates.length)) {
    try {
      const judged = await aiJudge(aiPrompt({ car, parts, evidence })), text = judged.text; who = judged.who;
      const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      const arr = Array.isArray(data.parts) ? data.parts : [];
      ai = {};
      parts.forEach(p => {
        const f = arr.find(x => +x.id === p.id) || {}, n = norm(f.number);
        ai[p.id] = { number: n && cand(p.id).some(c => norm(c.number) === n) ? n : '', note: String(f.note || '').slice(0, 160) };
      });
    } catch (e) { warn = 'تعذر تدقيق الذكاء الاصطناعي (' + (e.message || 'خطأ') + ')، النتيجة من الفلتر المحلي فقط.'; }
  }
  const picks = parts.map(p => {
    const L = local[p.id], c = cand(p.id), top = c[0];
    let number = '', level = 'red', note = '';
    if (!ai) {
      if (L && top.score >= 4) { number = L; level = 'yellow'; note = 'الفلتر المحلي فقط (بدون تأكيد الذكاء الاصطناعي)'; }
      else note = top ? 'نتيجة ضعيفة: مصدر واحد فقط' : 'لا توجد نتائج';
    } else {
      const A = ai[p.id].number;
      if (A && L && A === L) { number = A; const cc = c.find(x => x.number === A) || { hosts: [], score: 0 }, strong = cc.hosts.length >= 2 && cc.score >= 4; level = strong ? 'green' : 'yellow'; note = strong ? 'الطبقتان متفقتان' : 'الطبقتان متفقتان لكن المصدر ضعيف أو موقع واحد'; }
      else if (A && L) { number = A; level = 'yellow'; note = `اختلاف: الفلتر المحلي ${L} والذكاء الاصطناعي ${A}. ${ai[p.id].note}`; }
      else if (A) { number = A; level = 'yellow'; note = 'الذكاء الاصطناعي فقط (الفلتر المحلي لم يكتفِ). ' + ai[p.id].note; }
      else if (L) { note = `الفلتر المحلي اقترح ${L} ولم يؤكده الذكاء الاصطناعي. ${ai[p.id].note}`; }
      else note = top ? 'لا رقم مؤكد' : 'لا توجد نتائج';
    }
    return { id: p.id, number, level, note: note.trim() };
  });
  // the same number on two different parts is wrong. Exception: left/right twins of parts that really share one number (brake discs, pads...)
  const partOf = Object.fromEntries(parts.map(p => [p.id, p]));
  const baseKey = p => clean(partOf[p.id] && (partOf[p.id].en || partOf[p.id].query)).toLowerCase().replace(/\b(left|right|lh|rh|driver|passenger|side|lhd)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const SAME_OK = /brake disc|rotor|brake pad|tie rod|bearing|gas strut|lift support|horn|wiper|parking|sensor|washer/i;
  const byNum = {}; picks.forEach(p => { if (p.number) (byNum[p.number] = byNum[p.number] || []).push(p); });
  Object.values(byNum).forEach(arr => {
    if (arr.length < 2) return;
    const sameBase = new Set(arr.map(baseKey)).size === 1, okTwin = sameBase && SAME_OK.test(clean(partOf[arr[0].id].en || partOf[arr[0].id].query));
    arr.forEach(p => {
      if (okTwin) { if (p.level === 'green') p.level = 'yellow'; p.note = (p.note + ' · نفس الرقم لليمين واليسار: تأكد أن القطعة تخدم الجهتين').trim(); }
      else { p.note = 'رقم مكرر لقطعتين مختلفتين (حُذف)'; p.number = ''; p.level = 'red'; }
    });
  });
  const results = picks.map(p => {
    const c = cand(p.id).find(x => x.number === p.number);
    return { ...p, hosts: c ? c.hosts.length : 0, engines: c && c.engines ? c.engines.length : 0, links: c ? c.hosts.slice(0, 3) : [] };
  });
  return { results, source: ai ? 'ai' : 'local', who: ai ? who : '', warn };
}

// ---------- Read the car registration card photo (Gemini vision, DeepSeek/OpenRouter vision as fallback) ----------
const CARD_PROMPT = `You are reading a photo of a vehicle registration card (car license / بطاقة السيارة), usually Arabic and/or English. It may be tilted, blurry or a phone photo.
Extract the data and answer with ONE JSON object only, no other text, with these keys (use "" if a value is not visible):
{"vin":"17-character chassis/VIN number (رقم الهيكل / رقم الشاسيه)","make":"","model":"","year":"","color":"","plate":"plate number","engine_no":"","engine_cc":"","cylinders":"","fuel":"","body":"body type","seats":"","country":"","reg_expiry":""}
Rules: the VIN is exactly 17 characters of A-Z and 0-9 and never contains I, O or Q (read O as 0, I as 1, Q as 0). If you can read fewer or more than 17 characters, return exactly what you can read. Write Latin letters/numbers in English and keep the other values short. Do not invent anything.`;
function parseJsonLoose(t) {
  t = String(t || '').replace(/```json|```/g, '').trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < 0) throw new Error('no json');
  return JSON.parse(t.slice(a, b + 1));
}
async function cardGemini(mime, data) {
  const body = { contents: [{ parts: [{ inline_data: { mime_type: mime, data } }, { text: CARD_PROMPT }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI }, body: JSON.stringify(body), signal: T(60000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Gemini [' + r.status + ']: ' + String((j.error && j.error.message) || '').slice(0, 160));
  const c = (j.candidates || [])[0] || {};
  return parseJsonLoose(((c.content || {}).parts || []).map(p => p.text || '').join(''));
}
async function cardOpenRouter(mime, data) {
  const model = process.env.OPENROUTER_VISION_MODEL || 'google/gemini-2.0-flash-001';   // a vision model is needed; set OPENROUTER_VISION_MODEL to change it
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + OR_KEY },
    body: JSON.stringify({ model, temperature: 0, messages: [{ role: 'user', content: [{ type: 'text', text: CARD_PROMPT }, { type: 'image_url', image_url: { url: `data:${mime};base64,${data}` } }] }] }), signal: T(60000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('OpenRouter [' + r.status + ']: ' + String((j.error && j.error.message) || '').slice(0, 160));
  return parseJsonLoose(((j.choices || [])[0] || {}).message.content);
}
async function readCard(mime, data) {
  let out = null; const errs = [];
  if (GEMINI) { try { out = await cardGemini(mime, data); } catch (e) { errs.push(e.message); } }
  if (!out && OR_KEY) { try { out = await cardOpenRouter(mime, data); } catch (e) { errs.push(e.message); } }
  if (!out) throw new Error(errs.length ? 'تعذرت قراءة الصورة: ' + errs.join(' | ') : 'لا يوجد مفتاح ذكاء اصطناعي (GEMINI_API_KEY) في السيرفر');
  const clean = v => String(v == null ? '' : v).trim().slice(0, 60);
  const card = {};
  ['make', 'model', 'year', 'color', 'plate', 'engine_no', 'engine_cc', 'cylinders', 'fuel', 'body', 'seats', 'country', 'reg_expiry'].forEach(k => { card[k] = clean(out[k]); });
  const vin = String(out.vin || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[OQ]/g, '0').replace(/I/g, '1');
  return { vin, vinValid: /^[A-HJ-NPR-Z0-9]{17}$/.test(vin), card };
}

// ================= http =================
function checkBody(b, needEvidence) {
  return b && b.car && b.car.vin && Array.isArray(b.parts) && b.parts.length && b.parts.length <= 30 &&
    b.parts.every(p => Number.isInteger(p.id) && typeof p.query === 'string') && (!needEvidence || Array.isArray(b.evidence));
}
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/api/vin/scan' && req.method === 'POST') {
    if (PIN && req.headers['x-pin'] !== PIN) return sendJson(res, 401, { error: 'رمز الدخول مطلوب' });
    try {
      const body = await readBody(req, 6000000);
      const mime = /^image\/(jpeg|png|webp)$/.test(body.mime || '') ? body.mime : 'image/jpeg';
      const data = String(body.image || '').replace(/^data:[^,]*,/, '');
      if (data.length < 500) return sendJson(res, 400, { error: 'الصورة غير صالحة' });
      return sendJson(res, 200, await readCard(mime, data));
    } catch (e) { return sendJson(res, 502, { error: e.message || 'فشلت قراءة الصورة' }); }
  }

  if (url.pathname.startsWith('/api/vin/')) {
    const vin = url.pathname.split('/').pop().toUpperCase();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return sendJson(res, 400, { error: 'رقم الهيكل غير صحيح' });
    try {
      const r = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${vin}?format=json`);
      const j = await r.json();
      const o = j.Results[0] || {};
      if (!o.Make) { const w = vin.slice(0, 3); if (/^(WDD|WDC|WDB|WDF|W1K|W1N|W1V|W1W|W1Y|WMX|4JG|55S)/.test(w)) o.Make = 'MERCEDES-BENZ'; else if (/^(WBA|WBS|WBY|WBX|WB1|4US|5UX|5YM|5UM)/.test(w)) o.Make = 'BMW'; }
      return sendJson(res, 200, o);
    } catch (e) { return sendJson(res, 502, { error: 'تعذر الاتصال بخدمة فك الشفرة' }); }
  }

  if ((url.pathname === '/api/auto/search' || url.pathname === '/api/auto/match') && req.method === 'POST') {
    if (PIN && req.headers['x-pin'] !== PIN) return sendJson(res, 401, { error: 'رمز الدخول مطلوب' });
    try {
      const body = await readBody(req);
      if (url.pathname === '/api/auto/search') {
        if (!checkBody(body, false)) return sendJson(res, 400, { error: 'بيانات ناقصة' });
        const stat = { gemini: { a: 0, e: 0, ok: 0 }, serper: { a: 0, e: 0, ok: 0 }, exa: { a: 0, e: 0, ok: 0 }, tavily: { a: 0, e: 0, ok: 0 }, duckduckgo: { a: 0, e: 0, ok: 0 } };
        const list = sitesFor(makeKind(body.car.make));
        const evidence = await pool(body.parts, 3, p => searchPart(p, body.car, stat, list));
        const state = (k, on) => { if (!on) return 'off'; const x = stat[k]; return !x.a ? 'unused' : x.ok ? 'ok' : x.e === x.a ? 'fail' : 'empty'; };
        return sendJson(res, 200, { evidence, engines: { gemini: state('gemini', !!GEMINI), serper: state('serper', !!SERPER), exa: state('exa', !!EXA), tavily: state('tavily', true), duckduckgo: state('duckduckgo', true), ai: !!(GEMINI || OR_KEY) }, scopes: scopesFor(list), reasons: Object.fromEntries(Object.entries(stat).filter(([k, x]) => x.msg && !x.ok).map(([k, x]) => [k, x.msg])) });
      }
      if (!checkBody(body, true)) return sendJson(res, 400, { error: 'بيانات ناقصة' });
      return sendJson(res, 200, await matchStage(body));
    } catch (e) { return sendJson(res, 502, { error: e.message || 'فشل' }); }
  }

  fs.readFile(path.join(__dirname, 'index.html'), (err, data) => {
    if (err) return send(res, 500, 'text/plain', 'index.html not found');
    send(res, 200, 'text/html; charset=utf-8', data);
  });
}).listen(PORT, () => console.log('Auto Online running on port ' + PORT));
