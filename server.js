'use strict';
/*
 * STRIKE POINT — servidor único (HTTP estático + WebSocket de salas).
 * Sem build step. Escuta em process.env.PORT (exigência do Render).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
};

/* ---------------- Contas de jogador ----------------
 * Senha nunca em texto puro: scrypt com salt aleatório por conta.
 * Sessão: token aleatório de 32 bytes; no arquivo guardamos só o
 * SHA-256 do token, com validade de 30 dias. O arquivo fica no disco
 * do servidor — no plano grátis do Render o disco é temporário, então
 * as contas podem resetar num novo deploy (avisado no README e no jogo).
 * Nada de senha/hash sai daqui para o cliente. */
const ACCOUNTS_FILE = process.env.ACCOUNTS_FILE || path.join(__dirname, 'accounts.json');
const accounts = { users: {}, sessions: {} };
try {
  const raw = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8'));
  if (raw && raw.users && raw.sessions) { accounts.users = raw.users; accounts.sessions = raw.sessions; }
} catch (e) { /* primeiro uso: começa vazio */ }
let saveTimer = null;
function saveAccounts() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const tmp = ACCOUNTS_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(accounts), { mode: 0o600 });
      fs.renameSync(tmp, ACCOUNTS_FILE);
    } catch (e) { console.warn('Não salvou contas:', e.message); }
  }, 60);
}
const USERNAME_RE = /^[A-Za-z0-9_.-]{3,18}$/;
function cleanUsername(v) {
  const u = String(v || '').trim();
  return USERNAME_RE.test(u) ? u : null;
}
function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
}
function tokenHash(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}
function makeSession(username) {
  const token = crypto.randomBytes(32).toString('hex');
  accounts.sessions[tokenHash(token)] = { username, expires: Date.now() + 30 * 24 * 3600 * 1000 };
  saveAccounts();
  return token;
}
function userForToken(token) {
  if (!token || typeof token !== 'string' || token.length > 200) return null;
  const sess = accounts.sessions[tokenHash(token)];
  if (!sess) return null;
  if (sess.expires < Date.now()) { delete accounts.sessions[tokenHash(token)]; saveAccounts(); return null; }
  return accounts.users[sess.username.toLowerCase()] ? sess.username : null;
}
/* limite de tentativas por IP+usuário (força bruta) */
const authAttempts = new Map();
function authLimited(key) {
  const now = Date.now();
  const rec = authAttempts.get(key);
  if (!rec || now - rec.first > 10 * 60 * 1000) { authAttempts.set(key, { first: now, n: 1 }); return false; }
  rec.n++;
  return rec.n > 12;
}
function readJsonBody(req, cb) {
  let body = '';
  req.on('data', (chunk) => { body += chunk; if (body.length > 8192) req.destroy(); });
  req.on('end', () => {
    try { cb(JSON.parse(body || '{}')); } catch (e) { cb(null); }
  });
  req.on('error', () => cb(null));
}
function jsonRes(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function handleAuth(req, res, url) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (url === '/api/me' && req.method === 'GET') {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const username = userForToken(token);
    return jsonRes(res, username ? 200 : 401, username ? { ok: true, username } : { ok: false, error: 'Sessão expirada' });
  }
  if (req.method !== 'POST') return jsonRes(res, 405, { ok: false, error: 'Método não permitido' });
  readJsonBody(req, (body) => {
    if (!body) return jsonRes(res, 400, { ok: false, error: 'Dados inválidos' });
    if (url === '/api/logout') {
      const token = String(body.token || '');
      if (token) { delete accounts.sessions[tokenHash(token)]; saveAccounts(); }
      return jsonRes(res, 200, { ok: true });
    }
    const username = cleanUsername(body.username);
    const password = String(body.password || '');
    if (!username) return jsonRes(res, 400, { ok: false, error: 'Usuário: 3 a 18 letras, números, _ . ou -' });
    if (password.length < 6 || password.length > 72)
      return jsonRes(res, 400, { ok: false, error: 'Senha: de 6 a 72 caracteres' });
    const key = ip + '|' + username.toLowerCase();
    if (authLimited(key)) return jsonRes(res, 429, { ok: false, error: 'Muitas tentativas. Espera alguns minutos.' });
    const id = username.toLowerCase();
    if (url === '/api/register') {
      if (accounts.users[id]) return jsonRes(res, 409, { ok: false, error: 'Esse usuário já existe. Tenta entrar.' });
      const salt = crypto.randomBytes(16).toString('hex');
      accounts.users[id] = {
        username, salt, hash: hashPassword(password, salt),
        createdAt: new Date().toISOString(), kills: 0, deaths: 0,
      };
      const token = makeSession(username);
      return jsonRes(res, 201, { ok: true, username, token });
    }
    if (url === '/api/login') {
      const user = accounts.users[id];
      // mesmo custo com usuário inexistente (não vaza quem tem conta)
      const salt = user ? user.salt : '00000000000000000000000000000000';
      const candidate = Buffer.from(hashPassword(password, salt), 'hex');
      const expected = Buffer.from(user ? user.hash : '0'.repeat(128), 'hex');
      const ok = !!user && candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
      if (!ok) return jsonRes(res, 401, { ok: false, error: 'Usuário ou senha errados' });
      const token = makeSession(user.username);
      return jsonRes(res, 200, { ok: true, username: user.username, token });
    }
    return jsonRes(res, 404, { ok: false, error: 'Não encontrado' });
  });
}

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url.startsWith('/api/')) return handleAuth(req, res, url);
  if (url === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end('ok');
  }
  let file = url === '/' ? '/index.html' : url;
  const full = path.normalize(path.join(PUBLIC, file));
  if (!full.startsWith(PUBLIC)) { res.writeHead(403); return res.end('forbidden'); }
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not found'); }
    /* Banda do plano grátis é pouca (5 GB/mês no Render): ETag faz visita
     * repetida responder 304 (quase zero byte) e gzip corta ~60% da
     * primeira visita. Modelos/vendor ficam 7 dias no navegador; o resto
     * revalida a cada visita, então atualização nova aparece na hora. */
    const etag = '"' + st.size + '-' + Math.floor(st.mtimeMs) + '"';
    const longCache = file.startsWith('/models/') || file.startsWith('/vendor-');
    const headers = {
      'Content-Type': MIME[path.extname(full)] || 'application/octet-stream',
      'Cache-Control': longCache ? 'public, max-age=604800' : 'no-cache',
      'ETag': etag,
      'Vary': 'Accept-Encoding',
    };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
    fs.readFile(full, (err2, data) => {
      if (err2) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not found'); }
      if (/\bgzip\b/.test(req.headers['accept-encoding'] || '') && data.length > 1024) {
        zlib.gzip(data, { level: 9 }, (err3, gz) => {
          if (err3) { res.writeHead(200, headers); return res.end(data); }
          headers['Content-Encoding'] = 'gzip';
          headers['Content-Length'] = gz.length;
          res.writeHead(200, headers);
          res.end(gz);
        });
      } else {
        headers['Content-Length'] = data.length;
        res.writeHead(200, headers);
        res.end(data);
      }
    });
  });
});

