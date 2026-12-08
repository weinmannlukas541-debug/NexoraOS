import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const CHAT_TTL_MS = 24 * 60 * 60 * 1000; // 1 day retention
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days persistent login
const DEFAULT_WALLPAPER = '/src/assets/images/wallpaper_aurora_blue_1796757571298.jpg';

// Salted scrypt digest for default admin passcode when ADMIN_PASSCODE env var is unset
const DEFAULT_ADMIN_DIGEST =
  'd2622e98034ae3f14d0268f97306e51d:0b9d38146fff6cf11d281a0b32f916c3fab20fa2543b30d1b34c832bfc8a70186dc88cc0776a896bf2519f282dd2eac2dea43970d4364f2abfc2d1dc410f439b';

const dataDir = path.resolve(__dirname, '.data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new DatabaseSync(path.join(dataDir, 'nexora.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    username_lower TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    phone_number TEXT UNIQUE NOT NULL,
    wallpaper TEXT NOT NULL,
    theme_mode TEXT NOT NULL DEFAULT 'light',
    is_setup_complete INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_admin INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS store_apps (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    icon_data TEXT NOT NULL,
    html_content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS installed_apps (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    app_id TEXT NOT NULL REFERENCES store_apps(id) ON DELETE CASCADE,
    installed_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, app_id)
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    receiver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('text', 'voice')),
    text_content TEXT,
    audio_data TEXT,
    duration_sec REAL,
    deleted_by_sender INTEGER NOT NULL DEFAULT 0,
    deleted_by_receiver INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_messages_expires ON messages(expires_at);
  CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(sender_id, receiver_id, created_at);
`);

function makeSvgIconDataUrl(bgTop: string, bgBottom: string, symbol: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${bgTop}"/><stop offset="100%" stop-color="${bgBottom}"/></linearGradient></defs><rect width="120" height="120" rx="28" fill="url(#g)"/>${symbol}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

function seedInitialStoreApps(): void {
  const alreadySeeded = db
    .prepare('SELECT value FROM meta WHERE key = ?')
    .get('starter_apps_seeded') as { value: string } | undefined;
  if (alreadySeeded) {
    return;
  }

  const now = Date.now();
  const calcHtml = `<!doctype html>
<html lang="de"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>
  *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Display',sans-serif;user-select:none}
  body{margin:0;min-height:100vh;background:#0b0c10;color:#fff;display:flex;align-items:center;justify-content:center;padding:20px}
  .calc{width:100%;max-width:340px;background:#16181f;border-radius:32px;padding:20px;box-shadow:0 24px 60px rgba(0,0,0,.5)}
  .disp{text-align:right;font-size:48px;font-weight:300;padding:18px 10px 14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}
  .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
  button{height:64px;border-radius:999px;border:0;font-size:22px;font-weight:500;cursor:pointer;background:#2c2f3a;color:#fff;transition:transform .1s,filter .15s}
  button:active{transform:scale(.94)}
  .fn{background:#a5a8b3;color:#111}
  .op{background:#ff9f0a;color:#fff}
  .zero{grid-column:span 2;text-align:left;padding-left:26px}
</style></head>
<body><div class="calc"><div id="d" class="disp">0</div><div class="grid">
  <button class="fn" onclick="ac()">AC</button><button class="fn" onclick="neg()">+/-</button><button class="fn" onclick="pct()">%</button><button class="op" onclick="op('/')">÷</button>
  <button onclick="num('7')">7</button><button onclick="num('8')">8</button><button onclick="num('9')">9</button><button class="op" onclick="op('*')">×</button>
  <button onclick="num('4')">4</button><button onclick="num('5')">5</button><button onclick="num('6')">6</button><button class="op" onclick="op('-')">−</button>
  <button onclick="num('1')">1</button><button onclick="num('2')">2</button><button onclick="num('3')">3</button><button class="op" onclick="op('+')">+</button>
  <button class="zero" onclick="num('0')">0</button><button onclick="dot()">,</button><button class="op" onclick="eq()">=</button>
</div></div>
<script>
  let cur='0',prev=null,opr=null,reset=false;const d=document.getElementById('d');
  const show=()=>d.textContent=cur.replace('.',',');
  function num(n){if(reset){cur=n;reset=false}else{cur=cur==='0'?n:cur+n}show()}
  function dot(){if(reset){cur='0.';reset=false}else if(!cur.includes('.'))cur+='.';show()}
  function ac(){cur='0';prev=null;opr=null;reset=false;show()}
  function neg(){cur=String(parseFloat(cur)*-1);show()}
  function pct(){cur=String(parseFloat(cur)/100);show()}
  function op(o){if(opr&&!reset)eq();prev=parseFloat(cur);opr=o;reset=true}
  function eq(){if(opr===null||prev===null)return;const c=parseFloat(cur);let r=c;if(opr==='+')r=prev+c;if(opr==='-')r=prev-c;if(opr==='*')r=prev*c;if(opr==='/')r=c===0?0:prev/c;cur=String(Number(r.toFixed(8)));opr=null;prev=null;reset=true;show()}
</script></body></html>`;

  const notesHtml = `<!doctype html>
<html lang="de"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>
  *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text',sans-serif}
  body{margin:0;min-height:100vh;background:#fbfbfd;color:#1d1d1f;display:flex;flex-direction:column}
  header{padding:18px 22px;border-bottom:1px solid #e5e5ea;display:flex;align-items:center;justify-content:space-between;background:#fff}
  h1{margin:0;font-size:20px;font-weight:700}
  button{background:#f59e0b;color:#fff;border:0;padding:8px 16px;border-radius:10px;font-weight:600;cursor:pointer}
  main{flex:1;padding:20px;max-width:720px;width:100%;margin:0 auto;display:flex;flex-direction:column;gap:12px}
  input{font-size:20px;font-weight:700;border:0;outline:0;background:transparent;color:#1d1d1f;padding:6px 0}
  textarea{flex:1;min-height:320px;border:0;outline:0;resize:none;background:transparent;font-size:16px;line-height:1.6;color:#333}
  .saved{font-size:12px;color:#86868b}
</style></head>
<body><header><h1>Notizen</h1><span class="saved" id="s">Lokal in Sandbox</span></header>
<main><input id="t" placeholder="Titel der Notiz..." value="Willkommen bei NexoraOS"/><textarea id="b" placeholder="Schreibe hier deine Gedanken auf...">Tippe direkt los, um schnelle Notizen zu verfassen.</textarea></main>
<script>
  const s=document.getElementById('s');
  document.getElementById('t').addEventListener('input',()=>s.textContent='Bearbeitet');
  document.getElementById('b').addEventListener('input',()=>s.textContent='Bearbeitet');
</script></body></html>`;

  const insert = db.prepare(
    'INSERT INTO store_apps (id, name, description, icon_data, html_content, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );

  insert.run(
    'starter-calculator',
    'Taschenrechner',
    'Präziser Rechner im klaren System-Design für schnelle Berechnungen im Alltag.',
    makeSvgIconDataUrl(
      '#27272a',
      '#09090b',
      '<rect x="28" y="24" width="64" height="20" rx="6" fill="#52525b"/><circle cx="38" cy="60" r="8" fill="#a1a1aa"/><circle cx="60" cy="60" r="8" fill="#a1a1aa"/><circle cx="82" cy="60" r="8" fill="#f59e0b"/><circle cx="38" cy="84" r="8" fill="#a1a1aa"/><circle cx="60" cy="84" r="8" fill="#a1a1aa"/><circle cx="82" cy="84" r="8" fill="#f59e0b"/>'
    ),
    calcHtml,
    now - 1000
  );

  insert.run(
    'starter-notes',
    'Notizblock',
    'Minimalistischer Schreibblock für Ideen, Checklisten und spontane Gedanken.',
    makeSvgIconDataUrl(
      '#fbbf24',
      '#f59e0b',
      '<rect x="24" y="28" width="72" height="68" rx="14" fill="#ffffff"/><rect x="24" y="28" width="72" height="18" rx="8" fill="#fef3c7"/><line x1="36" y1="60" x2="84" y2="60" stroke="#d4d4d8" stroke-width="5" stroke-linecap="round"/><line x1="36" y1="76" x2="72" y2="76" stroke="#d4d4d8" stroke-width="5" stroke-linecap="round"/>'
    ),
    notesHtml,
    now
  );

  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('starter_apps_seeded', '1');
}

seedInitialStoreApps();

function cleanupExpiredMessages(): void {
  const now = Date.now();
  db.prepare(
    'DELETE FROM messages WHERE expires_at <= ? OR (deleted_by_sender = 1 AND deleted_by_receiver = 1)'
  ).run(now);
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
}

cleanupExpiredMessages();
setInterval(cleanupExpiredMessages, 5 * 60 * 1000);

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, storedDigest: string): boolean {
  const parts = storedDigest.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function verifyAdminPasscode(passcode: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    const a = Buffer.from(passcode, 'utf8');
    const b = Buffer.from(envPass, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  return verifyPassword(passcode, DEFAULT_ADMIN_DIGEST);
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function generateUniquePhoneNumber(): string {
  const checkStmt = db.prepare('SELECT 1 FROM users WHERE phone_number = ?');
  for (let i = 0; i < 40; i++) {
    const sixDigits = crypto.randomInt(100000, 1000000);
    const candidate = `0${sixDigits}`;
    if (!checkStmt.get(candidate)) {
      return candidate;
    }
  }
  throw new Error('Konnte keine eindeutige Telefonnummer generieren.');
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function setSessionCookie(res: Response, rawToken: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  res.append(
    'Set-Cookie',
    `nexora_session=${encodeURIComponent(rawToken)}; Max-Age=${maxAgeSec}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearSessionCookie(res: Response): void {
  res.append(
    'Set-Cookie',
    'nexora_session=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=None; Partitioned'
  );
}

interface DbUserRow {
  id: string;
  username: string;
  phone_number: string;
  wallpaper: string;
  theme_mode: string;
  is_setup_complete: number;
  created_at: number;
}

function mapUser(row: DbUserRow) {
  return {
    id: row.id,
    username: row.username,
    phoneNumber: row.phone_number,
    wallpaper: row.wallpaper,
    themeMode: row.theme_mode === 'dark' ? 'dark' : 'light',
    isSetupComplete: row.is_setup_complete === 1,
    createdAt: row.created_at,
  };
}

interface AuthedRequest extends Request {
  authSession?: {
    tokenHash: string;
    userId: string;
    isAdmin: boolean;
    user: ReturnType<typeof mapUser>;
  };
}

function getSessionFromCookieHeader(cookieHeader: string | undefined) {
  const cookies = parseCookies(cookieHeader);
  const rawToken = cookies['nexora_session'];
  if (!rawToken || rawToken.length < 20) return null;

  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(
      `SELECT s.token_hash, s.user_id, s.is_admin, s.expires_at,
              u.id, u.username, u.phone_number, u.wallpaper, u.theme_mode, u.is_setup_complete, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(tokenHash, Date.now()) as
    | ({
        token_hash: string;
        user_id: string;
        is_admin: number;
        expires_at: number;
      } & DbUserRow)
    | undefined;

  if (!row) return null;

  return {
    tokenHash: row.token_hash,
    userId: row.user_id,
    isAdmin: row.is_admin === 1,
    user: mapUser(row),
  };
}

function requireCsrfHeader(req: Request, res: Response, next: NextFunction): void {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const requestedWith = req.headers['x-requested-with'];
    if (requestedWith !== 'NexoraOS') {
      res.status(403).json({ error: 'Ungültige Anfragequelle.' });
      return;
    }
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const sess = getSessionFromCookieHeader(req.headers.cookie);
  if (!sess) {
    res.status(401).json({ error: 'Nicht angemeldet.' });
    return;
  }
  req.authSession = sess;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.authSession?.isAdmin) {
    res.status(403).json({ error: 'Admin-Berechtigung erforderlich.' });
    return;
  }
  next();
}

function isValidWallpaper(val: string): boolean {
  if (typeof val !== 'string' || val.length === 0 || val.length > 2_500_000) return false;
  if (val.startsWith('/src/assets/images/') && /^\/src\/assets\/images\/[a-zA-Z0-9_.-]+$/.test(val)) {
    return true;
  }
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val);
}

function isValidAppIcon(val: string): boolean {
  if (typeof val !== 'string' || val.length === 0 || val.length > 1_500_000) return false;
  return /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(val);
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));
app.use('/api', requireCsrfHeader);

// WebSocket connection registry by userId
const socketsByUser = new Map<string, Set<WebSocket>>();

function emitToUser(userId: string, payload: unknown): void {
  const set = socketsByUser.get(userId);
  if (!set) return;
  const serialized = JSON.stringify(payload);
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function broadcastAll(payload: unknown): void {
  const serialized = JSON.stringify(payload);
  for (const set of socketsByUser.values()) {
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  }
}

// --- AUTH ROUTES ---
app.get('/api/auth/me', (req: AuthedRequest, res: Response) => {
  const sess = getSessionFromCookieHeader(req.headers.cookie);
  if (!sess) {
    res.json({ user: null, isAdmin: false });
    return;
  }
  res.json({ user: sess.user, isAdmin: sess.isAdmin });
});

app.post('/api/auth/register', (req: Request, res: Response) => {
  const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

  if (rawUsername.length < 2 || rawUsername.length > 24) {
    res.status(400).json({ error: 'Benutzername muss zwischen 2 und 24 Zeichen lang sein.' });
    return;
  }
  if (!/^[a-zA-Z0-9_.\-äöüÄÖÜß ]+$/.test(rawUsername)) {
    res.status(400).json({ error: 'Benutzername enthält unzulässige Zeichen.' });
    return;
  }
  if (rawPassword.length < 4 || rawPassword.length > 128) {
    res.status(400).json({ error: 'Passwort muss mindestens 4 Zeichen lang sein.' });
    return;
  }

  const usernameLower = rawUsername.toLowerCase();
  const existing = db
    .prepare('SELECT id FROM users WHERE username_lower = ?')
    .get(usernameLower);
  if (existing) {
    res.status(409).json({ error: 'Dieser Benutzername ist bereits vergeben.' });
    return;
  }

  const userId = crypto.randomUUID();
  const phoneNumber = generateUniquePhoneNumber();
  const passwordHash = hashPassword(rawPassword);
  const now = Date.now();

  db.prepare(
    `INSERT INTO users (id, username, username_lower, password_hash, phone_number, wallpaper, theme_mode, is_setup_complete, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'light', 0, ?)`
  ).run(userId, rawUsername, usernameLower, passwordHash, phoneNumber, DEFAULT_WALLPAPER, now);

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, is_admin, expires_at, created_at) VALUES (?, ?, 0, ?, ?)'
  ).run(tokenHash, userId, now + SESSION_TTL_MS, now);

  setSessionCookie(res, rawToken);

  const userRow = db
    .prepare(
      'SELECT id, username, phone_number, wallpaper, theme_mode, is_setup_complete, created_at FROM users WHERE id = ?'
    )
    .get(userId) as unknown as DbUserRow;

  res.status(201).json({ user: mapUser(userRow), isAdmin: false });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!rawUsername || !rawPassword) {
    res.status(400).json({ error: 'Bitte Benutzername und Passwort eingeben.' });
    return;
  }

  const userRow = db
    .prepare(
      `SELECT id, username, password_hash, phone_number, wallpaper, theme_mode, is_setup_complete, created_at
       FROM users WHERE username_lower = ?`
    )
    .get(rawUsername.toLowerCase()) as (DbUserRow & { password_hash: string }) | undefined;

  if (!userRow || !verifyPassword(rawPassword, userRow.password_hash)) {
    res.status(401).json({ error: 'Benutzername oder Passwort ist falsch.' });
    return;
  }

  const now = Date.now();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, is_admin, expires_at, created_at) VALUES (?, ?, 0, ?, ?)'
  ).run(tokenHash, userRow.id, now + SESSION_TTL_MS, now);

  setSessionCookie(res, rawToken);
  res.json({ user: mapUser(userRow), isAdmin: false });
});

app.post('/api/auth/logout', (req: AuthedRequest, res: Response) => {
  const sess = getSessionFromCookieHeader(req.headers.cookie);
  if (sess) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sess.tokenHash);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

// --- ACCOUNT SETUP, PREFERENCES & RESET ---
app.post('/api/account/setup', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.authSession!.userId;
  const wallpaper =
    typeof req.body?.wallpaper === 'string' && isValidWallpaper(req.body.wallpaper)
      ? req.body.wallpaper
      : DEFAULT_WALLPAPER;
  const themeMode = req.body?.themeMode === 'dark' ? 'dark' : 'light';

  db.prepare(
    'UPDATE users SET wallpaper = ?, theme_mode = ?, is_setup_complete = 1 WHERE id = ?'
  ).run(wallpaper, themeMode, userId);

  const updated = db
    .prepare(
      'SELECT id, username, phone_number, wallpaper, theme_mode, is_setup_complete, created_at FROM users WHERE id = ?'
    )
    .get(userId) as unknown as DbUserRow;

  res.json({ user: mapUser(updated) });
});

app.patch('/api/account/preferences', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.authSession!.userId;
  const current = req.authSession!.user;

  let nextWallpaper = current.wallpaper;
  if (typeof req.body?.wallpaper === 'string') {
    if (!isValidWallpaper(req.body.wallpaper)) {
      res.status(400).json({ error: 'Ungültiges Hintergrundbild-Format.' });
      return;
    }
    nextWallpaper = req.body.wallpaper;
  }

  let nextTheme = current.themeMode;
  if (req.body?.themeMode === 'light' || req.body?.themeMode === 'dark') {
    nextTheme = req.body.themeMode;
  }

  db.prepare('UPDATE users SET wallpaper = ?, theme_mode = ? WHERE id = ?').run(
    nextWallpaper,
    nextTheme,
    userId
  );

  const updated = db
    .prepare(
      'SELECT id, username, phone_number, wallpaper, theme_mode, is_setup_complete, created_at FROM users WHERE id = ?'
    )
    .get(userId) as unknown as DbUserRow;

  res.json({ user: mapUser(updated) });
});

app.post('/api/account/reset', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.authSession!.userId;

  // Delete all installed apps for this user
  db.prepare('DELETE FROM installed_apps WHERE user_id = ?').run(userId);

  // Wipe all chat messages for this user's account view
  db.prepare('UPDATE messages SET deleted_by_sender = 1 WHERE sender_id = ?').run(userId);
  db.prepare('UPDATE messages SET deleted_by_receiver = 1 WHERE receiver_id = ?').run(userId);
  db.prepare('DELETE FROM messages WHERE deleted_by_sender = 1 AND deleted_by_receiver = 1').run();

  // Reset device preferences & setup flag while keeping account + 6-digit phone number
  db.prepare(
    `UPDATE users
     SET wallpaper = ?, theme_mode = 'light', is_setup_complete = 0
     WHERE id = ?`
  ).run(DEFAULT_WALLPAPER, userId);

  const updated = db
    .prepare(
      'SELECT id, username, phone_number, wallpaper, theme_mode, is_setup_complete, created_at FROM users WHERE id = ?'
    )
    .get(userId) as unknown as DbUserRow;

  const mapped = mapUser(updated);
  emitToUser(userId, { type: 'account:reset', user: mapped });
  res.json({ user: mapped });
});

// --- ADMIN LOGIN & APP MANAGEMENT ---
app.post('/api/admin/login', requireAuth, (req: AuthedRequest, res: Response) => {
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode || !verifyAdminPasscode(passcode)) {
    res.status(401).json({ error: 'Falsches Admin-Passwort.' });
    return;
  }

  db.prepare('UPDATE sessions SET is_admin = 1 WHERE token_hash = ?').run(
    req.authSession!.tokenHash
  );
  res.json({ isAdmin: true });
});

app.post('/api/admin/logout', requireAuth, (req: AuthedRequest, res: Response) => {
  db.prepare('UPDATE sessions SET is_admin = 0 WHERE token_hash = ?').run(
    req.authSession!.tokenHash
  );
  res.json({ isAdmin: false });
});

app.post('/api/admin/apps', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const iconData = typeof req.body?.iconData === 'string' ? req.body.iconData : '';
  const htmlContent = typeof req.body?.htmlContent === 'string' ? req.body.htmlContent : '';
  const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';

  if (name.length < 1 || name.length > 40) {
    res.status(400).json({ error: 'App-Name muss 1 bis 40 Zeichen lang sein.' });
    return;
  }
  if (description.length < 1 || description.length > 300) {
    res.status(400).json({ error: 'Beschreibung muss 1 bis 300 Zeichen lang sein.' });
    return;
  }
  if (!/\.(html|htm)$/i.test(fileName)) {
    res.status(400).json({ error: 'Es sind ausschließlich HTML-Dateien (.html / .htm) erlaubt.' });
    return;
  }
  if (htmlContent.trim().length < 5 || htmlContent.length > 2_500_000) {
    res.status(400).json({ error: 'Ungültige oder zu große HTML-Datei (max. 2,5 MB).' });
    return;
  }
  if (!isValidAppIcon(iconData)) {
    res.status(400).json({ error: 'Bitte ein gültiges App-Bild (PNG, JPG, WebP, SVG) hochladen.' });
    return;
  }

  const id = `app-${crypto.randomUUID()}`;
  const now = Date.now();
  db.prepare(
    'INSERT INTO store_apps (id, name, description, icon_data, html_content, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, name, description, iconData, htmlContent, now);

  broadcastAll({ type: 'store:updated' });
  res.status(201).json({
    app: { id, name, description, iconData, createdAt: now, isInstalled: false },
  });
});

app.delete(
  '/api/admin/apps/:id',
  requireAuth,
  requireAdmin,
  (req: AuthedRequest, res: Response) => {
    const appId = req.params.id;
    const result = db.prepare('DELETE FROM store_apps WHERE id = ?').run(appId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'App wurde nicht gefunden.' });
      return;
    }
    broadcastAll({ type: 'store:updated', deletedAppId: appId });
    res.json({ ok: true });
  }
);

// --- APP STORE & INSTALLED APPS ---
app.get('/api/store/apps', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.authSession!.userId;
  const rows = db
    .prepare(
      `SELECT a.id, a.name, a.description, a.icon_data, a.created_at,
              CASE WHEN i.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_installed
       FROM store_apps a
       LEFT JOIN installed_apps i ON i.app_id = a.id AND i.user_id = ?
       ORDER BY a.created_at DESC`
    )
    .all(userId) as Array<{
    id: string;
    name: string;
    description: string;
    icon_data: string;
    created_at: number;
    is_installed: number;
  }>;

  res.json({
    apps: rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      iconData: r.icon_data,
      createdAt: r.created_at,
      isInstalled: r.is_installed === 1,
    })),
  });
});

app.get('/api/apps/installed', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.authSession!.userId;
  const rows = db
    .prepare(
      `SELECT a.id, a.name, a.description, a.icon_data, i.installed_at
       FROM installed_apps i
       JOIN store_apps a ON a.id = i.app_id
       WHERE i.user_id = ?
       ORDER BY i.installed_at ASC`
    )
    .all(userId) as Array<{
    id: string;
    name: string;
    description: string;
    icon_data: string;
    installed_at: number;
  }>;

  res.json({
    apps: rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      iconData: r.icon_data,
      installedAt: r.installed_at,
    })),
  });
});

app.post('/api/apps/:id/install', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.authSession!.userId;
  const appId = req.params.id;
  const exists = db.prepare('SELECT id FROM store_apps WHERE id = ?').get(appId);
  if (!exists) {
    res.status(404).json({ error: 'App existiert nicht im Store.' });
    return;
  }

  db.prepare(
    'INSERT OR IGNORE INTO installed_apps (user_id, app_id, installed_at) VALUES (?, ?, ?)'
  ).run(userId, appId, Date.now());

  res.json({ ok: true });
});

app.delete('/api/apps/:id/uninstall', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.authSession!.userId;
  const appId = req.params.id;
  db.prepare('DELETE FROM installed_apps WHERE user_id = ? AND app_id = ?').run(userId, appId);
  res.json({ ok: true });
});

app.get('/api/apps/:id/launch', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.authSession!.userId;
  const appId = req.params.id;
  const installed = db
    .prepare('SELECT 1 FROM installed_apps WHERE user_id = ? AND app_id = ?')
    .get(userId, appId);
  if (!installed && !req.authSession!.isAdmin) {
    res.status(403).json({ error: 'Diese App ist nicht installiert.' });
    return;
  }

  const row = db
    .prepare('SELECT id, name, html_content FROM store_apps WHERE id = ?')
    .get(appId) as { id: string; name: string; html_content: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'App nicht gefunden.' });
    return;
  }

  res.json({ id: row.id, name: row.name, htmlContent: row.html_content });
});

// --- MESSAGING & VOICE MESSAGES (24h TTL) ---
app.get('/api/messages/lookup/:phone', requireAuth, (req: AuthedRequest, res: Response) => {
  const rawPhone = String(req.params.phone || '').replace(/[\s-]/g, '');
  if (!/^0\d{6}$/.test(rawPhone)) {
    res.status(400).json({ error: 'Bitte eine gültige 6-stellige Nummer mit Vorwahl 0 eingeben (z.B. 0482917).' });
    return;
  }

  const partner = db
    .prepare('SELECT id, username, phone_number FROM users WHERE phone_number = ?')
    .get(rawPhone) as { id: string; username: string; phone_number: string } | undefined;

  if (!partner) {
    res.status(404).json({ error: 'Keine NexoraOS Nummer im System gefunden.' });
    return;
  }
  if (partner.id === req.authSession!.userId) {
    res.status(400).json({ error: 'Du kannst keinen Chat mit deiner eigenen Nummer starten.' });
    return;
  }

  res.json({
    partner: {
      id: partner.id,
      username: partner.username,
      phoneNumber: partner.phone_number,
    },
  });
});

app.get('/api/messages/threads', requireAuth, (req: AuthedRequest, res: Response) => {
  cleanupExpiredMessages();
  const userId = req.authSession!.userId;
  const now = Date.now();

  const rows = db
    .prepare(
      `SELECT m.id, m.sender_id, m.receiver_id, m.type, m.text_content, m.created_at, m.expires_at,
              u.id AS partner_id, u.username AS partner_username, u.phone_number AS partner_phone
       FROM messages m
       JOIN users u ON u.id = CASE WHEN m.sender_id = ? THEN m.receiver_id ELSE m.sender_id END
       WHERE m.expires_at > ?
         AND ((m.sender_id = ? AND m.deleted_by_sender = 0)
           OR (m.receiver_id = ? AND m.deleted_by_receiver = 0))
       ORDER BY m.created_at DESC`
    )
    .all(userId, now, userId, userId) as Array<{
    id: string;
    sender_id: string;
    receiver_id: string;
    type: 'text' | 'voice';
    text_content: string | null;
    created_at: number;
    expires_at: number;
    partner_id: string;
    partner_username: string;
    partner_phone: string;
  }>;

  const seen = new Set<string>();
  const threads = [];
  for (const r of rows) {
    if (seen.has(r.partner_id)) continue;
    seen.add(r.partner_id);
    threads.push({
      id: r.partner_id,
      username: r.partner_username,
      phoneNumber: r.partner_phone,
      lastMessageType: r.type,
      lastMessagePreview:
        r.type === 'voice' ? 'Sprachnachricht' : (r.text_content || '').slice(0, 80),
      lastMessageAt: r.created_at,
      expiresAt: r.expires_at,
    });
  }

  res.json({ threads });
});

app.get('/api/messages/thread/:partnerId', requireAuth, (req: AuthedRequest, res: Response) => {
  cleanupExpiredMessages();
  const userId = req.authSession!.userId;
  const partnerId = req.params.partnerId;
  const now = Date.now();

  const partner = db
    .prepare('SELECT id, username, phone_number FROM users WHERE id = ?')
    .get(partnerId) as { id: string; username: string; phone_number: string } | undefined;

  if (!partner) {
    res.status(404).json({ error: 'Kontakt nicht gefunden.' });
    return;
  }

  const rows = db
    .prepare(
      `SELECT m.id, m.sender_id, m.receiver_id, m.type, m.text_content, m.audio_data, m.duration_sec, m.created_at, m.expires_at,
              u.username AS sender_username, u.phone_number AS sender_phone
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.expires_at > ?
         AND ((m.sender_id = ? AND m.receiver_id = ? AND m.deleted_by_sender = 0)
           OR (m.sender_id = ? AND m.receiver_id = ? AND m.deleted_by_receiver = 0))
       ORDER BY m.created_at ASC
       LIMIT 200`
    )
    .all(now, userId, partnerId, partnerId, userId) as Array<{
    id: string;
    sender_id: string;
    receiver_id: string;
    type: 'text' | 'voice';
    text_content: string | null;
    audio_data: string | null;
    duration_sec: number | null;
    created_at: number;
    expires_at: number;
    sender_username: string;
    sender_phone: string;
  }>;

  res.json({
    partner: {
      id: partner.id,
      username: partner.username,
      phoneNumber: partner.phone_number,
    },
    messages: rows.map((m) => ({
      id: m.id,
      senderId: m.sender_id,
      receiverId: m.receiver_id,
      senderUsername: m.sender_username,
      senderPhone: m.sender_phone,
      type: m.type,
      textContent: m.text_content,
      audioData: m.audio_data,
      durationSec: m.duration_sec,
      createdAt: m.created_at,
      expiresAt: m.expires_at,
    })),
  });
});

app.post('/api/messages', requireAuth, (req: AuthedRequest, res: Response) => {
  cleanupExpiredMessages();
  const sender = req.authSession!.user;
  const rawPhone =
    typeof req.body?.receiverPhone === 'string'
      ? req.body.receiverPhone.replace(/[\s-]/g, '')
      : '';
  const type = req.body?.type === 'voice' ? 'voice' : 'text';

  if (!/^0\d{6}$/.test(rawPhone)) {
    res.status(400).json({ error: 'Ungültige Empfänger-Nummer.' });
    return;
  }

  const receiver = db
    .prepare('SELECT id, username, phone_number FROM users WHERE phone_number = ?')
    .get(rawPhone) as { id: string; username: string; phone_number: string } | undefined;

  if (!receiver) {
    res.status(404).json({ error: 'Empfänger-Nummer existiert nicht im System.' });
    return;
  }
  if (receiver.id === sender.id) {
    res.status(400).json({ error: 'Nachrichten an die eigene Nummer sind nicht möglich.' });
    return;
  }

  let textContent: string | null = null;
  let audioData: string | null = null;
  let durationSec: number | null = null;

  if (type === 'text') {
    const text = typeof req.body?.textContent === 'string' ? req.body.textContent.trim() : '';
    if (text.length < 1 || text.length > 2000) {
      res.status(400).json({ error: 'Nachricht muss zwischen 1 und 2000 Zeichen lang sein.' });
      return;
    }
    textContent = text;
  } else {
    const audio = typeof req.body?.audioData === 'string' ? req.body.audioData : '';
    if (
      !/^data:audio\/(webm|mp4|mpeg|ogg|wav|aac)(;codecs=[^;]+)?;base64,[A-Za-z0-9+/=]+$/.test(
        audio
      ) ||
      audio.length > 4_000_000
    ) {
      res.status(400).json({ error: 'Ungültige oder zu große Sprachnachricht.' });
      return;
    }
    audioData = audio;
    const rawDur = Number(req.body?.durationSec);
    durationSec = Number.isFinite(rawDur) && rawDur > 0 && rawDur <= 300 ? rawDur : 1;
  }

  const now = Date.now();
  const expiresAt = now + CHAT_TTL_MS;
  const id = crypto.randomUUID();

  db.prepare(
    `INSERT INTO messages (id, sender_id, receiver_id, type, text_content, audio_data, duration_sec, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, sender.id, receiver.id, type, textContent, audioData, durationSec, now, expiresAt);

  const payload = {
    id,
    senderId: sender.id,
    receiverId: receiver.id,
    senderUsername: sender.username,
    senderPhone: sender.phoneNumber,
    type,
    textContent,
    audioData,
    durationSec,
    createdAt: now,
    expiresAt,
  };

  emitToUser(sender.id, { type: 'message:new', message: payload });
  emitToUser(receiver.id, { type: 'message:new', message: payload });

  res.status(201).json({ message: payload });
});

async function startServer() {
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (reqUrl.pathname !== '/ws') {
      return;
    }

    const sess = getSessionFromCookieHeader(req.headers.cookie);
    if (!sess) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const userId = sess.userId;
      let userSockets = socketsByUser.get(userId);
      if (!userSockets) {
        userSockets = new Set();
        socketsByUser.set(userId, userSockets);
      }
      userSockets.add(ws);

      ws.on('close', () => {
        const set = socketsByUser.get(userId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) socketsByUser.delete(userId);
        }
      });
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`NexoraOS Server läuft auf http://0.0.0.0:${PORT}`);
  });
}

startServer();
