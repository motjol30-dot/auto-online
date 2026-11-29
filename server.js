const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const SERPER = process.env.SERPER_API_KEY;          // serper.dev  (Google results)
const EXA = process.env.EXA_API_KEY;                // exa.ai      (optional helper)
const OR_KEY = process.env.OPENROUTER_API_KEY;      // optional final AI check
const OR_MODEL = process.env.OPENROUTER_MODEL || 'openrouter/free';
const PIN = process.env.APP_PIN;                    // protects your keys from strangers

// ---- the 30 sites, in priority groups ----
const G1 = ['partsouq.com', 'mbpartsgiant.com', 'lllparts.co.uk', 'realoem.com', 'catcar.info', 'ilcats.ru', '7zap.com', 'amayama.com', 'megazip.net', 'jp-carparts.com'];
const G2 = ['mbpartscenter.com', 'mbparts.mbusa.com', 'bmwpartsdeal.com', 'getbmwparts.com', 'toyotapartsdeal.com', 'hondapartsnow.com', 'hyundaipartsdeal.com', 'kiapartsnow.com', 'gmpartsdirect.com', 'fordpartsgiant.com', 'moparpartsgiant.com'];
const G3 = ['fcpeuro.com', 'ecstuning.com', 'pelicanparts.com', 'rockauto.com', 'autozone.com', 'oreillyauto.com', 'carparts.com', 'summitracing.com', 'ebay.com'];

const send = (res, code, type, body) => { res.writeHead(code, { 'Content-Type': type }); res.end(body); };
const sendJson = (res, code, obj) => send(res, code, 'application/json; charset=utf-8', JSON.stringify(obj));
const readBody = req => new Promise((ok, no) => {
  let b = '';
  req.on('data', c => { b += c; if (b.length > 250000) { req.destroy(); no(new Error('too big')); } });
  req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch (e) { no(e); } });
});

// ================= search engines (Serper -> Exa -> DuckDuckGo) =================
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
async function ddgSearch(q) { // best effort only: may be blocked from hosting IPs
  const r = await fetch('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q), {
    headers: { 'User-Agent': 'AutoOnline/1.0' }, signal: T(15000)
  });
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
async function webSearch(query, domains) {
  let out = [];
  if (SERPER) { try { out = await serperSearch(domains.length ? `(${domains.map(d => 'site:' + d).join(' OR ')}) ${query}` : query); } catch (e) {} }
  if (out.length < 3 && EXA) { try { out = out.concat(await exaSearch(query, domains)); } catch (e) {} }
  if (!out.length) { try { out = await ddgSearch((domains.length ? domains.slice(0, 4).map(d => 'site:' + d).join(' OR ') + ' ' : '') + query); } catch (e) {} }
  return out;
}

// ================= local smart filter =================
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
const MAIN = /(bumper cover|headlight|door shell|front door|rear door|fender|hood|trunk lid|quarter panel|tail light|radiator|condenser|side view mirror|liftgate|tailgate)/i;
const SMALL = /\b(bolt|screw|nut|clip|washer|bracket|cap|seal|gasket)\b/i;
const rejectSmall = (q, title) => MAIN.test(q) && !SMALL.test(q) && SMALL.test(title);
function rejectDir(q, text) {
  if (/\bRight\b/i.test(q)) return /\b(LH|Left|Driver)\b/i.test(text) && !/\b(RH|Right|Passenger)\b/i.test(text);
  if (/\bLeft\b/i.test(q)) return /\b(RH|Right|Passenger)\b/i.test(text) && !/\b(LH|Left|Driver)\b/i.test(text);
  return false;
}
function collect(results, part, kind, map) {
  results.forEach(r => {
    const text = r.title + ' ' + r.snippet, host = hostOf(r.link);
    if (!host || rejectSmall(part.query, r.title) || rejectDir(part.query, text)) return;
    const pts = G1.some(d => host === d || host.endsWith('.' + d)) ? 3 : 1;
    extractNumbers(text, kind).forEach(n => {
      const c = map.get(n) || { number: n, score: 0, hosts: {}, ev: [] };
      if (!c.hosts[host]) { c.hosts[host] = r.link; c.score += pts; }
      if (c.ev.length < 2) c.ev.push((r.title + ' - ' + r.snippet).slice(0, 170));
      map.set(n, c);
    });
  });
}
async function searchPart(part, car) {
  const kind = makeKind(car.make), map = new Map(), base = part.query + ' OEM part number';
  for (const group of [G1, G2, G3, []]) {
    collect(await webSearch(base, group), part, kind, map);
    const top = Math.max(0, ...[...map.values()].map(c => c.score));
    if (top >= 4) break;
    if (!group.length) break;
  }
  const candidates = [...map.values()].sort((a, b) => b.score - a.score).slice(0, 4)
    .map(c => ({ number: c.number, score: c.score, hosts: Object.entries(c.hosts).slice(0, 4).map(([h, u]) => ({ h, u })), ev: c.ev }));
  return { id: part.id, candidates };
}
async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

