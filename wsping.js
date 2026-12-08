const WebSocket = require('ws');
const http = require('http');

function post(path, body) {
  return new Promise((res, rej) => {
    const data = JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port: 8123, path, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } }, r => {
      let b = '';
      r.on('data', c => b += c);
      r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { res(b); } });
    });
    req.on('error', rej);
    req.write(data); req.end();
  });
}

function measure(url, opts, room, label) {
  return new Promise((resolve) => {
    const rtts = [];
    let done = false;
    let ws;
    try { ws = new WebSocket(url, opts); } catch (e) { return resolve({ label, error: String(e) }); }
    const finish = (extra) => { if (done) return; done = true; try { ws.close(); } catch (e) {} resolve(Object.assign({ label, n: rtts.length, rtts: rtts.map(x => Math.round(x * 10) / 10) }, extra || {})); };
    ws.on('open', () => {
      const join = { type: 'join', roomId: room.code, playerId: 'diag-' + label, isHost: true, token: room.token };
      ws.send(JSON.stringify(join));
    });
    ws.on('message', raw => {
      let f; try { f = JSON.parse(raw); } catch (e) { return; }
      if (f.type === 'pong') rtts.push(Date.now() - Number(f.ts));
    });
    ws.on('error', e => finish({ error: String(e) }));
    let i = 0;
    const iv = setInterval(() => {
      try { ws.send(JSON.stringify({ type: 'ping', ts: Date.now() })); } catch (e) {}
      i++;
      if (i >= 12) { clearInterval(iv); setTimeout(() => finish(), 250); }
    }, 110);
    setTimeout(() => finish({ timeout: true }), 6000);
  });
}

(async () => {
  const room = await post('/api/rooms', { name: 'diagbot', mode: '1v1', avatar: '🐍' });
  if (!room || !room.code) { console.log('room-fail', room); process.exit(1); }
  const direct = await measure('ws://127.0.0.1:8123/ws', {}, room, 'node-direct');
  const caddy = await measure('wss://127.0.0.1/ws', { rejectUnauthorized: false, servername: '177-52-161-107.sslip.io' }, room, 'caddy-tls');
  const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length * 10) / 10 : null;
  console.log('node-direct:', JSON.stringify(direct), 'avg', avg(direct.rtts));
  console.log('caddy-tls :', JSON.stringify(caddy), 'avg', avg(caddy.rtts));
  process.exit(0);
})();