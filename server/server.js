'use strict';
/**
 * Convoyeur.autos — serveur du site + suivi temps réel
 * Zero dépendance (node:http). Sert le site statique + API /api/*.
 * Node >= 18
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = parseInt(process.env.PORT || '3002', 10);
const SITE_DIR = path.resolve(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR || '/root/convoyeur-autos/data';
const DATA_FILE = path.join(DATA_DIR, 'missions.json');
const TOKEN_FILE = path.join(DATA_DIR, 'admin_token.txt');
const PURGE_DAYS = parseInt(process.env.PURGE_DAYS || '7', 10);
const PUBLIC_BASE = (process.env.PUBLIC_BASE || '').replace(/\/$/, '');
const DRIVER_URL_BASE = process.env.DRIVER_URL_BASE || PUBLIC_BASE;
const MAX_BODY = 64 * 1024;

fs.mkdirSync(DATA_DIR, { recursive: true });

/* ---------------- admin token ---------------- */
function loadAdminToken() {
  if (process.env.ADMIN_TOKEN) return process.env.ADMIN_TOKEN;
  try {
    const t = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
    if (t) return t;
  } catch (e) { /* first run */ }
  const t = crypto.randomBytes(12).toString('hex');
  fs.writeFileSync(TOKEN_FILE, t, { mode: 0o600 });
  return t;
}
const ADMIN_TOKEN = loadAdminToken();

/* ---------------- store ---------------- */
let db = { missions: [] };
try {
  db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  if (!Array.isArray(db.missions)) db.missions = [];
} catch (e) { /* nouveau fichier */ }

let saveTimer = null;
function saveDB() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const tmp = DATA_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(db));
      fs.renameSync(tmp, DATA_FILE);
    } catch (e) { console.error('[save]', e.message); }
  }, 400);
}

/* purge RGPD : on ne garde les points que PURGE_DAYS jours */
function purgeOldPoints(m) {
  const cut = Date.now() - PURGE_DAYS * 864e5;
  if (m.points && m.points.length) m.points = m.points.filter(p => p.ts >= cut);
}

