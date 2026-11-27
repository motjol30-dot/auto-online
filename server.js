const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.6-flash';
const PIN = process.env.APP_PIN; // optional: protects your API key from strangers

const SITE_NAMES = ['Google','PartsSouq','MB Parts Giant','LLLParts','RealOEM','MB Parts Center','RockAuto','Amayama','FCP Euro','ECS Tuning','Pelican Parts','AutoZone',"O'Reilly Auto",'CarParts','Summit Racing','eBay Motors','Amazon Auto','Yandex'];

const send = (res, code, type, body) => { res.writeHead(code, { 'Content-Type': type }); res.end(body); };
const sendJson = (res, code, obj) => send(res, code, 'application/json; charset=utf-8', JSON.stringify(obj));
const readBody = req => new Promise((ok, no) => {
  let b = ''; req.on('data', c => { b += c; if (b.length > 20000) { req.destroy(); no(new Error('too big')); } });
  req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch (e) { no(e); } });
});

const host = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.hostname.replace(/^www\./, '').toLowerCase() : ''; } catch (e) { return ''; } };
const norm = n => String(n || '').toUpperCase().replace(/[\s\-.]/g, '');

// Only findings whose website really appears in Google's grounding sources are counted.
function score(findings, titles) {
  const by = {};
  findings.forEach(f => {
    const n = norm(f.number), h = host(f.url);
    if (!/^[A-Z0-9]{7,18}$/.test(n) || !h) return;
    if (!titles.some(t => t && (h.includes(t) || t.includes(h)))) return;
    const e = by[n] = by[n] || { n, hosts: new Set(), src: [] };
    if (!e.hosts.has(h)) { e.hosts.add(h); e.src.push({ site: f.site || h, url: f.url }); }
  });
  const list = Object.values(by).sort((a, b) => b.hosts.size - a.hosts.size);
  if (!list.length) return { level: 'red', best: '', count: 0, alts: [], sources: [] };
  const top = list[0], second = list[1] ? list[1].hosts.size : 0;
  const level = (top.hosts.size >= 3 && second <= 1) ? 'green'
    : (top.hosts.size >= 2 && top.hosts.size > second) ? 'yellow' : 'red';
  return { level, best: top.n, count: top.hosts.size,
    alts: list.slice(1, 4).map(x => ({ number: x.n, count: x.hosts.size })), sources: top.src };
}

async function aiPart({ car, part }) {
  const prompt = `Find the OEM part number for this car part by searching the web.
Car: ${car.make} ${car.model} ${car.year}${car.engine ? ', engine ' + car.engine : ''}
VIN: ${car.vin}
Part: ${part.query}

Search these websites first, one by one: ${SITE_NAMES.join(', ')}. Then check other reliable OEM catalogs and parts shops.
Return ONLY a JSON object, no other text:
{"findings":[{"site":"site name","number":"OEM part number","url":"https://exact page where you saw it"}],"notes":"short note"}
Rules: include a finding only if you actually saw that number on that page; never guess or invent; the part must fit this model, year and side/position; if nothing found return {"findings":[],"notes":"not found"}.`;
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], tools: [{ google_search: {} }] }),
    signal: AbortSignal.timeout(90000)
  });
  const j = await r.json();
  if (!r.ok) throw new Error((j.error && j.error.message) || ('Gemini error ' + r.status));
  const c = j.candidates && j.candidates[0];
  const text = ((c && c.content && c.content.parts) || []).map(p => p.text || '').join('');
  const chunks = (c && c.groundingMetadata && c.groundingMetadata.groundingChunks) || [];
  const titles = chunks.map(x => ((x.web && x.web.title) || '').toLowerCase());
  let data = { findings: [] };
  try { data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch (e) {}
  return score(Array.isArray(data.findings) ? data.findings : [], titles);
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

  if (url.pathname === '/api/ai-part' && req.method === 'POST') {
    if (PIN && req.headers['x-pin'] !== PIN) return sendJson(res, 401, { error: 'رمز الدخول مطلوب' });
    if (!KEY) return sendJson(res, 503, { error: 'مفتاح GEMINI_API_KEY غير مضبوط على السيرفر' });
    try {
      const body = await readBody(req);
      if (!body.car || !body.part || !body.part.query) return sendJson(res, 400, { error: 'بيانات ناقصة' });
      return sendJson(res, 200, await aiPart(body));
    } catch (e) { return sendJson(res, 502, { error: 'فشل البحث بالذكاء الاصطناعي: ' + e.message }); }
  }

  fs.readFile(path.join(__dirname, 'index.html'), (err, data) => {
    if (err) return send(res, 500, 'text/plain', 'index.html not found');
    send(res, 200, 'text/html; charset=utf-8', data);
  });
}).listen(PORT, () => console.log('Auto Online running on port ' + PORT));
