import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const CHAT_TTL_MS = 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_WALLPAPER = '/src/assets/images/wallpaper_aurora_blue_1796757571298.jpg';

const supabaseConfigPath = path.resolve(__dirname, 'supabase-config.json');
const supabaseConfigFile = fs.existsSync(supabaseConfigPath)
  ? JSON.parse(fs.readFileSync(supabaseConfigPath, 'utf8'))
  : { url: '', publishableKey: '' };

const SUPABASE_URL = process.env.SUPABASE_URL?.trim() || supabaseConfigFile.url;
const SUPABASE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY?.trim() || supabaseConfigFile.publishableKey;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error('Supabase URL und Publishable Key fehlen.');
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const SCHEMA_SQL_PATH = path.resolve(__dirname, 'supabase', 'schema.sql');

function getSchemaSql(): string {
  return fs.existsSync(SCHEMA_SQL_PATH)
    ? fs.readFileSync(SCHEMA_SQL_PATH, 'utf8')
    : '';
}

async function rpc<T>(fnName: string, params: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fnName, params);
  if (error) {
    throw new Error(error.message || 'Supabase Fehler');
  }
  return data as T;
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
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

interface SessionPayload {
  user: {
    id: string;
    username: string;
    phoneNumber: string;
    wallpaper: string;
    themeMode: 'light' | 'dark';
    isSetupComplete: boolean;
    createdAt: number;
  } | null;
  isAdmin: boolean;
}

interface AuthedRequest extends Request {
  tokenHash?: string;
  sessionData?: SessionPayload;
}

async function resolveSession(cookieHeader: string | undefined): Promise<{
  tokenHash: string;
  sessionData: SessionPayload;
} | null> {
  const cookies = parseCookies(cookieHeader);
  const rawToken = cookies['nexora_session'];
  if (!rawToken || rawToken.length < 20) return null;

  const tokenHash = hashSessionToken(rawToken);
  const sessionData = await rpc<SessionPayload>('nexora_get_session', {
    p_token_hash: tokenHash,
    p_now: Date.now(),
  });
  if (!sessionData?.user) return null;
  return { tokenHash, sessionData };
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const resolved = await resolveSession(req.headers.cookie);
    if (!resolved) {
      res.status(401).json({ error: 'Nicht angemeldet.' });
      return;
    }
    req.tokenHash = resolved.tokenHash;
    req.sessionData = resolved.sessionData;
    next();
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Sitzungsfehler.' });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.sessionData?.isAdmin) {
    res.status(403).json({ error: 'Admin-Berechtigung erforderlich.' });
    return;
  }
  next();
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));
app.use('/api', requireCsrfHeader);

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

// --- HEALTH / SCHEMA CHECK ---
app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    await rpc<boolean>('nexora_health');
    res.json({ ready: true, supabaseUrl: SUPABASE_URL });
  } catch {
    res.json({
      ready: false,
      supabaseUrl: SUPABASE_URL,
      schemaSql: getSchemaSql(),
    });
  }
});

// --- AUTH ROUTES (Username + Password, NO Google Login, NO Password Reset) ---
app.get('/api/auth/me', async (req: Request, res: Response) => {
  try {
    const resolved = await resolveSession(req.headers.cookie);
    if (!resolved) {
      res.json({ user: null, isAdmin: false });
      return;
    }
    res.json(resolved.sessionData);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Fehler beim Laden.' });
  }
});

app.post('/api/auth/register', async (req: Request, res: Response) => {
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

  try {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(rawToken);
    const result = await rpc<SessionPayload>('nexora_register', {
      p_username: rawUsername,
      p_password: rawPassword,
      p_token_hash: tokenHash,
      p_default_wallpaper: DEFAULT_WALLPAPER,
      p_now: Date.now(),
      p_session_ttl: SESSION_TTL_MS,
    });
    setSessionCookie(res, rawToken);
    res.status(201).json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Registrierung fehlgeschlagen.';
    res.status(msg.includes('vergeben') ? 409 : 400).json({ error: msg });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!rawUsername || !rawPassword) {
    res.status(400).json({ error: 'Bitte Benutzername und Passwort eingeben.' });
    return;
  }

  try {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(rawToken);
    const result = await rpc<SessionPayload>('nexora_login', {
      p_username: rawUsername,
      p_password: rawPassword,
      p_token_hash: tokenHash,
      p_now: Date.now(),
      p_session_ttl: SESSION_TTL_MS,
    });
    setSessionCookie(res, rawToken);
    res.json(result);
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Benutzername oder Passwort ist falsch.',
    });
  }
});

