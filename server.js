const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;

const send = (res, code, type, body) => {
  res.writeHead(code, { 'Content-Type': type });
  res.end(body);
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname.startsWith('/api/vin/')) {
    const vin = url.pathname.split('/').pop().toUpperCase();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) {
      return send(res, 400, 'application/json', JSON.stringify({ error: 'رقم الهيكل غير صحيح' }));
    }
    try {
      const r = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${vin}?format=json`);
      const j = await r.json();
      return send(res, 200, 'application/json', JSON.stringify(j.Results[0] || {}));
    } catch (e) {
      return send(res, 502, 'application/json', JSON.stringify({ error: 'تعذر الاتصال بخدمة فك الشفرة' }));
    }
  }

  fs.readFile(path.join(__dirname, 'index.html'), (err, data) => {
    if (err) return send(res, 500, 'text/plain', 'index.html not found');
    send(res, 200, 'text/html; charset=utf-8', data);
  });
}).listen(PORT, () => console.log('Auto Online running on port ' + PORT));