// ================= final AI check (optional) =================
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
function aiPrompt({ car, parts, evidence }) {
  const block = parts.map(p => {
    const e = (evidence.find(x => x.id === p.id) || {}).candidates || [];
    const lines = e.length ? e.map(c => `   - ${c.number} (score ${c.score}; sites: ${c.hosts.map(x => x.h).join(', ')}) e.g. "${(c.ev[0] || '').slice(0, 120)}"`).join('\n') : '   (no candidates)';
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
async function matchStage({ car, parts, evidence }) {
  const cand = id => ((evidence.find(x => x.id === id) || {}).candidates || []);
  // local decision (voting): accept the leader only if it is strong enough
  let picks = parts.map(p => { const t = cand(p.id)[0]; return { id: p.id, number: t && t.score >= 4 ? t.number : '', note: t ? (t.score >= 4 ? 'تصويت محلي' : 'ضعيف: مصدر واحد فقط') : 'لا توجد نتائج' }; });
  let source = 'local', warn = '';
  if (OR_KEY && evidence.some(e => e.candidates && e.candidates.length)) {
    try {
      const text = await orChat(aiPrompt({ car, parts, evidence }));
      const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      const arr = Array.isArray(data.parts) ? data.parts : [];
      picks = parts.map(p => {
        const f = arr.find(x => +x.id === p.id) || {}, n = norm(f.number);
        const ok = n && cand(p.id).some(c => norm(c.number) === n);
        return { id: p.id, number: ok ? n : '', note: String(f.note || (ok ? '' : 'لا رقم مؤكد')).slice(0, 160) };
      });
      source = 'ai';
    } catch (e) { warn = 'تعذر تدقيق الذكاء الاصطناعي (' + (e.message || 'خطأ') + ')، اعتُمد التصويت المحلي.'; }
  }
  // same number for two different parts -> remove from both
  const cnt = {}; picks.forEach(p => { if (p.number) cnt[p.number] = (cnt[p.number] || 0) + 1; });
  picks.forEach(p => { if (p.number && cnt[p.number] > 1) { p.note = 'رقم مكرر لقطعتين مختلفتين (حُذف)'; p.number = ''; } });
  const results = picks.map(p => {
    const c = cand(p.id).find(x => norm(x.number) === p.number);
    return { id: p.id, number: p.number, note: p.note, hosts: c ? c.hosts.length : 0, links: c ? c.hosts.slice(0, 3) : [] };
  });
  return { results, source, warn };
}

// ================= http =================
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

  if ((url.pathname === '/api/auto/search' || url.pathname === '/api/auto/match') && req.method === 'POST') {
    if (PIN && req.headers['x-pin'] !== PIN) return sendJson(res, 401, { error: 'رمز الدخول مطلوب' });
    try {
      const body = await readBody(req);
      if (url.pathname === '/api/auto/search') {
        if (!checkBody(body, false)) return sendJson(res, 400, { error: 'بيانات ناقصة' });
        const evidence = await pool(body.parts, 3, p => searchPart(p, body.car));
        return sendJson(res, 200, { evidence, engines: { serper: !!SERPER, exa: !!EXA, ai: !!OR_KEY } });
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