/* ---------------- utils ---------------- */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function genCode() {
  let c;
  do {
    c = 'CV-' + Array.from({ length: 5 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
  } while (db.missions.some(m => m.code === c));
  return c;
}
const genToken = () => crypto.randomBytes(16).toString('hex');

const STATUSES = ['created', 'picked_up', 'in_transit', 'delivered'];
const STATUS_LABEL = {
  created: 'Mission créée',
  picked_up: 'Véhicule pris en charge',
  in_transit: 'En transit',
  delivered: 'Livré'
};

function toRad(d) { return d * Math.PI / 180; }
function haversineKm(a, b) {
  const R = 6371;
  const dLat = toRad(b.lat - a.lat), dLon = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

async function geocode(q) {
  if (!q) return null;
  try {
    const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=fr&q=' + encodeURIComponent(q);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 7000);
    const r = await fetch(url, {
      headers: { 'User-Agent': 'convoyeur.autos/1.0 (contact@convoyeur.autos)', 'Accept-Language': 'fr' },
      signal: ctrl.signal
    });
    clearTimeout(t);
    if (!r.ok) return null;
    const j = await r.json();
    if (!Array.isArray(j) || !j.length) return null;
    return { lat: parseFloat(j[0].lat), lng: parseFloat(j[0].lon), label: j[0].display_name };
  } catch (e) {
    console.warn('[geocode]', q, e.message);
    return null;
  }
}

function publicState(m) {
  const pts = (m.points || []).slice().sort((a, b) => a.ts - b.ts);
  const last = pts.length ? pts[pts.length - 1] : null;
  // trace décimée (max 300 points)
  let trail = pts;
  if (trail.length > 300) {
    const step = Math.ceil(trail.length / 300);
    trail = trail.filter((_, i) => i % step === 0 || i === trail.length - 1);
  }
  let remainingKm = null, etaMin = null;
  const dest = m.destination && typeof m.destination.lat === 'number' ? m.destination : null;
  if (last && dest) {
    remainingKm = haversineKm(last, dest);
    // vitesse : dernier point, sinon moyenne des derniers points valides, sinon 80 km/h
    let speed = (last.spd && last.spd > 3) ? last.spd : null;
    if (speed === null) {
      const recent = pts.slice(-8).filter(p => p.spd && p.spd > 3);
      if (recent.length) speed = recent.reduce((s, p) => s + p.spd, 0) / recent.length;
    }
    if (speed === null) speed = 80 / 3.6;
    etaMin = Math.round((remainingKm * 1000) / Math.max(speed, 8) / 60);
    if (remainingKm < 1.5) { remainingKm = 0; etaMin = 0; }
  }
  return {
    code: m.code,
    status: m.status,
    statusLabel: STATUS_LABEL[m.status] || m.status,
    statusAt: m.statusAt || m.createdAt,
    vehicle: m.vehicle,
    origin: m.origin,
    destination: m.destination,
    driverName: m.driverName || null,
    createdAt: m.createdAt,
    last: last ? { lat: last.lat, lng: last.lng, spd: last.spd || 0, ts: last.ts, acc: last.acc || null } : null,
    trail: trail.map(p => ({ lat: p.lat, lng: p.lng, ts: p.ts })),
    remainingKm: remainingKm === null ? null : Math.round(remainingKm * 10) / 10,
    etaMin,
    points: pts.length,
    updatedAt: last ? last.ts : null
  };
}

function missionByCode(code) {
  return db.missions.find(m => m.code === String(code || '').toUpperCase());
}
function missionByToken(token) {
  return db.missions.find(m => m.token === String(token || ''));
}
function setStatus(m, status, note) {
  if (!STATUSES.includes(status)) return false;
  if (m.status === status) return true;
  m.status = status;
  m.statusAt = Date.now();
  m.history = m.history || [];
  m.history.push({ status, ts: Date.now(), note: note || null });
  return true;
}

/* ---------------- http helpers ---------------- */
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let len = 0; const chunks = [];
    req.on('data', c => {
      len += c.length;
      if (len > MAX_BODY) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error('invalid json')); }
    });
    req.on('error', reject);
  });
}
function isAdmin(req, body) {
  const h = req.headers['x-admin-token'] || (body && body.adminToken) || '';
  if (!h) return false;
  const a = Buffer.from(String(h)), b = Buffer.from(ADMIN_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function baseFromReq(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = req.headers['host'] || ('127.0.0.1:' + PORT);
  return (PUBLIC_BASE || (proto + '://' + host)).replace(/\/$/, '');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2', '.map': 'application/json'
};

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  if (!path.extname(rel)) rel += '.html';
  const file = path.join(SITE_DIR, rel);
  if (!file.startsWith(SITE_DIR)) return sendJson(res, 400, { error: 'bad path' });
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      const f404 = path.join(SITE_DIR, '404.html');
      return fs.readFile(f404, (e2, buf) => {
        if (e2) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('404'); }
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(buf);
      });
    }
    const ext = path.extname(file).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600'
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

