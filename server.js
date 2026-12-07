// Hiya server: matchmaking + WebRTC signaling (video itself goes peer-to-peer = low lag)
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const geoip = require('geoip-lite');

const app = express();
const server = http.createServer(app);
app.set('trust proxy', true);

const io = new Server(server, {
  pingInterval: 10000,
  pingTimeout: 8000,
  maxHttpBufferSize: 1e5,
  perMessageDeflate: false, // compression adds delay to tiny chat messages
  httpCompression: false,
  transports: ['websocket', 'polling'],
});

app.use(express.static('public', { maxAge: '1h' }));

// STUN is free. For best connection rate across strict networks add a TURN server:
// set env ICE_SERVERS='[{"urls":"stun:..."},{"urls":"turn:...","username":"u","credential":"p"}]'
const ICE = JSON.parse(process.env.ICE_SERVERS || 'null') || [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];
app.get('/ice', (req, res) => res.json(ICE));

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
function getInfo(socket) {
  let ip = (socket.handshake.headers['x-forwarded-for'] || '').split(',')[0].trim() || socket.handshake.address || '';
  ip = ip.replace('::ffff:', '');
  const g = geoip.lookup(ip);
  const cc = g && g.country ? g.country : null;
  let name = 'Unknown';
  try { if (cc) name = regionNames.of(cc); } catch {}
  return { ip, cc, name };
}

const queues = { text: [], video: [] };
const RECENT_MS = 4000; // don't instantly re-pair two people who just split, unless nobody else is around

const recent = (a, b) => a.last === b && Date.now() - a.lastAt < RECENT_MS;

function dequeue(s) {
  const q = queues[s.mode];
  const i = q.indexOf(s);
  if (i > -1) q.splice(i, 1);
}

function leave(s) {
  dequeue(s);
  const p = s.partner;
  if (p) {
    s.partner = null; s.last = p; s.lastAt = Date.now();
    if (p.partner === s) { p.partner = null; p.last = s; p.lastAt = Date.now(); p.emit('partner-left'); }
  }
}

function tryMatch(s) {
  const q = queues[s.mode];
  const ok = (o) => o !== s && !recent(s, o) && !recent(o, s);
  let idx = q.findIndex((o) => ok(o) && o.interests.some((i) => s.interests.includes(i)));
  if (idx < 0) idx = q.findIndex(ok);
  if (idx < 0) {
    if (!q.includes(s)) { q.push(s); s.emit('waiting'); }
    return;
  }
  const o = q.splice(idx, 1)[0];
  dequeue(s);
  s.partner = o; o.partner = s;
  const shared = o.interests.filter((i) => s.interests.includes(i));
  // the one who waited creates the WebRTC offer
  o.emit('matched', { initiator: true, country: s.info.cc, countryName: s.info.name, shared });
  s.emit('matched', { initiator: false, country: o.info.cc, countryName: o.info.name, shared });
}

// Search never gets stuck: waiting people are re-checked every second
setInterval(() => {
  for (const m of ['text', 'video']) for (const s of [...queues[m]]) if (queues[m].includes(s) && !s.partner) tryMatch(s);
}, 1000);

setInterval(() => io.emit('online', io.engine.clientsCount), 3000);

io.on('connection', (socket) => {
  socket.info = getInfo(socket);
  socket.mode = 'text';
  socket.interests = [];
  socket.partner = null;
  socket.last = null;
  socket.lastAt = 0;
  socket.msgTimes = [];
  socket.emit('online', io.engine.clientsCount);

  socket.on('find', (opts = {}) => {
    leave(socket);
    socket.mode = opts.mode === 'video' ? 'video' : 'text';
    socket.interests = (Array.isArray(opts.interests) ? opts.interests : [])
      .map((x) => String(x).toLowerCase().trim().slice(0, 20)).filter(Boolean).slice(0, 5);
    tryMatch(socket);
  });

  socket.on('signal', (data) => {
    if (socket.partner && data && typeof data === 'object') socket.partner.emit('signal', data);
  });

  socket.on('msg', (text) => {
    if (!socket.partner || typeof text !== 'string') return;
    const now = Date.now();
    socket.msgTimes = socket.msgTimes.filter((t) => now - t < 4000);
    if (socket.msgTimes.length >= 8) return; // flood protection
    socket.msgTimes.push(now);
    const clean = text.trim().slice(0, 500);
    if (clean) socket.partner.emit('msg', clean);
  });

  socket.on('typing', (v) => socket.partner && socket.partner.volatile.emit('typing', !!v));

  socket.on('stop', () => leave(socket));

  socket.on('disconnect', () => { leave(socket); io.emit('online', io.engine.clientsCount); });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Hiya running on http://localhost:${PORT}`));
