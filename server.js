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

// ---- the 30 sites in priority order ----
const SITES = ['partsouq.com', 'mbpartsgiant.com', 'lllparts.co.uk', 'realoem.com', 'catcar.info', 'ilcats.ru', '7zap.com', 'amayama.com', 'megazip.net', 'jp-carparts.com',
  'mbpartscenter.com', 'mbparts.mbusa.com', 'bmwpartsdeal.com', 'getbmwparts.com', 'toyotapartsdeal.com',
  'hondapartsnow.com', 'hyundaipartsdeal.com', 'kiapartsnow.com', 'gmpartsdirect.com', 'fordpartsgiant.com', 'moparpartsgiant.com',
  'fcpeuro.com', 'ecstuning.com', 'pelicanparts.com', 'rockauto.com', 'autozone.com', 'oreillyauto.com', 'carparts.com', 'summitracing.com', 'ebay.com'];
const TOP10 = SITES.slice(0, 10); // strongest catalogs: 3 points, the rest 1 point
const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };

// ---- English part dictionary (used by layer 1 to understand what a result is about) ----
const DICT = ["Front Bumper Cover", "Rear Bumper Cover", "Front Bumper Absorber", "Front Bumper Reinforcement Bar", "Rear Bumper Reinforcement Bar", "Front Upper Grille", "Front Lower Bumper Grille", "Tow Hook Eye Cover", "Rear Bumper Diffuser", "Rear Trunk Spoiler", "Front Fender", "Rear Quarter Panel", "Fender Liner", "Wheel Arch Molding", "Hood Panel", "Hood Hinge", "Hood Latch Lock", "Hood Lift Support Strut", "Trunk Lid", "Tailgate Liftgate", "Trunk Hinge", "Trunk Lock Actuator", "Trunk Lift Support Strut", "Front Door Shell", "Rear Door Shell", "Exterior Door Handle", "Door Lock Actuator", "Window Regulator", "Door Hinge", "Rocker Panel Molding", "Side View Mirror Assembly", "Mirror Glass", "Mirror Cap Cover", "Engine Splash Shield", "Fuel Filler Door", "Sunroof Glass Panel", "Headlight Assembly", "Headlight Control Module Ballast", "Headlight Mounting Bracket", "Outer Tail Light Assembly", "Inner Tail Light Assembly", "Front Fog Light Assembly", "Rear Bumper Reflector", "Mirror Turn Signal Lamp", "Third Brake Light", "Parking Assist Sensor", "Front Distance Radar Sensor", "Surround View Camera", "Headlight Washer Nozzle", "Windshield Wiper Motor", "Windshield Wiper Arm", "Radiator Core Support", "Engine Coolant Radiator", "A/C Condenser", "Intercooler Charge Air Cooler", "Engine Oil Cooler", "Transmission Oil Cooler", "Radiator Cooling Fan Assembly", "Coolant Expansion Tank", "Windshield Washer Reservoir", "Air Cleaner Filter Box", "Air Intake Duct Hose", "Water Pump", "Engine Coolant Thermostat", "A/C Compressor", "Alternator", "Starter Motor", "Engine Mount", "Transmission Mount", "Mass Air Flow Sensor", "Oxygen O2 Sensor", "Front Lower Control Arm", "Front Upper Control Arm", "Rear Control Arm", "Front Strut Shock Absorber", "Rear Shock Absorber", "Coil Spring", "Strut Mount", "Front Steering Knuckle", "Wheel Hub Bearing Assembly", "Stabilizer Sway Bar Link", "Stabilizer Sway Bar", "Outer Tie Rod End", "Inner Tie Rod End", "Steering Rack and Pinion", "Front CV Axle Shaft", "Brake Caliper", "Brake Rotor Disc", "Brake Pad Set", "ABS Wheel Speed Sensor", "Front Subframe Crossmember", "Rear Subframe Crossmember", "Driver Steering Wheel Airbag", "Passenger Dashboard Airbag", "Curtain Side Airbag", "Seat Side Airbag", "Knee Airbag", "Front Seat Belt Assembly", "Rear Seat Belt Assembly", "Airbag Control Module SRS", "Hood", "Front Door", "Rear Door", "Front Door Handle", "Rear Door Handle", "Rocker Panel", "Front Grille", "Engine Cover", "Tail Light Assembly", "Fog Light", "Side View Mirror", "Control Arm", "Front Strut", "Steering Knuckle", "Sway Bar Link", "CV Axle", "Main Radiator", "Auxiliary Radiator / Intercooler", "Cooling Fan Assembly", "Air Intake Duct", "Headlight Bracket", "Front Bumper Bracket", "Rear Bumper Bracket", "Hood Strut", "Trunk Strut", "Hood Latch", "Trunk Lock Latch", "Curtain Airbag", "Steering Wheel Airbag", "Passenger Airbag", "Seat Belt", "Front View Camera", "Rear View Camera", "Hood Panel Bonnet", "Front Left Hood Hinge Assembly", "Front Right Hood Hinge Assembly", "Front Hood Release Cable Assembly", "Front Hood Latch Lock Assembly", "Front Left Fender Wing Side Panel", "Front Right Fender Wing Side Panel", "Front Bumper Cover Fascia Trim", "Front Bumper Lower Lip Spoiler Valance", "Front Upper Radiator Grille Kidney Grille", "Front Bumper Lower Grille Center Mesh Insert", "Front Bumper Reinforcement Bar Impact Beam Absorber Carrier", "Front Bumper Energy Absorber Foam Styrofoam Impact Pad", "Front License Plate Bracket Holder", "Front Radiator Support Core Support Front End Carrier", "Lower Radiator Support Bracket Crossmember Carrier", "Front Left Frame Rail Side Member Longitudinal Extension", "Front Right Frame Rail Side Member Longitudinal Extension", "Front Left Headlight Headlamp Assembly", "Front Right Headlight Headlamp Assembly", "Front Left Headlight Mounting Bracket Support", "Front Right Headlight Mounting Bracket Support", "Front Left Bumper Retainer Bracket Guide Slide", "Front Right Bumper Retainer Bracket Guide Slide", "Front Left Fog Light Fog Lamp Assembly", "Front Right Fog Light Fog Lamp Assembly", "Front Left Fog Light Bezel Cover Trim", "Front Right Fog Light Bezel Cover Trim", "Front Left Headlight Washer Nozzle Jet Actuator", "Front Right Headlight Washer Nozzle Jet Actuator", "Front Parking Aid Sensor PDC Ultrasonic Sensor", "Front Adaptive Cruise Control Distance Radar Sensor", "Front Surround View Grille Camera Assembly", "Engine Coolant Radiator Assembly", "A/C Condenser Assembly", "Auxiliary Radiator Transmission Oil Cooler Secondary Cooler", "Radiator Cooling Fan Assembly with Shroud and Motor", "Front Radiator Air Duct Air Guide Deflector Shroud", "Engine Coolant Expansion Tank Overflow Reservoir", "Windshield Washer Fluid Reservoir Tank", "Engine Air Cleaner Filter Box Housing Assembly", "A/C Compressor Assembly with Clutch", "A/C Refrigerant Discharge Suction Hose Pipe Line", "Alternator Generator Assembly", "Engine Water Pump Assembly", "Front Horn Assembly", "Left Side Door Mirror Wing Mirror Assembly", "Right Side Door Mirror Wing Mirror Assembly", "Front Left Door Shell Panel", "Front Right Door Shell Panel", "Rear Left Door Shell Panel", "Rear Right Door Shell Panel", "Front Left Exterior Door Handle Assembly", "Front Right Exterior Door Handle Assembly", "Rear Left Exterior Door Handle Assembly", "Rear Right Exterior Door Handle Assembly", "Left Side Rocker Panel Molding Side Skirt Cover", "Right Side Rocker Panel Molding Side Skirt Cover", "Trunk Lid Tailgate Boot Lid", "Rear Trunk Lid Tailgate Lock Latch Actuator Assembly", "Rear Left Trunk Lid Tailgate Lift Support Gas", "Rear Right Trunk Lid Tailgate Lift Support Gas", "Upper Rear Bumper Cover Fascia Trim", "Rear Bumper Lower Diffuser Valance Lower Cover", "Rear Left Quarter Panel Rear Fender", "Rear Right Quarter Panel Rear Fender", "Front Left Wheel Arch Molding Fender Flare Trim", "Front Right Wheel Arch Molding Fender Flare Trim", "Rear Left Wheel Arch Molding Fender Flare Trim", "Rear Right Wheel Arch Molding Fender Flare Trim", "Rear Left Outer Tail Light Quarter Panel Lamp", "Rear Right Outer Tail Light Quarter Panel Lamp", "Rear Left Inner Tail Light Trunk Lid Lamp", "Rear Right Inner Tail Light Trunk Lid Lamp", "Front Windshield Glass Windscreen Assembly", "Rear Window Glass Backglass Heated Tailgate Glass", "Front Left Door Window Glass", "Front Right Door Window Glass", "Rear Left Door Window Glass", "Rear Right Door Window Glass", "Front Left Wheel Arch Liner Fender Splash Shield", "Front Right Wheel Arch Liner Fender Splash Shield", "Rear Left Wheel Arch Liner Fender Splash Shield", "Rear Right Wheel Arch Liner Fender Splash Shield", "Lower Engine Splash Shield Underbody Undercover Skid Plate", "Upper Engine Cosmetic Cover Acoustic Engine Hood Cover", "Front Left Steering Knuckle Wheel Hub Carrier Upright", "Front Right Steering Knuckle Wheel Hub Carrier Upright", "Front Left Lower Control Arm Wishbone Track Control", "Front Right Lower Control Arm Wishbone Track Control", "Front Left CV Axle Shaft Drive Shaft Assembly", "Front Right CV Axle Shaft Drive Shaft Assembly", "Front Left Shock Absorber Suspension Strut Assembly", "Front Right Shock Absorber Suspension Strut Assembly", "Front Left Stabilizer Sway Bar End Link", "Front Right Stabilizer Sway Bar End Link", "Front Left Steering Tie Rod End Assembly", "Front Right Steering Tie Rod End Assembly", "Steering Gear Rack and Pinion Assembly", "Front Left Brake Disc Rotor", "Front Right Brake Disc Rotor", "Front Left Brake Caliper Assembly", "Front Right Brake Caliper Assembly", "Driver Steering Wheel Airbag Module", "Front Passenger Dashboard Airbag Module", "Driver Knee Airbag Module", "Left Side Roof Curtain Airbag Module", "Right Side Roof Curtain Airbag Module", "Front Left Seat Belt Retractor Pretensioner Assembly", "Front Right Seat Belt Retractor Pretensioner Assembly", "Front Impact Crash Sensor"];

