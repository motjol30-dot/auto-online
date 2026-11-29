const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const KEY = process.env.OPENROUTER_API_KEY;
// 'openrouter/free' = OpenRouter picks any currently available free model. Set OPENROUTER_MODEL to force a specific one.
const MODEL = process.env.OPENROUTER_MODEL || 'openrouter/free';
const PIN = process.env.APP_PIN; // optional but recommended: stops strangers from using your key

const SITE_NAMES = ['PartsSouq', 'MB Parts Giant', 'LLLParts', 'RealOEM', 'MB Parts Center', 'RockAuto', 'Amayama', 'FCP Euro', 'ECS Tuning', 'Pelican Parts', 'AutoZone', "O'Reilly Auto", 'CarParts', 'Summit Racing', 'eBay Motors', 'Amazon Auto', 'Yandex', 'Google'];

const send = (res, code, type, body) => { res.writeHead(code, { 'Content-Type': type }); res.end(body); };
const sendJson = (res, code, obj) => send(res, code, 'application/json; charset=utf-8', JSON.stringify(obj));
const readBody = req => new Promise((ok, no) => {
  let b = '';
  req.on('data', c => { b += c; if (b.length > 80000) { req.destroy(); no(new Error('too big')); } });
  req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch (e) { no(e); } });
});

function orError(r, j) {
  let m = j && j.error && (j.error.message || j.error);
  if (m && typeof m !== 'string') m = JSON.stringify(m);
  if (r.status === 401) return 'مفتاح OPENROUTER_API_KEY غير صحيح';
  if (r.status === 402) return 'الرصيد غير كافٍ. أطفئ "بحث حي (Online)" أو اشحن رصيد OpenRouter';
  if (r.status === 429) return 'تجاوزت حد الاستخدام المجاني للنموذج. انتظر قليلًا ثم حاول';
  return m || ('OpenRouter ' + r.status);
}

// online = live web search. It costs OpenRouter credits even with ":free" models.
async function orChat(messages, online) {
  const headers = {
    Authorization: 'Bearer ' + KEY,
    'Content-Type': 'application/json',
    'HTTP-Referer': process.env.APP_URL || 'https://auto-online.local',
    'X-Title': 'Auto Online'
  };
  const call = async body => {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(170000)
    });
    return { r, j: await r.json().catch(() => ({})) };
  };
  const base = { model: MODEL, messages };
  let { r, j } = await call(online ? { ...base, tools: [{ type: 'openrouter:web_search' }] } : base);
  // if the model does not accept the web-search tool, retry with the older web plugin
  if (online && !r.ok && r.status >= 400 && r.status < 500 && ![401, 402, 429].includes(r.status)) {
    ({ r, j } = await call({ ...base, plugins: [{ id: 'web', max_results: 5 }] }));
  }
  if (!r.ok) throw new Error(orError(r, j));
  const text = (((j.choices || [])[0] || {}).message || {}).content;
  const clean = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  if (!clean) throw new Error('لم يرجع النموذج نصًا');
  return clean;
}

const norm = n => String(n || '').toUpperCase().replace(/[\s\-.]/g, '');
const carLine = c => `${c.make} ${c.model} ${c.year}${c.engine ? ', engine ' + c.engine : ''}, VIN ${c.vin}`;
const partsLine = parts => parts.map(p => `${p.id}. ${p.query}  [${p.label}]`).join('\n');

function stage1Prompt({ car, parts }) {
  return `You are an OEM parts catalog researcher. Find the genuine OEM part numbers for this car.
Car: ${carLine(car)}

Parts (numbered):
${partsLine(parts)}

Search these websites one by one, in this order: ${SITE_NAMES.join(', ')}. Then broaden to general Google search and any other reliable catalogs.
For every part, list every candidate OEM number you found, and for each one name the website where you saw it. Do not invent numbers; only report numbers you actually saw. Keep the part numbering above.`;
}

function stage2Prompt({ car, parts, stage1 }) {
  return `Below are search results (stage 1) for OEM part numbers.
Car: ${carLine(car)}

Parts (numbered):
${partsLine(parts)}

Stage 1 results:
${String(stage1).slice(0, 30000)}

Apply STRICT matching rules:
1. Match every number with this VIN, model, year and the side/position (RH right, LH left, F front, R rear).
2. Never give the same number to two different parts.
3. If you are not 100% sure about a part, leave its number empty. Never guess.
4. Prefer the number that appears on the most independent websites.
Return ONLY this JSON, nothing else:
{"parts":[{"id":1,"number":"","note":"short reason or why empty"}]}`;
}

function finalize(parts, data) {
  const arr = Array.isArray(data && data.parts) ? data.parts : [];
  const out = parts.map(p => {
    const f = arr.find(x => +x.id === p.id) || {};
    let n = norm(f.number);
    if (!(/^[A-Z0-9]{7,18}$/.test(n) && /(?:.*\d){5}/.test(n))) n = '';
    return { id: p.id, number: n, note: String(f.note || '').slice(0, 200) };
  });
  const cnt = {};
  out.forEach(o => { if (o.number) cnt[o.number] = (cnt[o.number] || 0) + 1; });
  out.forEach(o => { if (o.number && cnt[o.number] > 1) { o.note = 'رقم مكرر لقطعتين مختلفتين (حُذف)'; o.number = ''; } });
  return out;
}

function checkBody(b) {
  return b && b.car && b.car.vin && Array.isArray(b.parts) && b.parts.length && b.parts.length <= 30 &&
    b.parts.every(p => Number.isInteger(p.id) && typeof p.query === 'string');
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
    if (!KEY) return sendJson(res, 503, { error: 'متغير OPENROUTER_API_KEY غير مضبوط على السيرفر' });
    try {
      const body = await readBody(req);
      if (!checkBody(body)) return sendJson(res, 400, { error: 'بيانات ناقصة' });
      if (url.pathname === '/api/auto/search') {
        const text = await orChat([{ role: 'user', content: stage1Prompt(body) }], !!body.online);
        return sendJson(res, 200, { text });
      }
      const text = await orChat([{ role: 'user', content: stage2Prompt({ ...body, stage1: body.stage1 || '' }) }], false);
      let data = {};
      try { data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch (e) {}
      return sendJson(res, 200, { results: finalize(body.parts, data) });
    } catch (e) { return sendJson(res, 502, { error: e.message || 'فشل الاتصال بالذكاء الاصطناعي' }); }
  }

  fs.readFile(path.join(__dirname, 'index.html'), (err, data) => {
    if (err) return send(res, 500, 'text/plain', 'index.html not found');
    send(res, 200, 'text/html; charset=utf-8', data);
  });
}).listen(PORT, () => console.log('Auto Online running on port ' + PORT));