/* ---------------- Mapa: spawns e grafo de rotas dos bots ----------------
 * Avenida central em x=0 (Alpha nasce em z=+48 olhando para -z; Bravo em
 * z=-48), ruas laterais em x=±32 e travessas em z=±24 e z=0. */
const SPAWNS = {
  alpha: [[-4, 48], [0, 50], [4, 48], [-8, 46], [8, 46]],
  bravo: [[-4, -48], [0, -50], [4, -48], [-8, -46], [8, -46]],
};
const NODES = [];
for (const x of [-32, 0, 32])
  for (const z of [-48, -24, 0, 24, 48]) NODES.push([x, z]);
function nodeIndex(x, z) {
  let best = 0, bd = 1e9;
  NODES.forEach((n, i) => { const d = (n[0] - x) ** 2 + (n[1] - z) ** 2; if (d < bd) { bd = d; best = i; } });
  return best;
}
const EDGES = NODES.map(() => []);
NODES.forEach((a, i) => NODES.forEach((b, j) => {
  if (i >= j) return;
  const dx = Math.abs(a[0] - b[0]), dz = Math.abs(a[1] - b[1]);
  if ((dx === 0 && dz === 24) || (dz === 0 && dx === 32)) { EDGES[i].push(j); EDGES[j].push(i); }
}));
function nextNodeToward(fromIdx, goalZ, rng) {
  // Caminha pelo grafo preferindo avançar para o lado inimigo, com variação.
  const opts = EDGES[fromIdx].slice();
  if (!opts.length) return fromIdx;
  opts.sort((a, b) => {
    const score = (i) => Math.abs(NODES[i][1] - goalZ) + (rng() < 0.35 ? rng() * 30 : 0);
    return score(a) - score(b);
  });
  return opts[0];
}