const send = (res, code, type, body) => { res.writeHead(code, { 'Content-Type': type }); res.end(body); };
const sendJson = (res, code, obj) => send(res, code, 'application/json; charset=utf-8', JSON.stringify(obj));
const readBody = req => new Promise((ok, no) => {
  let b = '';
  req.on('data', c => { b += c; if (b.length > 250000) { req.destroy(); no(new Error('too big')); } });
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
  mb: /\bA?[ -]?\d{3}[ -]?\d{3}[ -]?\d{2}[ -]?\d{2}\b/g,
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
  const alts = String(part.en || '').split(/\s\/\s/).map(x => x.trim()).filter(Boolean);
  return alts.length > 1 ? alts.some(a => relevantOne({ ...part, en: a }, title, snippet)) : relevantOne(part, title, snippet);
}
function relevantOne(part, title, snippet) {
  const req = part.en || '', dir = String(part.dir || '');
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
    const pts = TOP10.some(d => host === d || host.endsWith('.' + d)) ? 3 : 1;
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
async function geminiSearch(part, car, kind, map, stat) {
  const s = stat.gemini; s.a++;
  try {
    const { text, titles } = await geminiCall(`Find the genuine OEM part number for this car part by searching Google.
Car: ${car.make} ${car.model} ${car.year}${car.engine ? ', engine ' + car.engine : ''}, VIN ${car.vin}
Part: ${part.query}
Search these websites first, then other reliable catalogs: ${SITES.join(', ')}.
Return ONLY this JSON, no other text:
{"findings":[{"site":"domain","number":"OEM part number","url":"exact page URL","title":"page title","text":"short exact text from the page that contains the number"}]}
Rules: report only numbers you actually saw on a page; never guess or invent; it must fit this model, year and side/position; if nothing found return {"findings":[]}.`, true);
    let data = {}; try { data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch (e) {}
    const results = (Array.isArray(data.findings) ? data.findings : []).filter(f => {
      const h = hostOf(f.url || ''); return h && titles.some(t => t && (h.includes(t) || t.includes(h)));
    }).map(f => ({ title: String(f.title || f.site || ''), link: f.url, snippet: String(f.text || '') + ' ' + String(f.number || '') }));
    if (collect(results, part, kind, map, 'gemini') > 0) s.ok++;
  } catch (e) { s.e++; s.msg = String(e.message || e).slice(0, 400); }
}

// ---------- fallback engines: used only for parts Gemini did not find; each takes its own share of the 30 sites, all at once ----------
//   serper 10 sites, exa 10 sites, tavily 5 sites, duckduckgo 5 sites
const ENGINES = [
  { name: 'serper', sites: SITES.slice(0, 10), on: () => !!SERPER, run: (q, d) => serperSearch('(' + d.map(x => 'site:' + x).join(' OR ') + ') ' + q) },
  { name: 'exa', sites: SITES.slice(10, 20), on: () => !!EXA, run: (q, d) => exaSearch(q, d) },
  { name: 'tavily', sites: SITES.slice(20, 25), on: () => true, run: (q, d) => tavilySearch(q, d) },
  { name: 'duckduckgo', sites: SITES.slice(25), on: () => true, run: (q, d) => ddgSearch(d.map(x => 'site:' + x).join(' OR ') + ' ' + q) }
];
const SCOPES = { gemini: 30, serper: 10, exa: 10, tavily: 5, duckduckgo: 5 };
const topScore = map => Math.max(0, ...[...map.values()].map(c => c.score));
async function searchPart(part, car, stat) {
  const kind = makeKind(car.make), map = new Map(), base = part.query + ' OEM part number';
  const one = async (name, run, domains) => {
    const s = stat[name]; s.a++;
    let res = []; try { res = await run(base, domains); } catch (e) { s.e++; s.msg = String(e.message || e).slice(0, 300); return; }
    if (collect(res, part, kind, map, name) > 0) s.ok++;
  };
  const g = stat.gemini;
  if (GEMINI && !(g.ok === 0 && g.e >= 2)) await geminiSearch(part, car, kind, map, stat);   // first; stop trying after two failures in a row
  if (topScore(map) < 3) {                                                                   // Gemini did not find it: the engines search together
    await Promise.all(ENGINES.filter(e => e.on()).map(e => one(e.name, e.run, e.sites)));
    if (!map.size) await one('tavily', tavilySearch, []);                                    // nothing anywhere: one open-web try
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
      if (A && L && A === L) { number = A; const h = (c.find(x => x.number === A) || { hosts: [] }).hosts.length; level = h >= 2 ? 'green' : 'yellow'; note = h >= 2 ? 'الطبقتان متفقتان' : 'الطبقتان متفقتان لكن من موقع واحد'; }
      else if (A && L) { number = A; level = 'yellow'; note = `اختلاف: الفلتر المحلي ${L} والذكاء الاصطناعي ${A}. ${ai[p.id].note}`; }
      else if (A) { number = A; level = 'yellow'; note = 'الذكاء الاصطناعي فقط (الفلتر المحلي لم يكتفِ). ' + ai[p.id].note; }
      else if (L) { note = `الفلتر المحلي اقترح ${L} ولم يؤكده الذكاء الاصطناعي. ${ai[p.id].note}`; }
      else note = top ? 'لا رقم مؤكد' : 'لا توجد نتائج';
    }
    return { id: p.id, number, level, note: note.trim() };
  });
  const cnt = {}; picks.forEach(p => { if (p.number) cnt[p.number] = (cnt[p.number] || 0) + 1; });
  picks.forEach(p => { if (p.number && cnt[p.number] > 1) { p.note = 'رقم مكرر لقطعتين مختلفتين (حُذف)'; p.number = ''; p.level = 'red'; } });
  const results = picks.map(p => {
    const c = cand(p.id).find(x => x.number === p.number);
    return { ...p, hosts: c ? c.hosts.length : 0, engines: c && c.engines ? c.engines.length : 0, links: c ? c.hosts.slice(0, 3) : [] };
  });
  return { results, source: ai ? 'ai' : 'local', who: ai ? who : '', warn };
}

// ================= http =================

// ================= is this exact VIN sold or still at auction? (plain search engines, no AI) =================
const AUCTION_HOSTS = /copart|iaai|bid\.cars|bidfax|autobidmaster|salvagebid|poctra|stat\.vin|carfast|bidcars|sca\.auction|manheim|openlane|acvauctions|cars\.com|carfax|autotrader|cargurus/i;
const SOLD_RX = /\bsold\b|sale ended|final bid|winning bid|auction ended|sold for|sold at auction/i;
const LIVE_RX = /auction countdown|current bid|minimum bid|upcoming auction|live auction|place a bid|bid now|buy it now|auction in:/i;
function classifySale(vin, results) {
  const V = String(vin).toUpperCase(), hits = [];
  for (const r of results) {
    const text = ((r.title || '') + ' ' + (r.snippet || '') + ' ' + (r.link || '')).toUpperCase();
    if (!text.includes(V)) continue;                       // only pages that show the FULL VIN count (never a car that only starts the same)
    const t = (r.title || '') + ' ' + (r.snippet || ''), h = hostOf(r.link);
    if (!AUCTION_HOSTS.test(h) && !/auction/i.test(t)) continue;
    hits.push({ link: r.link, host: h, sold: SOLD_RX.test(t), live: LIVE_RX.test(t) });
  }
  const sold = hits.some(x => x.sold && !x.live), live = hits.some(x => x.live && !x.sold), both = hits.some(x => x.sold && x.live);
  const links = hits.slice(0, 3).map(x => ({ host: x.host, link: x.link }));
  if (sold && live) return { status: 'conflict', links };
  if (sold) return { status: 'sold', links };
  if (live) return { status: 'auction', links };
  if (both) return { status: 'conflict', links };
  return { status: hits.length ? 'seen' : 'none', links };
}
async function saleCheck(vin) {
  const engines = [];
  if (SERPER) engines.push(q => serperSearch(q));
  if (EXA) engines.push(q => exaSearch(q, []));
  engines.push(q => tavilySearch(q, []));
  engines.push(q => ddgSearch(q));
  const queries = [`"${vin}" copart iaai auction`, `"${vin}" sold auction`, `"${vin}"`];
  let all = [], errors = 0;
  for (const eng of engines) {
    for (const q of queries) {
      try { all = all.concat(await eng(q)); } catch (e) { errors++; }
    }
    const c = classifySale(vin, all);
    if (c.status !== 'none') return c;                    // first engine that shows this exact VIN decides
  }
  const c = classifySale(vin, all);
  return Object.assign(c, errors >= engines.length * queries.length ? { error: true } : {});
}

// ================= approximate prices per region (plain search engines, no AI) =================
// Only pages whose title/snippet show the exact OEM number count. Rates are approximate (set USD_PER_EUR etc. as env to change them).
const RATE = { USD: 1, EUR: +process.env.USD_PER_EUR || 1.08, GBP: +process.env.USD_PER_GBP || 1.27, CNY: +process.env.USD_PER_CNY || 0.14 };
const REGIONS = {
  us: ['mbpartsgiant.com', 'mbpartscenter.com', 'bmwpartsdeal.com', 'getbmwparts.com', 'fcpeuro.com', 'ecstuning.com', 'rockauto.com', 'ebay.com'],
  eu: ['lllparts.co.uk', 'autodoc.co.uk', 'autodoc.de', 'kfzteile24.de', 'ebay.de', 'ebay.co.uk', 'ebay.fr', 'ebay.it'],
  cn: ['alibaba.com', 'aliexpress.com', '1688.com', 'taobao.com']
};
const PRICE_RX = [
  [/(?:US\s?\$|USD\s?|\$)\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi, 'USD'],
  [/(?:€|EUR\s?)\s?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)|(?<![\w.,])(\d{1,5}(?:[.,]\d{1,2})?)\s?(?:€|EUR\b)/gi, 'EUR'],
  [/(?:£|GBP\s?)\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi, 'GBP'],
  [/(?:CN¥|RMB\s?|CNY\s?|¥|￥)\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)|(?<![\w.,])(\d{1,6}(?:\.\d{1,2})?)\s?(?:元|RMB|CNY)/gi, 'CNY']
];
function toNum(str, cur) {
  let t = String(str);
  if (cur === 'EUR') {            // 1.234,56 or 1,234.56 or 12,50
    if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(/,/g, '');
  } else t = t.replace(/,/g, '');
  const n = parseFloat(t); return isFinite(n) ? n : NaN;
}
function pricesFrom(text) {
  const out = [];
  for (const [rx, cur] of PRICE_RX) {
    rx.lastIndex = 0; let m;
    while ((m = rx.exec(text))) {
      const v = toNum(m[1] || m[2], cur);
      if (v >= 3 && v <= 30000) out.push({ cur, v, usd: v * RATE[cur] });
    }
  }
  return out;
}
const normNum = x => String(x || '').toUpperCase().replace(/[\s\-.]/g, '');
function regionStats(number, results, domains) {
  const N = normNum(number), vals = [], links = [];
  for (const r of results) {
    const h = hostOf(r.link);
    if (!domains.some(d => h === d || h.endsWith('.' + d))) continue;
    const text = (r.title || '') + ' ' + (r.snippet || '');
    if (!normNum(text + ' ' + r.link).includes(N)) continue;           // the page must show this exact number
    const pr = pricesFrom(text); if (!pr.length) continue;
    pr.forEach(p => vals.push(p)); if (links.length < 2) links.push({ host: h, link: r.link });
  }
  if (!vals.length) return { n: 0 };
  const usd = vals.map(v => v.usd).sort((a, b) => a - b);
  return { n: usd.length, min: Math.round(usd[0]), max: Math.round(usd[usd.length - 1]), cur: [...new Set(vals.map(v => v.cur))], links };
}
async function regionSearch(number, domains) {
  const engines = [];
  if (SERPER) engines.push(q => serperSearch('(' + domains.map(x => 'site:' + x).join(' OR ') + ') ' + q));
  if (EXA) engines.push(q => exaSearch(q, domains));
  engines.push(q => tavilySearch(q, domains));
  engines.push(q => ddgSearch(domains.slice(0, 5).map(x => 'site:' + x).join(' OR ') + ' ' + q));
  const q = `"${number}" price`;
  let all = [], errors = 0;
  for (const eng of engines) {
    try { all = all.concat(await eng(q)); } catch (e) { errors++; }
    const st = regionStats(number, all, domains);
    if (st.n) return st;                                                // first engine that shows a price for this number decides
  }
  return errors >= engines.length ? { n: 0, error: true } : { n: 0 };
}
async function priceCheck(parts) {
  const out = [];
  await pool(parts, 3, async p => {
    const [us, eu, cn] = await Promise.all(['us', 'eu', 'cn'].map(k => regionSearch(p.number, REGIONS[k])));
    out.push({ id: p.id, us, eu, cn });
  });
  return out;
}