/* ---------------- API ---------------- */
async function handleApi(req, res, pathname, query) {
  const method = req.method;

  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { ok: true, missions: db.missions.length, uptime: Math.round(process.uptime()) });
  }

  /* ---- public : état d'une mission (page client) ---- */
  let m = pathname.match(/^\/api\/track\/([A-Za-z0-9-]+)\/state$/);
  if (m && method === 'GET') {
    const mission = missionByCode(m[1]);
    if (!mission) return sendJson(res, 404, { error: 'mission inconnue' });
    return sendJson(res, 200, publicState(mission));
  }

  /* ---- driver : infos mission via token ---- */
  m = pathname.match(/^\/api\/driver\/([a-f0-9]{16,64})$/);
  if (m && method === 'GET') {
    const mission = missionByToken(m[1]);
    if (!mission) return sendJson(res, 404, { error: 'lien chauffeur invalide' });
    const s = publicState(mission);
    return sendJson(res, 200, {
      code: s.code, vehicle: s.vehicle, origin: mission.origin, destination: mission.destination,
      status: s.status, statusLabel: s.statusLabel, last: s.last, remainingKm: s.remainingKm, etaMin: s.etaMin
    });
  }

  /* ---- driver : envoi position ---- */
  m = pathname.match(/^\/api\/track\/([a-f0-9]{16,64})$/);
  if (m && method === 'POST') {
    const mission = missionByToken(m[1]);
    if (!mission) return sendJson(res, 404, { error: 'lien chauffeur invalide' });
    let body;
    try { body = await readBody(req); } catch (e) { return sendJson(res, 400, { error: e.message }); }
    const lat = Number(body.lat), lng = Number(body.lng);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return sendJson(res, 400, { error: 'coordonnées invalides' });
    }
    const now = Date.now();
    mission.points = mission.points || [];
    mission.points.push({
      lat: Math.round(lat * 1e6) / 1e6,
      lng: Math.round(lng * 1e6) / 1e6,
      spd: isFinite(Number(body.spd)) ? Math.max(0, Number(body.spd)) : 0,
      acc: isFinite(Number(body.acc)) ? Math.round(Number(body.acc)) : null,
      hdg: isFinite(Number(body.hdg)) ? Math.round(Number(body.hdg)) : null,
      ts: now
    });
    if (mission.status === 'created') setStatus(mission, 'picked_up', 'auto (1ère position)');
    if (body.status && STATUSES.includes(body.status)) setStatus(mission, body.status, 'chauffeur');
    purgeOldPoints(mission);
    saveDB();

    const s = publicState(mission);
    return sendJson(res, 200, { ok: true, code: mission.code, status: mission.status, statusLabel: s.statusLabel, remainingKm: s.remainingKm, etaMin: s.etaMin, ts: now });
  }

  /* ---- admin ---- */
  if (pathname.startsWith('/api/admin/')) {
    let body = {};
    if (method === 'POST' || method === 'PATCH' || method === 'PUT') {
      try { body = await readBody(req); } catch (e) { return sendJson(res, 400, { error: e.message }); }
    }
    if (!isAdmin(req, body)) return sendJson(res, 401, { error: 'token admin requis' });

    // liste
    if (pathname === '/api/admin/missions' && method === 'GET') {
      return sendJson(res, 200, {
        missions: db.missions.slice().sort((a, b) => b.createdAt - a.createdAt).map(mi => ({
          code: mi.code, vehicle: mi.vehicle, origin: mi.origin, destination: mi.destination,
          status: mi.status, statusLabel: STATUS_LABEL[mi.status], createdAt: mi.createdAt,
          clientName: mi.clientName, clientPhone: mi.clientPhone, driverName: mi.driverName,
          driverLink: `${DRIVER_URL_BASE || baseFromReq(req)}/chauffeur.html?t=${mi.token}`,
          clientLink: `${baseFromReq(req)}/suivi.html?c=${mi.code}`,
          points: (mi.points || []).length, last: (mi.points || []).length ? mi.points[mi.points.length - 1] : null
        }))
      });
    }

    // création
    if (pathname === '/api/admin/missions' && method === 'POST') {
      const vehicle = String(body.vehicle || '').trim();
      const originText = String(body.from || '').trim();
      const destText = String(body.to || '').trim();
      if (!vehicle || !originText || !destText) {
        return sendJson(res, 400, { error: 'vehicle, from et to sont requis' });
      }
      const [origin, destination] = await Promise.all([geocode(originText), geocode(destText)]);
      const mission = {
        code: genCode(),
        token: genToken(),
        vehicle,
        clientName: String(body.clientName || '').trim() || null,
        clientPhone: String(body.clientPhone || '').trim() || null,
        driverName: String(body.driverName || '').trim() || null,
        origin: { label: originText, lat: origin ? origin.lat : null, lng: origin ? origin.lng : null },
        destination: { label: destText, lat: destination ? destination.lat : null, lng: destination ? destination.lng : null },
        status: 'created',
        createdAt: Date.now(),
        statusAt: Date.now(),
        points: [],
        history: [{ status: 'created', ts: Date.now() }]
      };
      db.missions.push(mission);
      saveDB();
      return sendJson(res, 201, {
        ok: true,
        mission: {
          code: mission.code, vehicle: mission.vehicle,
          clientLink: `${baseFromReq(req)}/suivi.html?c=${mission.code}`,
          driverLink: `${DRIVER_URL_BASE || baseFromReq(req)}/chauffeur.html?t=${mission.token}`,
          geocoded: { origin: !!origin, destination: !!destination }
        }
      });
    }

    // statut
    m = pathname.match(/^\/api\/admin\/missions\/([A-Za-z0-9-]+)\/status$/);
    if (m && method === 'POST') {
      const mission = missionByCode(m[1]);
      if (!mission) return sendJson(res, 404, { error: 'mission inconnue' });
      if (!setStatus(mission, body.status, 'admin')) return sendJson(res, 400, { error: 'statut invalide' });
      saveDB();
      return sendJson(res, 200, { ok: true, code: mission.code, status: mission.status });
    }

    // simulation d'un point (démo sans GPS)
    m = pathname.match(/^\/api\/admin\/missions\/([A-Za-z0-9-]+)\/simulate$/);
    if (m && method === 'POST') {
      const mission = missionByCode(m[1]);
      if (!mission) return sendJson(res, 404, { error: 'mission inconnue' });
      const dest = mission.destination;
      if (!dest || typeof dest.lat !== 'number') return sendJson(res, 400, { error: 'destination non géocodée' });
      const pts = mission.points || (mission.points = []);
      let cur = pts.length ? pts[pts.length - 1] : { lat: mission.origin && mission.origin.lat, lng: mission.origin && mission.origin.lng };
      if (cur.lat === null || cur.lat === undefined) cur = { lat: dest.lat + 0.9, lng: dest.lng - 0.9 };
      const total = haversineKm(cur, dest);
      const stepKm = Math.min(12, Math.max(total * 0.18, 0.4));
      const ratio = total > 0.05 ? Math.min(1, stepKm / total) : 0;
      const next = {
        lat: cur.lat + (dest.lat - cur.lat) * ratio + (Math.random() - 0.5) * 0.004,
        lng: cur.lng + (dest.lng - cur.lng) * ratio + (Math.random() - 0.5) * 0.004,
        spd: 22 + Math.random() * 8,
        acc: 15,
        ts: Date.now()
      };
      pts.push(next);
      if (mission.status === 'created') setStatus(mission, 'picked_up', 'simulation');
      else if (mission.status === 'picked_up') setStatus(mission, 'in_transit', 'simulation');
      if (haversineKm(next, dest) < 1.5) setStatus(mission, 'delivered', 'simulation');
      saveDB();
      return sendJson(res, 200, { ok: true, state: publicState(mission) });
    }

    // suppression
    m = pathname.match(/^\/api\/admin\/missions\/([A-Za-z0-9-]+)$/);
    if (m && method === 'DELETE') {
      const i = db.missions.findIndex(x => x.code === String(m[1]).toUpperCase());
      if (i < 0) return sendJson(res, 404, { error: 'mission inconnue' });
      const [rm] = db.missions.splice(i, 1);
      saveDB();
      return sendJson(res, 200, { ok: true, code: rm.code });
    }
  }

  return sendJson(res, 404, { error: 'endpoint inconnu' });
}

/* ---------------- server ---------------- */
const server = http.createServer((req, res) => {
  let u;
  try { u = new URL(req.url, 'http://localhost'); } catch (e) { return sendJson(res, 400, { error: 'bad url' }); }
  const pathname = u.pathname;
  if (pathname.startsWith('/api/')) {
    handleApi(req, res, pathname, u.searchParams).catch(err => {
      console.error('[api]', err);
      if (!res.headersSent) sendJson(res, 500, { error: 'erreur serveur' });
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain' });
    return res.end('Method Not Allowed');
  }
  serveStatic(req, res, pathname);
});

const HOST = process.env.HOST || '127.0.0.1';
server.listen(PORT, HOST, () => {
  console.log(`[convoyeur] http://${HOST}:${PORT} — site + suivi (Caddy en frontal HTTPS)`);
});