app.post('/api/auth/logout', async (req: Request, res: Response) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies['nexora_session'];
    if (rawToken) {
      await rpc('nexora_logout', { p_token_hash: hashSessionToken(rawToken) });
    }
  } catch {
    // ignore
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

// --- SETUP, PREFERENCES & RESET ---
app.post('/api/account/setup', requireAuth, async (req: AuthedRequest, res: Response) => {
  const wallpaper =
    typeof req.body?.wallpaper === 'string' && isValidWallpaper(req.body.wallpaper)
      ? req.body.wallpaper
      : DEFAULT_WALLPAPER;
  const themeMode = req.body?.themeMode === 'dark' ? 'dark' : 'light';

  try {
    const data = await rpc('nexora_complete_setup', {
      p_token_hash: req.tokenHash,
      p_wallpaper: wallpaper,
      p_theme_mode: themeMode,
      p_now: Date.now(),
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Setup-Fehler.' });
  }
});

app.patch('/api/account/preferences', requireAuth, async (req: AuthedRequest, res: Response) => {
  let nextWallpaper = '';
  if (typeof req.body?.wallpaper === 'string') {
    if (!isValidWallpaper(req.body.wallpaper)) {
      res.status(400).json({ error: 'Ungültiges Hintergrundbild-Format.' });
      return;
    }
    nextWallpaper = req.body.wallpaper;
  }

  const nextTheme =
    req.body?.themeMode === 'light' || req.body?.themeMode === 'dark'
      ? req.body.themeMode
      : '';

  try {
    const data = await rpc('nexora_update_preferences', {
      p_token_hash: req.tokenHash,
      p_wallpaper: nextWallpaper,
      p_theme_mode: nextTheme,
      p_now: Date.now(),
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Speichern fehlgeschlagen.' });
  }
});

app.post('/api/account/reset', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const data = await rpc<{ user: SessionPayload['user'] }>('nexora_reset_account', {
      p_token_hash: req.tokenHash,
      p_default_wallpaper: DEFAULT_WALLPAPER,
      p_now: Date.now(),
    });
    if (data.user) {
      emitToUser(data.user.id, { type: 'account:reset', user: data.user });
    }
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Zurücksetzen fehlgeschlagen.' });
  }
});

// --- ADMIN LOGIN & APP MANAGEMENT ---
app.post('/api/admin/login', requireAuth, async (req: AuthedRequest, res: Response) => {
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode) {
    res.status(400).json({ error: 'Bitte Passwort eingeben.' });
    return;
  }

  try {
    const data = await rpc('nexora_admin_login', {
      p_token_hash: req.tokenHash,
      p_passcode: passcode,
      p_now: Date.now(),
    });
    res.json(data);
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'Falsches Admin-Passwort.' });
  }
});

app.post('/api/admin/logout', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const data = await rpc('nexora_admin_logout', {
      p_token_hash: req.tokenHash,
      p_now: Date.now(),
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Fehler.' });
  }
});

app.post('/api/admin/apps', requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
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

  try {
    const id = `app-${crypto.randomUUID()}`;
    const data = await rpc('nexora_admin_create_app', {
      p_token_hash: req.tokenHash,
      p_id: id,
      p_name: name,
      p_description: description,
      p_icon_data: iconData,
      p_html_content: htmlContent,
      p_now: Date.now(),
    });
    broadcastAll({ type: 'store:updated' });
    res.status(201).json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Upload fehlgeschlagen.' });
  }
});

