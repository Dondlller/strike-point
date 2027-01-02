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
/* Progresso da conta: XP, abates, mortes, vitorias e nivel derivado.
 * Contas antigas (sem os campos) sao normalizadas na leitura. O disco
 * gratis e temporario: progresso pode resetar num deploy (avisado no jogo). */
const WEAPON_SKINS = { padrao: 1, deserto: 2, neon: 3, ouro: 5, lava: 7 };
/* Loja do lobby: moeda do jogo ganha jogando (sem dinheiro real).
 * Precos e desbloqueios vivem AQUI; o cliente so exibe. Personagens
 * gratis p/ todos (inclusive convidado); o resto exige conta+saldo.
 * Skin de arma: desbloqueia por nivel OU comprando com moedas. */
const SHOP_CATALOG = {
  chars:   { camo: 0, morador: 0, desert: 400, policial: 600, swat: 800, motoqueiro: 1000, specops: 1500 },
  skins:   { padrao: 0, deserto: 500, neon: 900, ouro: 1600, lava: 2500 },
  weapons: { m4: 0, faca: 0, deagle: 900, awp: 2500 },
};
const FREE_CHARS = Object.keys(SHOP_CATALOG.chars).filter(k => SHOP_CATALOG.chars[k] === 0);
const WELCOME_COINS = 500;
function levelForXp(xp) { return Math.floor(Math.sqrt(Math.max(0, xp || 0) / 100)) + 1; }
function xpForLevel(level) { return 100 * (level - 1) * (level - 1); }
function ensureProgress(user) {
  if (!user) return null;
  for (const k of ['kills', 'deaths', 'wins', 'losses', 'xp', 'zombieKills'])
    if (typeof user[k] !== 'number' || !isFinite(user[k])) user[k] = 0;
  if (typeof user.coins !== 'number' || !isFinite(user.coins) || user.coins < 0)
    user.coins = WELCOME_COINS; // bonus de boas-vindas (conta nova/antiga)
  user.owned = user.owned && typeof user.owned === 'object' ? user.owned : {};
  for (const cat of Object.keys(SHOP_CATALOG)) {
    const list = Array.isArray(user.owned[cat]) ? user.owned[cat] : [];
    user.owned[cat] = [...new Set(list.filter(k => SHOP_CATALOG[cat][k] !== undefined))];
    for (const k of Object.keys(SHOP_CATALOG[cat]))
      if (SHOP_CATALOG[cat][k] === 0 && !user.owned[cat].includes(k)) user.owned[cat].push(k);
  }
  user.equipped = user.equipped && typeof user.equipped === 'object' ? user.equipped : {};
  if (!user.owned.chars.includes(user.equipped.char)) user.equipped.char = 'camo';
  if (!skinUnlocked(user, user.equipped.wskin)) user.equipped.wskin = 'padrao';
  if (!['m4', 'awp'].includes(user.equipped.primary) || !user.owned.weapons.includes(user.equipped.primary))
    user.equipped.primary = 'm4';
  if (user.equipped.secondary !== null && user.equipped.secondary !== 'deagle')
    user.equipped.secondary = null;
  if (user.equipped.secondary === 'deagle' && !user.owned.weapons.includes('deagle'))
    user.equipped.secondary = null;
  return user;
}
function skinUnlocked(user, skin) {
  if (!WEAPON_SKINS[skin]) return false;
  if (skin === 'padrao') return true;
  if (!user) return false;
  return levelForXp(user.xp || 0) >= WEAPON_SKINS[skin] ||
    (user.owned && Array.isArray(user.owned.skins) && user.owned.skins.includes(skin));
}
function charUnlocked(user, char) {
  if (SHOP_CATALOG.chars[char] === undefined) return false;
  if (SHOP_CATALOG.chars[char] === 0) return true;
  return !!(user && user.owned && Array.isArray(user.owned.chars) && user.owned.chars.includes(char));
}
function profileOf(user) {
  ensureProgress(user);
  const level = levelForXp(user.xp);
  return {
    username: user.username, level, xp: user.xp,
    xpNext: xpForLevel(level + 1), xpLevelStart: xpForLevel(level),
    kills: user.kills, deaths: user.deaths, wins: user.wins, losses: user.losses,
    zombieKills: user.zombieKills,
    skins: Object.keys(WEAPON_SKINS).filter(k => skinUnlocked(user, k)),
    coins: user.coins,
    owned: { chars: [...user.owned.chars], skins: [...user.owned.skins], weapons: [...user.owned.weapons] },
    equipped: { ...user.equipped },
  };
}
function cleanWeaponSkin(v, username) {
  const skin = WEAPON_SKINS[v] ? v : 'padrao';
  if (!username) return 'padrao'; // convidado: sem progresso, so a padrao
  const user = accounts.users[String(username).toLowerCase()];
  if (!user) return 'padrao';
  ensureProgress(user);
  return skinUnlocked(user, skin) ? skin : 'padrao';
}
function cleanChar(v, username) {
  const char = SHOP_CATALOG.chars[v] !== undefined ? v : 'camo';
  if (!username) return FREE_CHARS.includes(char) ? char : 'camo'; // convidado: so gratis
  const user = accounts.users[String(username).toLowerCase()];
  if (!user) return 'camo';
  ensureProgress(user);
  return charUnlocked(user, char) ? char : user.equipped.char;
}
function loadoutOf(username) {
  if (!username) return { primary: 'm4', secondary: null };
  const user = accounts.users[String(username).toLowerCase()];
  if (!user) return { primary: 'm4', secondary: null };
  ensureProgress(user);
  return { primary: user.equipped.primary, secondary: user.equipped.secondary };
}
function awardXp(username, amount, coins = 0) {
  if (!username || (!amount && !coins)) return null;
  const user = accounts.users[String(username).toLowerCase()];
  if (!user) return null;
  ensureProgress(user);
  const before = levelForXp(user.xp);
  user.xp += amount || 0;
  user.coins += coins || 0; // moeda do jogo ganha jogando
  saveAccounts();
  const profile = profileOf(user);
  profile.gained = amount || 0;
  profile.gainedCoins = coins || 0;
  profile.leveledUp = profile.level > before;
  return profile;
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
    return jsonRes(res, username ? 200 : 401, username
      ? { ok: true, username, profile: profileOf(accounts.users[username.toLowerCase()]) }
      : { ok: false, error: 'Sessão expirada' });
  }
  if (url === '/api/ranking' && req.method === 'GET') {
    // ranking simples: so nome, nivel e estatisticas de jogo (nada sensivel)
    const ranking = Object.values(accounts.users).map(u => {
        const pr = profileOf(u);
        return { username: pr.username, level: pr.level, xp: pr.xp,
          kills: pr.kills, deaths: pr.deaths, wins: pr.wins, losses: pr.losses,
          zombieKills: pr.zombieKills };
      })
      .sort((a, b) => b.xp - a.xp || b.kills - a.kills).slice(0, 10);
    return jsonRes(res, 200, { ok: true, ranking });
  }
  if (req.method !== 'POST') return jsonRes(res, 405, { ok: false, error: 'Método não permitido' });
  readJsonBody(req, (body) => {
    if (!body) return jsonRes(res, 400, { ok: false, error: 'Dados inválidos' });
    if (url === '/api/buy' || url === '/api/equip') {
      const buyerName = userForToken(String(body.token || ''));
      if (!buyerName)
        return jsonRes(res, 401, { ok: false, error: 'Compras e inventário precisam de conta. Cria uma grátis no lobby!' });
      const user = accounts.users[buyerName.toLowerCase()];
      ensureProgress(user);
      if (url === '/api/buy') {
        const [cat, item] = String(body.item || '').split(':');
        const price = SHOP_CATALOG[cat] ? SHOP_CATALOG[cat][item] : undefined;
        if (price === undefined) return jsonRes(res, 400, { ok: false, error: 'Item não existe na loja.' });
        if (cat === 'skins' && skinUnlocked(user, item))
          return jsonRes(res, 200, { ok: true, already: true, profile: profileOf(user) });
        if (user.owned[cat].includes(item))
          return jsonRes(res, 200, { ok: true, already: true, profile: profileOf(user) });
        if (user.coins < price)
          return jsonRes(res, 402, { ok: false, error: 'Moedas insuficientes: você tem ' + user.coins + ' e o item custa ' + price + '. Joga partidas para ganhar mais!' });
        user.coins -= price;
        user.owned[cat].push(item);
        saveAccounts();
        return jsonRes(res, 200, { ok: true, profile: profileOf(user) });
      }
      const slot = String(body.slot || ''), value = String(body.value || '');
      if (slot === 'char') {
        if (!charUnlocked(user, value)) return jsonRes(res, 403, { ok: false, error: 'Personagem não desbloqueado.' });
        user.equipped.char = value;
      } else if (slot === 'wskin') {
        if (!skinUnlocked(user, value)) return jsonRes(res, 403, { ok: false, error: 'Skin não desbloqueada (nível ou compra).' });
        user.equipped.wskin = value;
      } else if (slot === 'primary') {
        if (!['m4', 'awp'].includes(value) || !user.owned.weapons.includes(value))
          return jsonRes(res, 403, { ok: false, error: 'Arma principal não desbloqueada.' });
        user.equipped.primary = value;
      } else if (slot === 'secondary') {
        if (value === 'none' || value === '') user.equipped.secondary = null;
        else if (value === 'deagle' && user.owned.weapons.includes('deagle')) user.equipped.secondary = 'deagle';
        else return jsonRes(res, 403, { ok: false, error: 'Arma secundária não desbloqueada.' });
      } else return jsonRes(res, 400, { ok: false, error: 'Slot inválido.' });
      saveAccounts();
      return jsonRes(res, 200, { ok: true, profile: profileOf(user) });
    }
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
        createdAt: new Date().toISOString(),
        kills: 0, deaths: 0, wins: 0, losses: 0, xp: 0, zombieKills: 0, coins: WELCOME_COINS,
      };
      const token = makeSession(username);
      return jsonRes(res, 201, { ok: true, username, token, profile: profileOf(accounts.users[id]) });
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
      return jsonRes(res, 200, { ok: true, username: user.username, token, profile: profileOf(user) });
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
const MODES = ['tdm', 'zombie'];
function cleanMode(v) { return MODES.includes(v) ? v : 'tdm'; }
const ZOMBIE_WAVES = 10;
function makeRoom(code, map, mode) {
  const m = cleanMode(mode);
  return {
    code, map: cleanMap(map), mode: m, players: new Map(), bots: new Map(),
    score: { alpha: 0, bravo: 0 },
    endsAt: Date.now() + MATCH_MS,
    botSeq: 0, smokes: [],
    // modo zumbi: ondas cooperativas (humanos+aliados Alpha x zumbis Bravo)
    zombie: m === 'zombie'
      ? { wave: 0, phase: 'intermission', nextAt: Date.now() + 3000, totalKills: 0, overAt: 0 }
      : null,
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
    kills: 0, deaths: 0, respawnAt: 0, wskin: 'padrao', zombie: false,
    blindUntil: 0, meleeAt: 0,
    node: nodeIndex(s.x, s.z), targetNode: null, shootAt: 0, strafeDir: 1, strafeAt: 0,
    seenId: null, seenAt: 0, burst: 0, protectUntil: Date.now() + 1500,
  };
  room.bots.set(id, bot);
  return bot;
}
const ZOMBIE_SPAWNS = [[0, -52], [-32, -48], [32, -48], [-48, -12], [48, -12],
  [-48, 24], [48, 24], [-32, -24], [32, -24], [0, -36]];
function makeZombie(room, wave) {
  const id = 'b' + (nextId++);
  const [sx, sz] = ZOMBIE_SPAWNS[Math.floor(Math.random() * ZOMBIE_SPAWNS.length)];
  room.botSeq++;
  const hp = 65 + wave * 28;
  const bot = {
    id, bot: true, zombie: true, team: 'bravo', skin: 'zumbi', wskin: 'padrao',
    name: 'Zumbi_' + String(room.botSeq).padStart(2, '0'),
    x: sx + (Math.random() * 4 - 2), y: 0, z: sz + (Math.random() * 4 - 2),
    yaw: 0, pitch: 0, hp, maxHp: hp, armor: 0, alive: true, weapon: 'm4', moving: 0,
    kills: 0, deaths: 0, respawnAt: 0, blindUntil: 0, meleeAt: 0,
    speed: Math.min(4.6, 2.55 + wave * 0.18), dmg: 8 + wave * 1.4,
    node: nodeIndex(sx, sz), targetNode: null, shootAt: 0, strafeDir: 1, strafeAt: 0,
    seenId: null, seenAt: 0, burst: 0, protectUntil: 0,
    staggerSeed: Math.random() * 10,
  };
  room.bots.set(id, bot);
  return bot;
}
function balanceBots(room) {
  if (room.mode === 'zombie') {
    // cooperativo: humanos + bots aliados completam o Alpha (ate 5);
    // os zumbis (Bravo) sao gerenciados pelas ondas, nao pelo balanceamento
    while (teamCount(room, 'alpha') < TEAM_SIZE) makeBot(room, 'alpha');
    while (teamCount(room, 'alpha') > TEAM_SIZE) {
      const bots = [...room.bots.values()].filter(b => b.team === 'alpha' && !b.zombie);
      if (!bots.length) break;
      room.bots.delete(bots[bots.length - 1].id);
    }
    return;
  }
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
const WEAPON_CODE = { m4: 0, awp: 1, deagle: 2, faca: 3 };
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
    wskin: e.wskin || 'padrao', zombie: !!e.zombie,
    level: e.accountName && accounts.users[e.accountName.toLowerCase()]
      ? levelForXp(ensureProgress(accounts.users[e.accountName.toLowerCase()]).xp) : 0,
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
    // zumbi nao renasce sozinho (a onda acaba quando todos caem);
    // humano no zumbi volta em 5s, aliado em 8s, mata-mata em 2,2s
    victim.respawnAt = victim.zombie ? 0
      : Date.now() + (room.mode === 'zombie' ? (victim.bot ? 8000 : 5000) : 2200);
    attacker.kills++;
    let statsDirty = false;
    const atkUser = attacker.accountName && accounts.users[attacker.accountName.toLowerCase()];
    const vicUser = victim.accountName && accounts.users[victim.accountName.toLowerCase()];
    if (atkUser) {
      ensureProgress(atkUser); atkUser.kills++;
      if (victim.zombie) atkUser.zombieKills++;
      statsDirty = true;
    }
    if (vicUser) { ensureProgress(vicUser); vicUser.deaths++; statsDirty = true; }
    if (statsDirty) saveAccounts();
    if (atkUser) {
      const prof = awardXp(attacker.accountName, victim.zombie ? 6 : 10,
        (victim.zombie ? 8 : 15) + (headshot ? 5 : 0));
      if (prof && attacker.ws && attacker.ws.readyState === 1)
        attacker.ws.send(JSON.stringify({ t: 'xp', profile: prof }));
    }
    if (room.mode === 'zombie') {
      if (victim.zombie) { room.score.alpha++; room.zombie.totalKills++; }
      room.score.bravo = room.zombie.wave;
    } else {
      room.score[attacker.team]++;
    }
    broadcast(room, {
      t: 'kill', killer: attacker.name, killerId: attacker.id, killerTeam: attacker.team,
      victim: victim.name, victimId: victim.id, victimTeam: victim.team,
      headshot: !!headshot, weapon: weapon || attacker.weapon,
      zombie: !!victim.zombie, score: room.score,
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
function segNearPoint(x1, z1, x2, z2, px, pz, r) {
  const dx = x2 - x1, dz = z2 - z1;
  const len2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / len2));
  const cx = x1 + dx * t, cz = z1 + dz * t;
  return Math.hypot(px - cx, pz - cz) < r;
}
function hasLOS(a, b, room) {
  for (const box of LOS_BLOCKS) if (segHitsBox(a.x, a.z, b.x, b.z, box)) return false;
  // nuvem de fumaca bloqueia a visao dos bots (e a linha de tiro da IA)
  if (room && room.smokes) {
    const now = Date.now();
    for (const sm of room.smokes)
      if (sm.until > now && segNearPoint(a.x, a.z, b.x, b.z, sm.x, sm.z, 4.4)) return false;
  }
  return true;
}

/* ---------------- Modo zumbi cooperativo ---------------- */
function zombiesAlive(room) {
  let n = 0;
  for (const b of room.bots.values()) if (b.zombie && b.alive) n++;
  return n;
}
function startWave(room, wave, now) {
  const z = room.zombie;
  z.wave = wave; z.phase = 'fight';
  for (const [id, b] of room.bots) if (b.zombie) room.bots.delete(id);
  const count = Math.min(14, 4 + wave * 2);
  for (let i = 0; i < count; i++) makeZombie(room, wave);
  room.score.bravo = wave;
  // respiro entre ondas: equipe recupera parte da vida
  for (const e of allEntities(room))
    if (e.team === 'alpha' && e.alive) e.hp = Math.min(100, e.hp + 35);
  broadcast(room, { t: 'wave', wave, count, totalWaves: ZOMBIE_WAVES, score: room.score });
  sendRoster(room);
}
function endZombie(room, win, now) {
  const z = room.zombie;
  z.phase = 'over'; z.overAt = now + 9000;
  for (const p of room.players.values()) {
    if (!p.accountName) continue;
    const user = accounts.users[p.accountName.toLowerCase()];
    if (user) { ensureProgress(user); if (win) user.wins++; else user.losses++; saveAccounts(); }
    const prof = awardXp(p.accountName, win ? 200 : 15 * z.wave, win ? 400 : 80);
    if (prof && p.ws.readyState === 1) p.ws.send(JSON.stringify({ t: 'xp', profile: prof }));
  }
  broadcast(room, {
    t: 'zombieover', win: !!win, wave: z.wave, totalWaves: ZOMBIE_WAVES,
    kills: z.totalKills, score: room.score,
  });
}
function tickZombieRoom(room, now) {
  const z = room.zombie;
  if (!z) return;
  if (z.phase === 'intermission' && now >= z.nextAt) {
    startWave(room, z.wave + 1, now);
  } else if (z.phase === 'fight') {
    const alphaAlive = allEntities(room).some(e => e.team === 'alpha' && e.alive);
    if (!alphaAlive) { endZombie(room, false, now); return; }
    if (zombiesAlive(room) === 0) {
      if (z.wave >= ZOMBIE_WAVES) { endZombie(room, true, now); return; }
      z.phase = 'intermission'; z.nextAt = now + 6000;
      for (const p of room.players.values()) {
        if (!p.accountName) continue;
        const prof = awardXp(p.accountName, 25 + z.wave * 5, 60 + z.wave * 10);
        if (prof && p.ws.readyState === 1) p.ws.send(JSON.stringify({ t: 'xp', profile: prof }));
      }
      broadcast(room, {
        t: 'waveclear', wave: z.wave, nextIn: 6, totalWaves: ZOMBIE_WAVES, score: room.score,
      });
    }
  } else if (z.phase === 'over' && now >= z.overAt) {
    z.wave = 0; z.totalKills = 0; z.phase = 'intermission'; z.nextAt = now + 3000;
    room.score = { alpha: 0, bravo: 0 };
    for (const [id, b] of room.bots) if (b.zombie) room.bots.delete(id);
    for (const e of allEntities(room)) {
      if (e.team !== 'alpha') continue;
      const sp = spawnPos(room, 'alpha');
      e.x = sp.x; e.z = sp.z; e.hp = 100; e.armor = e.bot ? 50 : 100;
      e.alive = true; e.protectUntil = now + 1500;
      if (e.ws && e.ws.readyState === 1)
        e.ws.send(JSON.stringify({ t: 'respawn', x: e.x, z: e.z, yaw: 0 }));
    }
    broadcast(room, { t: 'round', score: room.score, endsAt: room.endsAt, mode: 'zombie' });
    sendRoster(room);
  }
  room.endsAt = z.phase === 'intermission' ? z.nextAt
    : z.phase === 'over' ? z.overAt : now + 60000;
}
function tickZombieBot(room, bot, now, dt) {
  if (!bot.alive) return; // onda so acaba quando todos caem
  bot.moving = 0;
  let target = null, td = 1e9;
  for (const e of allEntities(room)) {
    if (e.team !== 'alpha' || !e.alive) continue;
    const d = Math.hypot(e.x - bot.x, e.z - bot.z);
    if (d < td) { td = d; target = e; }
  }
  if (!target) return;
  bot.yaw = Math.atan2(-(target.x - bot.x), -(target.z - bot.z));
  const blind = now < (bot.blindUntil || 0);
  if (td < 2.05) {
    if (!blind && now >= bot.meleeAt) {
      bot.meleeAt = now + 950;
      broadcast(room, { t: 'melee', id: bot.id, x: Math.round(bot.x * 10) / 10, z: Math.round(bot.z * 10) / 10 });
      applyDamage(room, bot, target, bot.dmg, false, 'zumbi');
    }
    return;
  }
  // anda cambaleando atras do alvo; sem visao, segue pelo grafo de ruas
  let gx = target.x, gz = target.z;
  if (!hasLOS(bot, target, room)) {
    if (bot.targetNode === null || bot.targetNode === undefined)
      bot.targetNode = nextNodeToward(bot.node, target.z, Math.random);
    const [nx, nz] = NODES[bot.targetNode];
    if (Math.hypot(nx - bot.x, nz - bot.z) < 1.4) {
      bot.node = bot.targetNode;
      bot.targetNode = nextNodeToward(bot.node, target.z, Math.random);
    } else { gx = nx; gz = nz; }
  }
  const dx = gx - bot.x, dz = gz - bot.z;
  const dist = Math.hypot(dx, dz) || 1;
  const stagger = Math.sin(now * 0.004 + bot.staggerSeed * 7) * 0.55;
  const sp = bot.speed * (blind ? 0.35 : 1);
  bot.x += ((dx / dist) + (-dz / dist) * stagger * 0.35) * sp * dt;
  bot.z += ((dz / dist) + (dx / dist) * stagger * 0.35) * sp * dt;
  bot.x = Math.max(-56, Math.min(56, bot.x));
  bot.z = Math.max(-56, Math.min(56, bot.z));
  bot.moving = 1;
}

/* ---------------- IA dos bots (simulada no servidor) ---------------- */
function tickBots(room, now, dt) {
  for (const bot of room.bots.values()) {
    if (bot.zombie) { tickZombieBot(room, bot, now, dt); continue; }
    if (!bot.alive) {
      if (bot.respawnAt && now >= bot.respawnAt) {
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
      if (d < td && d < 42 && hasLOS(bot, e, room)) { td = d; target = e; }
    }
    if (!target) bot.seenId = null;
    bot.moving = 0;
    if (now < (bot.blindUntil || 0)) { bot.seenId = null; continue; } // flash: cego por instantes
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
    room.smokes = room.smokes.filter(sm => sm.until > now);
    if (room.mode === 'zombie') {
      tickZombieRoom(room, now);
    } else if (now >= room.endsAt) {
      // fim da partida: vitoria/derrota e XP na conta de quem jogou
      const winner = room.score.alpha === room.score.bravo ? null
        : (room.score.alpha > room.score.bravo ? 'alpha' : 'bravo');
      for (const p of room.players.values()) {
        if (!p.accountName) continue;
        const user = accounts.users[p.accountName.toLowerCase()];
        if (user && winner) {
          ensureProgress(user);
          if (p.team === winner) user.wins++; else user.losses++;
          saveAccounts();
        }
        const prof = awardXp(p.accountName, winner === null ? 60 : (p.team === winner ? 100 : 40),
          winner === null ? 150 : (p.team === winner ? 250 : 100));
        if (prof && p.ws.readyState === 1) p.ws.send(JSON.stringify({ t: 'xp', profile: prof }));
      }
      room.score = { alpha: 0, bravo: 0 };
      room.endsAt = now + MATCH_MS;
      broadcast(room, { t: 'round', score: room.score, endsAt: room.endsAt, winner });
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
    const snapMsg = {
      t: 'snap', s: [room.score.alpha, room.score.bravo], e: room.endsAt,
      h: room.players.size,
      p: allEntities(room).map(e2 => leanState(e2, now)),
    };
    if (room.mode === 'zombie' && room.zombie) {
      snapMsg.z = [room.zombie.wave, zombiesAlive(room),
        room.zombie.phase === 'fight' ? 1 : room.zombie.phase === 'over' ? 2 : 0,
        room.zombie.totalKills];
    }
    broadcast(room, snapMsg);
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
          code: r.code, map: r.map, mode: r.mode,
          wave: r.mode === 'zombie' && r.zombie ? r.zombie.wave : 0,
          humans: r.players.size,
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
      if (!room) { room = makeRoom(code, m.map, m.mode); rooms.set(code, room); }
      const capacity = room.mode === 'zombie' ? TEAM_SIZE : TEAM_SIZE * 2;
      if (room.players.size >= capacity) {
        ws.send(JSON.stringify({
          t: 'error',
          error: room.mode === 'zombie'
            ? 'Equipe cheia (5 jogadores no modo zumbi). Escolhe outra sala.'
            : 'Sala cheia (10 jogadores). Escolhe outra no lobby.',
        }));
        room = null;
        return;
      }
      const team = room.mode === 'zombie' ? 'alpha'
        : (humanCount(room, 'alpha') <= humanCount(room, 'bravo') ? 'alpha' : 'bravo');
      const s = spawnPos(room, team);
      const accountUser = userForToken(m.token);
      me = {
        id: 'p' + (nextId++), ws, bot: false, team,
        account: !!accountUser, accountName: accountUser || null, ping: null,
        wskin: cleanWeaponSkin(m.wskin, accountUser), zombie: false,
        blindUntil: 0, chatTimes: [],
        name: accountUser || cleanName(m.name), skin: cleanChar(m.skin, accountUser),
        x: s.x, y: 0, z: s.z, yaw: team === 'alpha' ? 0 : Math.PI, pitch: 0,
        hp: 100, armor: 100, alive: true, weapon: 'm4', moving: 0,
        kills: 0, deaths: 0, respawnAt: 0, protectUntil: Date.now() + 1500,
      };
      room.players.set(me.id, me);
      balanceBots(room);
      ws.send(JSON.stringify({
        t: 'welcome', id: me.id, team, room: code, map: room.map, mode: room.mode,
        x: me.x, z: me.z, yaw: me.yaw,
        score: room.score, endsAt: room.endsAt, humans: room.players.size,
        name: me.name, account: me.account, wskin: me.wskin, skin: me.skin,
        loadout: loadoutOf(accountUser),
        profile: accountUser ? profileOf(accounts.users[accountUser.toLowerCase()]) : null,
        zombie: room.mode === 'zombie' && room.zombie
          ? { wave: room.zombie.wave, phase: room.zombie.phase, totalWaves: ZOMBIE_WAVES } : null,
        smokes: room.smokes.filter(sm => sm.until > Date.now())
          .map(sm => ({ x: sm.x, z: sm.z, left: Math.round((sm.until - Date.now()) / 1000) })),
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
      if (String(m.weapon || '') === 'faca' && dist > 3.2) return; // faca: só corpo a corpo
      const res = applyDamage(room, me, victim, +m.dmg || 10, !!m.headshot, String(m.weapon || me.weapon).slice(0, 12));
      if (res) ws.send(JSON.stringify({ t: 'hitok', headshot: !!m.headshot, killed: res.killed }));
    } else if (m.t === 'chat' || m.t === 'quick') {
      // chat da partida + comandos rapidos, com anti-spam por jogador
      const nowChat = Date.now();
      me.chatTimes = (me.chatTimes || []).filter(t => nowChat - t < 10000);
      if (me.chatTimes.length >= 5 ||
          (me.chatTimes.length && nowChat - me.chatTimes[me.chatTimes.length - 1] < 700)) {
        ws.send(JSON.stringify({ t: 'chaterr', error: 'Calma no chat: espera um pouco.' }));
        return;
      }
      const QUICK = ['Avança!', 'Cobertura!', 'Inimigo aqui!', 'Boa!', 'Recua!', 'Ajuda aqui!'];
      let text = null, quick = false;
      if (m.t === 'quick') {
        const idx = Math.floor(+m.code);
        if (idx >= 0 && idx < QUICK.length) { text = QUICK[idx]; quick = true; }
      } else {
        text = String(m.text || '').replace(/[<>&"']/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
      }
      if (!text) return;
      me.chatTimes.push(nowChat);
      broadcast(room, {
        t: 'chat', id: me.id, name: me.name, team: me.team, text, quick,
      });
    } else if (m.t === 'nade') {
      const gx = Math.max(-58, Math.min(58, +m.x || 0));
      const gz = Math.max(-58, Math.min(58, +m.z || 0));
      const kind = ['he', 'smoke', 'flash'].includes(m.kind) ? m.kind : 'he';
      broadcast(room, { t: 'nade', id: me.id, x: gx, z: gz, kind });
      if (kind === 'he') {
        for (const e of allEntities(room)) {
          if (e.team === me.team || !e.alive) continue;
          const d = Math.hypot(e.x - gx, e.z - gz);
          if (d < 7) applyDamage(room, me, e, 70 * (1 - d / 7) + 8, false, 'granada');
        }
      } else if (kind === 'smoke') {
        room.smokes.push({ x: gx, z: gz, until: Date.now() + 12000 });
        if (room.smokes.length > 6) room.smokes.shift();
      } else if (kind === 'flash') {
        // cega quem estiver olhando para o estouro (bots e humanos)
        for (const e of allEntities(room)) {
          if (!e.alive) continue;
          const d = Math.hypot(e.x - gx, e.z - gz);
          if (d > 20) continue;
          const ang = Math.atan2(-(gx - e.x), -(gz - e.z));
          let rel = ang - e.yaw;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          if (Math.abs(rel) > 1.15 && d > 6) continue; // de costas: escapa (perto demais nao escapa)
          if (!hasLOS(e, { x: gx, z: gz }, null) && d > 6) continue;
          const dur = Math.round(2600 * (1 - d / 24) * (1 - Math.abs(rel) / 2.4));
          if (dur < 350) continue;
          e.blindUntil = Date.now() + dur;
          if (e.ws && e.ws.readyState === 1)
            e.ws.send(JSON.stringify({ t: 'flash', dur }));
        }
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