// ================= which countries use the app (one count per device, no IP kept) =================
const crypto = require('crypto');
const VISITS_FILE = process.env.VISITS_FILE || path.join(__dirname, 'visitors.json');
let VISITS = {};                       // { 'LY': ['<short hash of a random device id>', ...] }
try { VISITS = JSON.parse(fs.readFileSync(VISITS_FILE, 'utf8')) || {}; } catch (e) { VISITS = {}; }
let visitsDirty = false;
setInterval(() => { if (!visitsDirty) return; visitsDirty = false; fs.writeFile(VISITS_FILE, JSON.stringify(VISITS), () => {}); }, 15000).unref();
const IP_CACHE = new Map();
const okCC = c => /^[A-Z]{2}$/.test(c || '') && !['XX', 'T1', 'ZZ'].includes(c);
async function countryOf(req) {
  const h = req.headers;
  for (const k of ['cf-ipcountry', 'x-vercel-ip-country', 'cloudfront-viewer-country', 'x-appengine-country', 'x-country-code']) {
    const c = String(h[k] || '').toUpperCase(); if (okCC(c)) return c;
  }
  const ip = String(h['cf-connecting-ip'] || h['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim().replace(/^::ffff:/, '');
  if (!ip || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1|fc|fd)/i.test(ip)) return '';
  const hit = IP_CACHE.get(ip); if (hit && Date.now() - hit.t < 3600e3) return hit.c;
  let c = '';
  try {
    const r = await fetch('https://ipwho.is/' + encodeURIComponent(ip) + '?fields=success,country_code', { signal: AbortSignal.timeout(4000) });
    const j = await r.json(); if (j && j.success && okCC(String(j.country_code).toUpperCase())) c = String(j.country_code).toUpperCase();
  } catch (e) {}
  if (IP_CACHE.size > 2000) IP_CACHE.clear();
  IP_CACHE.set(ip, { c, t: Date.now() });                // the IP itself is never stored on disk
  return c;
}
function checkBody(b, needEvidence) {
  return b && b.car && b.car.vin && Array.isArray(b.parts) && b.parts.length && b.parts.length <= 30 &&
    b.parts.every(p => Number.isInteger(p.id) && typeof p.query === 'string') && (!needEvidence || Array.isArray(b.evidence));
}
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname.startsWith('/api/vin/')) {
    const vin = url.pathname.split('/').pop().toUpperCase();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return sendJson(res, 400, { error: 'رقم الهيكل غير صحيح' });
    try {
      const r = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${vin}?format=json`);
      const j = await r.json();
      return sendJson(res, 200, j.Results[0] || {});
    } catch (e) { return sendJson(res, 502, { error: 'تعذر الاتصال بخدمة فك الشفرة' }); }
  }

  if (url.pathname === '/api/visit' && req.method === 'POST') {
    if (PIN && req.headers['x-pin'] !== PIN) return sendJson(res, 401, { error: 'رمز الدخول مطلوب' });
    try {
      const body = await readBody(req); const id = String(body.id || '');
      if (!/^[\w-]{16,64}$/.test(id)) return sendJson(res, 400, { error: 'bad id' });
      const cc = await countryOf(req); if (!cc) return sendJson(res, 200, { ok: true, country: '' });
      const hash = crypto.createHash('sha256').update(id).digest('hex').slice(0, 16);
      const list = VISITS[cc] || (VISITS[cc] = []);
      if (!list.includes(hash) && list.length < 100000) { list.push(hash); visitsDirty = true; }
      return sendJson(res, 200, { ok: true, country: cc });
    } catch (e) { return sendJson(res, 400, { error: 'bad request' }); }
  }
  if (url.pathname === '/api/countries' && req.method === 'GET') {
    if (PIN && req.headers['x-pin'] !== PIN) return sendJson(res, 401, { error: 'رمز الدخول مطلوب' });
    return sendJson(res, 200, Object.entries(VISITS).map(([code, l]) => ({ code, count: l.length })).filter(x => x.count).sort((a, b) => b.count - a.count));
  }

  if (url.pathname === '/api/prices' && req.method === 'POST') {
    if (PIN && req.headers['x-pin'] !== PIN) return sendJson(res, 401, { error: 'رمز الدخول مطلوب' });
    try {
      const body = await readBody(req);
      const parts = (Array.isArray(body.parts) ? body.parts : []).filter(p => Number.isInteger(p.id) && typeof p.number === 'string' && normNum(p.number).length >= 6 && normNum(p.number).length <= 20).slice(0, 15);
      if (!parts.length) return sendJson(res, 400, { error: 'لا توجد أرقام قطع صالحة' });
      return sendJson(res, 200, { rates: RATE, prices: await priceCheck(parts) });
    } catch (e) { return sendJson(res, 502, { error: 'تعذر فحص الأسعار' }); }
  }

  if (url.pathname.startsWith('/api/sale/')) {
    if (PIN && req.headers['x-pin'] !== PIN) return sendJson(res, 401, { error: 'رمز الدخول مطلوب' });
    const vin = url.pathname.split('/').pop().toUpperCase();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return sendJson(res, 400, { error: 'رقم الهيكل غير صحيح' });
    try { return sendJson(res, 200, await saleCheck(vin)); }
    catch (e) { return sendJson(res, 502, { error: 'تعذر فحص المزادات' }); }
  }

  if ((url.pathname === '/api/auto/search' || url.pathname === '/api/auto/match') && req.method === 'POST') {
    if (PIN && req.headers['x-pin'] !== PIN) return sendJson(res, 401, { error: 'رمز الدخول مطلوب' });
    try {
      const body = await readBody(req);
      if (url.pathname === '/api/auto/search') {
        if (!checkBody(body, false)) return sendJson(res, 400, { error: 'بيانات ناقصة' });
        const stat = { gemini: { a: 0, e: 0, ok: 0 }, serper: { a: 0, e: 0, ok: 0 }, exa: { a: 0, e: 0, ok: 0 }, tavily: { a: 0, e: 0, ok: 0 }, duckduckgo: { a: 0, e: 0, ok: 0 } };
        const evidence = await pool(body.parts, 3, p => searchPart(p, body.car, stat));
        const state = (k, on) => { if (!on) return 'off'; const x = stat[k]; return !x.a ? 'unused' : x.ok ? 'ok' : x.e === x.a ? 'fail' : 'empty'; };
        return sendJson(res, 200, { evidence, engines: { gemini: state('gemini', !!GEMINI), serper: state('serper', !!SERPER), exa: state('exa', !!EXA), tavily: state('tavily', true), duckduckgo: state('duckduckgo', true), ai: !!(GEMINI || OR_KEY) }, scopes: SCOPES, reasons: Object.fromEntries(Object.entries(stat).filter(([k, x]) => x.msg && !x.ok).map(([k, x]) => [k, x.msg])) });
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