app.delete('/api/admin/apps/:id', requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
  try {
    await rpc('nexora_admin_delete_app', {
      p_token_hash: req.tokenHash,
      p_app_id: req.params.id,
      p_now: Date.now(),
    });
    broadcastAll({ type: 'store:updated', deletedAppId: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Löschen fehlgeschlagen.' });
  }
});

// --- APP STORE & INSTALLED APPS ---
app.get('/api/store/apps', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const data = await rpc('nexora_get_store_apps', {
      p_token_hash: req.tokenHash,
      p_now: Date.now(),
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Fehler.' });
  }
});

app.get('/api/apps/installed', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const data = await rpc('nexora_get_installed_apps', {
      p_token_hash: req.tokenHash,
      p_now: Date.now(),
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Fehler.' });
  }
});

app.post('/api/apps/:id/install', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const data = await rpc('nexora_install_app', {
      p_token_hash: req.tokenHash,
      p_app_id: req.params.id,
      p_now: Date.now(),
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Installation fehlgeschlagen.' });
  }
});

app.delete('/api/apps/:id/uninstall', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const data = await rpc('nexora_uninstall_app', {
      p_token_hash: req.tokenHash,
      p_app_id: req.params.id,
      p_now: Date.now(),
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Deinstallation fehlgeschlagen.' });
  }
});

app.get('/api/apps/:id/launch', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const data = await rpc('nexora_launch_app', {
      p_token_hash: req.tokenHash,
      p_app_id: req.params.id,
      p_now: Date.now(),
    });
    res.json(data);
  } catch (err) {
    res.status(403).json({ error: err instanceof Error ? err.message : 'Start fehlgeschlagen.' });
  }
});

// --- MESSAGING & VOICE MESSAGES (24h TTL) ---
app.get('/api/messages/lookup/:phone', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const data = await rpc('nexora_lookup_phone', {
      p_token_hash: req.tokenHash,
      p_phone: req.params.phone,
      p_now: Date.now(),
    });
    res.json(data);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Nummer nicht gefunden.' });
  }
});

app.get('/api/messages/threads', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const data = await rpc('nexora_get_threads', {
      p_token_hash: req.tokenHash,
      p_now: Date.now(),
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Fehler.' });
  }
});

app.get('/api/messages/thread/:partnerId', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const data = await rpc('nexora_get_thread', {
      p_token_hash: req.tokenHash,
      p_partner_id: req.params.partnerId,
      p_now: Date.now(),
    });
    res.json(data);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Chat nicht gefunden.' });
  }
});

app.post('/api/messages', requireAuth, async (req: AuthedRequest, res: Response) => {
  const rawPhone =
    typeof req.body?.receiverPhone === 'string'
      ? req.body.receiverPhone.replace(/[\s-]/g, '')
      : '';
  const type = req.body?.type === 'voice' ? 'voice' : 'text';

  if (!/^0\d{6}$/.test(rawPhone)) {
    res.status(400).json({ error: 'Ungültige Empfänger-Nummer.' });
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

  try {
    const data = await rpc<{
      message: {
        id: string;
        senderId: string;
        receiverId: string;
        [key: string]: unknown;
      };
    }>('nexora_send_message', {
      p_token_hash: req.tokenHash,
      p_receiver_phone: rawPhone,
      p_type: type,
      p_text_content: textContent,
      p_audio_data: audioData,
      p_duration_sec: durationSec,
      p_now: Date.now(),
      p_ttl: CHAT_TTL_MS,
    });

    emitToUser(data.message.senderId, { type: 'message:new', message: data.message });
    emitToUser(data.message.receiverId, { type: 'message:new', message: data.message });

    res.status(201).json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Senden fehlgeschlagen.' });
  }
});

async function startServer() {
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', async (req, socket, head) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (reqUrl.pathname !== '/ws') {
      return;
    }

    try {
      const resolved = await resolveSession(req.headers.cookie);
      if (!resolved?.sessionData.user) {
        socket.destroy();
        return;
      }

      const userId = resolved.sessionData.user.id;
      wss.handleUpgrade(req, socket, head, (ws) => {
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
    } catch {
      socket.destroy();
    }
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
    console.log(`NexoraOS Server (Supabase) läuft auf http://0.0.0.0:${PORT}`);
  });
}

startServer();