/* ---------------- Salas ---------------- */
const TEAM_SIZE = 5;
const MATCH_MS = 5 * 60 * 1000;
const rooms = new Map();
let nextId = 1;

const MAPS = ['praca', 'favela'];
function cleanMap(v) { return MAPS.includes(v) ? v : 'praca'; }
function makeRoom(code, map) {
  return {
    code, map: cleanMap(map), players: new Map(), bots: new Map(),
    score: { alpha: 0, bravo: 0 },
    endsAt: Date.now() + MATCH_MS,
    botSeq: 0,
  };
}
function cleanRoomCode(raw) {
  const c = String(raw || 'GERAL').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16);
  return c || 'GERAL';
}
function cleanName(raw) {
  const n = String(raw || 'Jogador').replace(/[<>&"']/g, '').trim().slice(0, 18);
  return n || 'Jogador';
}
function teamCount(room, team) {
  let n = 0;
  for (const p of room.players.values()) if (p.team === team) n++;
  for (const b of room.bots.values()) if (b.team === team) n++;
  return n;
}
function humanCount(room, team) {
  let n = 0;
  for (const p of room.players.values()) if (p.team === team) n++;
  return n;
}
function spawnPos(room, team) {
  const list = SPAWNS[team];
  const [x, z] = list[Math.floor(Math.random() * list.length)];
  return { x: x + (Math.random() * 2 - 1), z: z + (Math.random() * 2 - 1) };
}
const SKINS = ['swat', 'camo', 'desert', 'specops', 'morador', 'motoqueiro', 'policial'];
function cleanSkin(v) { return SKINS.includes(v) ? v : 'camo'; }
function makeBot(room, team) {
  const id = 'b' + (nextId++);
  const s = spawnPos(room, team);
  room.botSeq++;
  const bot = {
    id, bot: true, team, skin: SKINS[Math.floor(Math.random() * SKINS.length)],
    name: (team === 'alpha' ? 'Alpha_' : 'Bravo_') + String(room.botSeq).padStart(2, '0'),
    x: s.x, y: 0, z: s.z, yaw: team === 'alpha' ? 0 : Math.PI, pitch: 0,
    hp: 100, armor: 50, alive: true, weapon: 'm4', moving: 0,
    kills: 0, deaths: 0, respawnAt: 0,
    node: nodeIndex(s.x, s.z), targetNode: null, shootAt: 0, strafeDir: 1, strafeAt: 0,
    seenId: null, seenAt: 0, burst: 0, protectUntil: Date.now() + 1500,
  };
  room.bots.set(id, bot);
  return bot;
}
function balanceBots(room) {
  for (const team of ['alpha', 'bravo']) {
    while (teamCount(room, team) < TEAM_SIZE) makeBot(room, team);
    while (teamCount(room, team) > TEAM_SIZE) {
      const bots = [...room.bots.values()].filter(b => b.team === team);
      if (!bots.length) break;
      room.bots.delete(bots[bots.length - 1].id);
    }
  }
}
function allEntities(room) {
  return [...room.players.values(), ...room.bots.values()];
}
/* Snapshot enxuto (banda do Render grátis é o gargalo: 5 GB/mês).
 * Nome/time/skin/conta vão só no "roster" (join/leave); o snapshot de
 * ~11x/s leva só números em array, com chaves curtas no envelope. */
const WEAPON_CODE = { m4: 0, awp: 1, deagle: 2 };
function leanState(e, now) {
  return [e.id,
    Math.round(e.x * 20) / 20, Math.round(e.y * 20) / 20, Math.round(e.z * 20) / 20,
    Math.round(e.yaw * 100) / 100, Math.round(e.pitch * 100) / 100,
    Math.max(0, Math.round(e.hp)), Math.max(0, Math.round(e.armor)),
    e.alive ? 1 : 0, e.moving ? 1 : 0, e.kills, e.deaths,
    e.bot ? -1 : (typeof e.ping === 'number' ? e.ping : -1),
    WEAPON_CODE[e.weapon] || 0,
    e.protectUntil && e.protectUntil > now ? 1 : 0];
}
function rosterOf(room) {
  return allEntities(room).map(e => ({
    id: e.id, name: e.name, team: e.team, bot: !!e.bot,
    skin: e.skin || 'camo', account: !!e.account,
  }));
}
function sendRoster(room) { broadcast(room, { t: 'roster', players: rosterOf(room) }); }
function broadcast(room, obj) {
  const msg = JSON.stringify(obj);
  for (const p of room.players.values())
    if (p.ws.readyState === 1) p.ws.send(msg);
}
function applyDamage(room, attacker, victim, dmg, headshot, weapon) {
  if (!victim.alive || attacker.team === victim.team) return null;
  if (victim.protectUntil && victim.protectUntil > Date.now()) return null; // proteção de respawn
  dmg = Math.min(120, Math.max(1, dmg));
  if (victim.armor > 0) {
    const absorbed = Math.min(victim.armor, dmg * 0.5);
    victim.armor -= absorbed;
    dmg -= absorbed;
  }
  victim.hp -= dmg;
  if (victim.ws && victim.ws.readyState === 1)
    victim.ws.send(JSON.stringify({ t: 'hurt', from: attacker.id, x: Math.round(attacker.x * 10) / 10, z: Math.round(attacker.z * 10) / 10, dmg: Math.round(dmg), hp: Math.max(0, Math.round(victim.hp)), armor: Math.max(0, Math.round(victim.armor)) }));
  if (victim.hp <= 0) {
    victim.hp = 0; victim.alive = false; victim.deaths++;
    victim.respawnAt = Date.now() + 2200;
    attacker.kills++;
    let statsDirty = false;
    if (attacker.account && accounts.users[attacker.name.toLowerCase()]) {
      accounts.users[attacker.name.toLowerCase()].kills++; statsDirty = true;
    }
    if (victim.account && accounts.users[victim.name.toLowerCase()]) {
      accounts.users[victim.name.toLowerCase()].deaths++; statsDirty = true;
    }
    if (statsDirty) saveAccounts();
    room.score[attacker.team]++;
    broadcast(room, {
      t: 'kill', killer: attacker.name, killerId: attacker.id, killerTeam: attacker.team,
      victim: victim.name, victimId: victim.id, victimTeam: victim.team,
      headshot: !!headshot, weapon: weapon || attacker.weapon,
      score: room.score,
    });
    return { killed: true };
  }
  return { killed: false };
}

/* Linha de visão aproximada: quarteirões/prédios dos dois mapas ocupam
 * blocos em x=±18/±46, z=±12/±36 (mesmo layout jogável). Bot não atira
 * através deles; ruas e travessas ficam livres. */
const LOS_BLOCKS = [];
for (const bx of [-18, 18, -46, 46]) for (const bz of [-36, -12, 12, 36])
  LOS_BLOCKS.push([bx - 7.5, bz - 7.5, bx + 7.5, bz + 7.5]);
function segHitsBox(x1, z1, x2, z2, b) {
  // amostragem curta do segmento (barato e suficiente p/ IA)
  const steps = 24;
  for (let i = 2; i < steps - 1; i++) {
    const t = i / steps, x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
    if (x > b[0] && x < b[2] && z > b[1] && z < b[3]) return true;
  }
  return false;
}
function hasLOS(a, b) {
  for (const box of LOS_BLOCKS) if (segHitsBox(a.x, a.z, b.x, b.z, box)) return false;
  return true;
}

/* ---------------- IA dos bots (simulada no servidor) ---------------- */
function tickBots(room, now, dt) {
  for (const bot of room.bots.values()) {
    if (!bot.alive) {
      if (now >= bot.respawnAt) {
        const s = spawnPos(room, bot.team);
        bot.x = s.x; bot.z = s.z; bot.hp = 100; bot.armor = 50; bot.alive = true;
        bot.protectUntil = now + 1500; bot.seenId = null;
        bot.node = nodeIndex(s.x, s.z); bot.targetNode = null;
      }
      continue;
    }
    // alvo: inimigo vivo mais próximo
    let target = null, td = 1e9;
    for (const e of allEntities(room)) {
      if (e.team === bot.team || !e.alive) continue;
      const d = Math.hypot(e.x - bot.x, e.z - bot.z);
      if (d < td && d < 42 && hasLOS(bot, e)) { td = d; target = e; }
    }
    if (!target) bot.seenId = null;
    bot.moving = 0;
    if (target && td < 38) {
      bot.yaw = Math.atan2(-(target.x - bot.x), -(target.z - bot.z));
      // strafe curto enquanto troca tiro
      if (now > bot.strafeAt) { bot.strafeDir *= -1; bot.strafeAt = now + 700 + Math.random() * 900; }
      const px = Math.cos(bot.yaw) * bot.strafeDir, pz = -Math.sin(bot.yaw) * bot.strafeDir;
      const sp = bot.hp < 35 ? 2.2 : (td > 14 ? 3.4 : 1.6); // ferido recua p/ cobertura
      bot.x += px * sp * dt * 0.6; bot.z += pz * sp * dt * 0.6;
      if (td > 16) { bot.x += -Math.sin(bot.yaw) * sp * dt; bot.z += -Math.cos(bot.yaw) * sp * dt; }
      bot.moving = 1;
      // reação humana: ao avistar, demora 380–750ms p/ começar a atirar;
      // rajadas curtas com pausa, precisão cai com distância e alvo em movimento
      if (bot.seenId !== target.id) {
        bot.seenId = target.id; bot.seenAt = now;
        bot.shootAt = Math.max(bot.shootAt, now + 380 + Math.random() * 370);
        bot.burst = 0;
      }
      if (now >= bot.shootAt) {
        bot.burst++;
        bot.shootAt = now + (bot.burst >= 3 + Math.floor(Math.random() * 3)
          ? (bot.burst = 0, 650 + Math.random() * 700)
          : 300 + Math.random() * 320);
        broadcast(room, { t: 'shot', id: bot.id, x: Math.round(bot.x * 10) / 10, z: Math.round(bot.z * 10) / 10, weapon: 'm4' });
        const targetMoving = target.moving ? 0.72 : 1;
        const hitChance = Math.max(0.07, (0.5 - td * 0.011)) * targetMoving;
        if (Math.random() < hitChance) {
          const head = Math.random() < 0.1;
          applyDamage(room, bot, target, head ? 38 : 8 + Math.random() * 8, head, 'm4');
        }
      }
      continue;
    }
    // patrulha pelo grafo em direção ao lado inimigo
    if (bot.targetNode === null || bot.targetNode === undefined)
      bot.targetNode = nextNodeToward(bot.node, bot.team === 'alpha' ? -48 : 48, Math.random);
    const [tx, tz] = NODES[bot.targetNode];
    const dx = tx - bot.x, dz = tz - bot.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1.2) {
      bot.node = bot.targetNode;
      bot.targetNode = nextNodeToward(bot.node, bot.team === 'alpha' ? -48 : 48, Math.random);
    } else {
      const sp = 4.6;
      bot.x += (dx / dist) * sp * dt;
      bot.z += (dz / dist) * sp * dt;
      bot.yaw = Math.atan2(-dx, -dz);
      bot.moving = 1;
    }
    bot.x = Math.max(-56, Math.min(56, bot.x));
    bot.z = Math.max(-56, Math.min(56, bot.z));
  }
}

/* ---------------- Loop das salas ---------------- */
let lastTick = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - lastTick) / 1000);
  lastTick = now;
  for (const [code, room] of rooms) {
    if (room.players.size === 0) { rooms.delete(code); continue; }
    if (now >= room.endsAt) {
      room.score = { alpha: 0, bravo: 0 };
      room.endsAt = now + MATCH_MS;
      broadcast(room, { t: 'round', score: room.score, endsAt: room.endsAt });
    }
    // respawn de humanos
    for (const p of room.players.values()) {
      if (!p.alive && now >= p.respawnAt) {
        const s = spawnPos(room, p.team);
        p.x = s.x; p.z = s.z; p.y = 0; p.hp = 100; p.armor = 100; p.alive = true; p.protectUntil = now + 1500;
        if (p.ws.readyState === 1)
          p.ws.send(JSON.stringify({ t: 'respawn', x: p.x, z: p.z, yaw: p.team === 'alpha' ? 0 : Math.PI }));
      }
    }
    tickBots(room, now, dt);
    broadcast(room, {
      t: 'snap', s: [room.score.alpha, room.score.bravo], e: room.endsAt,
      h: room.players.size,
      p: allEntities(room).map(e2 => leanState(e2, now)),
    });
  }
}, 90);

/* ---------------- WebSocket ---------------- */
/* Compressão leve do WebSocket: corta a maior parte da banda da partida
 * (snapshots repetitivos comprimem muito) sem pesar na CPU fraca do
 * plano grátis (nível 3, só mensagens acima de 256 bytes). */
const wss = new WebSocketServer({
  server,
  perMessageDeflate: {
    threshold: 256,
    zlibDeflateOptions: { level: 3, memLevel: 7 },
    zlibInflateOptions: { chunkSize: 16 * 1024 },
  },
});
wss.on('connection', (ws) => {
  let me = null, room = null, lastHitAt = 0;
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'lobby' && !me) {
      // lista de salas p/ o lobby: leve, sob demanda, sem dados sensíveis
      const list = [...rooms.values()]
        .filter(r => r.players.size > 0)
        .sort((a, b) => b.players.size - a.players.size)
        .slice(0, 30)
        .map(r => ({
          code: r.code, map: r.map, humans: r.players.size,
          total: r.players.size + r.bots.size,
          alpha: humanCount(r, 'alpha'), bravo: humanCount(r, 'bravo'),
          names: [...r.players.values()].slice(0, 6).map(p2 => p2.name),
          endsIn: Math.max(0, Math.round((r.endsAt - Date.now()) / 1000)),
        }));
      ws.send(JSON.stringify({ t: 'rooms', rooms: list }));
      return;
    }
    if (m.t === 'join' && !me) {
      const code = cleanRoomCode(m.room);
      room = rooms.get(code);
      if (!room) { room = makeRoom(code, m.map); rooms.set(code, room); }
      if (room.players.size >= TEAM_SIZE * 2) {
        ws.send(JSON.stringify({ t: 'error', error: 'Sala cheia (10 jogadores). Escolhe outra no lobby.' }));
        room = null;
        return;
      }
      const team = humanCount(room, 'alpha') <= humanCount(room, 'bravo') ? 'alpha' : 'bravo';
      const s = spawnPos(room, team);
      const accountUser = userForToken(m.token);
      me = {
        id: 'p' + (nextId++), ws, bot: false, team,
        account: !!accountUser, ping: null,
        name: accountUser || cleanName(m.name), skin: cleanSkin(m.skin),
        x: s.x, y: 0, z: s.z, yaw: team === 'alpha' ? 0 : Math.PI, pitch: 0,
        hp: 100, armor: 100, alive: true, weapon: 'm4', moving: 0,
        kills: 0, deaths: 0, respawnAt: 0, protectUntil: Date.now() + 1500,
      };
      room.players.set(me.id, me);
      balanceBots(room);
      ws.send(JSON.stringify({
        t: 'welcome', id: me.id, team, room: code, map: room.map,
        x: me.x, z: me.z, yaw: me.yaw,
        score: room.score, endsAt: room.endsAt, humans: room.players.size,
        name: me.name, account: me.account,
        roster: rosterOf(room),
      }));
      broadcast(room, { t: 'join', name: me.name, team, humans: room.players.size, map: room.map });
      sendRoster(room);
      return;
    }
    if (!me || !room) return;
    if (m.t === 'state') {
      if (!me.alive) return;
      me.x = Math.max(-58, Math.min(58, +m.x || 0));
      me.y = Math.max(0, Math.min(8, +m.y || 0));
      me.z = Math.max(-58, Math.min(58, +m.z || 0));
      me.yaw = +m.yaw || 0; me.pitch = +m.pitch || 0;
      me.moving = m.moving ? 1 : 0;
      if (typeof m.weapon === 'string') me.weapon = m.weapon.slice(0, 12);
      if (typeof m.armor === 'number') me.armor = Math.max(0, Math.min(100, m.armor));
      if (typeof m.ping === 'number' && m.ping >= 0 && m.ping < 5000) me.ping = Math.round(m.ping);
    } else if (m.t === 'shot') {
      broadcast(room, { t: 'shot', id: me.id, x: me.x, z: me.z, weapon: String(m.weapon || 'm4').slice(0, 12) });
    } else if (m.t === 'hit') {
      const now = Date.now();
      if (now - lastHitAt < 70 || !me.alive) return;
      lastHitAt = now;
      const victim = room.players.get(m.targetId) || room.bots.get(m.targetId);
      if (!victim || victim.team === me.team) return;
      const dist = Math.hypot(victim.x - me.x, victim.z - me.z);
      if (dist > 130) return;
      const res = applyDamage(room, me, victim, +m.dmg || 10, !!m.headshot, String(m.weapon || me.weapon).slice(0, 12));
      if (res) ws.send(JSON.stringify({ t: 'hitok', headshot: !!m.headshot, killed: res.killed }));
    } else if (m.t === 'nade') {
      const gx = Math.max(-58, Math.min(58, +m.x || 0));
      const gz = Math.max(-58, Math.min(58, +m.z || 0));
      broadcast(room, { t: 'nade', id: me.id, x: gx, z: gz });
      for (const e of allEntities(room)) {
        if (e.team === me.team || !e.alive) continue;
        const d = Math.hypot(e.x - gx, e.z - gz);
        if (d < 7) applyDamage(room, me, e, 70 * (1 - d / 7) + 8, false, 'granada');
      }
    } else if (m.t === 'ping') {
      ws.send(JSON.stringify({ t: 'pong', ts: m.ts || null }));
    }
  });
  ws.on('close', () => {
    if (me && room) {
      room.players.delete(me.id);
      broadcast(room, { t: 'leave', name: me.name, humans: room.players.size });
      if (room.players.size > 0) { balanceBots(room); sendRoster(room); }
    }
  });
});

server.listen(PORT, () => {
  console.log(`STRIKE POINT rodando em http://localhost:${PORT}`);
});
