import { createClient } from '@supabase/supabase-js';
import schemaSql from '../../supabase/schema.sql?raw';
import migrationV2Sql from '../../supabase/migration_v2.sql?raw';
import migrationV3Sql from '../../supabase/migration_v3.sql?raw';
import {
  AuthState,
  ChatMessage,
  ChatPartner,
  InstalledApp,
  NexoraUser,
  StoreApp,
  SystemClockState,
  UserPreferences,
} from '../types';

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL?.trim() || 'https://oxdlspyeuenbuhysgnrb.supabase.co';
const SUPABASE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  'sb_publishable_aY2t28cs1mG6NKwT8OeQAw_T7eMj9MA';

const SESSION_TOKEN_KEY = 'nexora_session_token_v1';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CHAT_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_WALLPAPER = '/src/assets/images/wallpaper_v2_prism_1797068789442.jpg';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateRawToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return bytesToHex(new Uint8Array(digest));
  }
  throw new Error('Sicherer Browser-Kontext (HTTPS) erforderlich.');
}

function getStoredToken(): string | null {
  try {
    return localStorage.getItem(SESSION_TOKEN_KEY);
  } catch {
    return null;
  }
}

function setStoredToken(token: string): void {
  try {
    localStorage.setItem(SESSION_TOKEN_KEY, token);
  } catch {
    // ignore storage quota failures
  }
}

function clearStoredToken(): void {
  try {
    localStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // ignore
  }
}

async function getTokenHash(): Promise<string | null> {
  const raw = getStoredToken();
  if (!raw || raw.length < 20) return null;
  return sha256Hex(raw);
}

async function requireTokenHash(): Promise<string> {
  const hash = await getTokenHash();
  if (!hash) {
    throw new Error('Nicht angemeldet.');
  }
  return hash;
}

async function callRpc<T>(fnName: string, params: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fnName, params);
  if (error) {
    throw new Error(error.message || 'Anfrage fehlgeschlagen.');
  }
  return data as T;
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

export async function checkSupabaseHealth(): Promise<{
  ready: boolean;
  supabaseUrl: string;
  schemaSql?: string;
}> {
  try {
    await callRpc<boolean>('nexora_health');
    return { ready: true, supabaseUrl: SUPABASE_URL };
  } catch {
    return {
      ready: false,
      supabaseUrl: SUPABASE_URL,
      schemaSql,
    };
  }
}

export async function fetchSession(): Promise<AuthState> {
  const tokenHash = await getTokenHash();
  if (!tokenHash) {
    return { user: null, isAdmin: false };
  }
  const session = await callRpc<AuthState>('nexora_get_session', {
    p_token_hash: tokenHash,
    p_now: Date.now(),
  });
  if (!session?.user) {
    clearStoredToken();
    return { user: null, isAdmin: false };
  }
  return session;
}

export async function registerAccount(username: string, password: string): Promise<AuthState> {
  const clean = username.trim();
  if (clean.length < 2 || clean.length > 24) {
    throw new Error('Benutzername muss zwischen 2 und 24 Zeichen lang sein.');
  }
  if (!/^[a-zA-Z0-9_.\-äöüÄÖÜß ]+$/.test(clean)) {
    throw new Error('Benutzername enthält unzulässige Zeichen.');
  }
  if (password.length < 4 || password.length > 128) {
    throw new Error('Passwort muss mindestens 4 Zeichen lang sein.');
  }

  const rawToken = generateRawToken();
  const tokenHash = await sha256Hex(rawToken);
  const res = await callRpc<AuthState>('nexora_register', {
    p_username: clean,
    p_password: password,
    p_token_hash: tokenHash,
    p_default_wallpaper: DEFAULT_WALLPAPER,
    p_now: Date.now(),
    p_session_ttl: SESSION_TTL_MS,
  });
  setStoredToken(rawToken);
  return res;
}

export async function loginAccount(username: string, password: string): Promise<AuthState> {
  const clean = username.trim();
  if (!clean || !password) {
    throw new Error('Bitte Benutzername und Passwort eingeben.');
  }
  const rawToken = generateRawToken();
  const tokenHash = await sha256Hex(rawToken);
  const res = await callRpc<AuthState>('nexora_login', {
    p_username: clean,
    p_password: password,
    p_token_hash: tokenHash,
    p_now: Date.now(),
    p_session_ttl: SESSION_TTL_MS,
  });
  setStoredToken(rawToken);
  return res;
}

export async function logoutAccount(): Promise<void> {
  try {
    const tokenHash = await getTokenHash();
    if (tokenHash) {
      await callRpc('nexora_logout', { p_token_hash: tokenHash });
    }
  } finally {
    clearStoredToken();
  }
}

export async function completeDeviceSetup(
  wallpaper: string,
  themeMode: 'light' | 'dark'
): Promise<NexoraUser> {
  const tokenHash = await requireTokenHash();
  const safeWallpaper = isValidWallpaper(wallpaper) ? wallpaper : DEFAULT_WALLPAPER;
  const res = await callRpc<{ user: NexoraUser }>('nexora_complete_setup', {
    p_token_hash: tokenHash,
    p_wallpaper: safeWallpaper,
    p_theme_mode: themeMode === 'dark' ? 'dark' : 'light',
    p_now: Date.now(),
  });
  return res.user;
}

export async function updateDevicePreferences(patch: {
  wallpaper?: string;
  themeMode?: 'light' | 'dark';
}): Promise<NexoraUser> {
  const tokenHash = await requireTokenHash();
  let nextWallpaper = '';
  if (typeof patch.wallpaper === 'string') {
    if (!isValidWallpaper(patch.wallpaper)) {
      throw new Error('Ungültiges Hintergrundbild-Format.');
    }
    nextWallpaper = patch.wallpaper;
  }
  const nextTheme =
    patch.themeMode === 'light' || patch.themeMode === 'dark' ? patch.themeMode : '';
  const res = await callRpc<{ user: NexoraUser }>('nexora_update_preferences', {
    p_token_hash: tokenHash,
    p_wallpaper: nextWallpaper,
    p_theme_mode: nextTheme,
    p_now: Date.now(),
  });
  return res.user;
}

export async function updateUserSettings(
  preferences: Partial<UserPreferences>
): Promise<NexoraUser> {
  const tokenHash = await requireTokenHash();
  const res = await callRpc<{ user: NexoraUser }>('nexora_update_user_settings', {
    p_token_hash: tokenHash,
    p_preferences: preferences,
    p_now: Date.now(),
  });
  return res.user;
}

export async function fetchSystemClock(): Promise<{
  clock: SystemClockState;
  schemaOutdated: boolean;
}> {
  try {
    const clock = await callRpc<SystemClockState>('nexora_get_system_clock');
    return { clock, schemaOutdated: false };
  } catch {
    const now = Date.now();
    return {
      clock: {
        mode: 'realtime',
        baseVirtualMs: now,
        anchorRealMs: now,
        speed: 1,
        updatedAt: now,
      },
      schemaOutdated: true,
    };
  }
}

export async function adminSetSystemClock(input: {
  mode: 'realtime' | 'custom';
  virtualMs: number;
  speed: number;
}): Promise<SystemClockState> {
  const tokenHash = await requireTokenHash();
  return callRpc<SystemClockState>('nexora_admin_set_system_clock', {
    p_token_hash: tokenHash,
    p_mode: input.mode,
    p_virtual_ms: Math.round(input.virtualMs),
    p_speed: input.speed,
    p_now: Date.now(),
  });
}

export function getMigrationV2Sql(): string {
  return migrationV2Sql;
}

export function getMigrationV3Sql(): string {
  return migrationV3Sql;
}

export async function completeV2Update(): Promise<NexoraUser | null> {
  const tokenHash = await getTokenHash();
  if (!tokenHash) return null;
  try {
    const res = await callRpc<{ user: NexoraUser }>('nexora_complete_v2_update', {
      p_token_hash: tokenHash,
      p_now: Date.now(),
    });
    return res.user;
  } catch {
    return null;
  }
}

export async function markThreadRead(partnerId: string): Promise<void> {
  const tokenHash = await getTokenHash();
  if (!tokenHash) return;
  try {
    await callRpc('nexora_mark_thread_read', {
      p_token_hash: tokenHash,
      p_partner_id: partnerId,
      p_now: Date.now(),
    });
  } catch {
    // ignore if migration_v3 has not been executed yet
  }
}

export async function resetDeviceAccount(): Promise<NexoraUser> {
  const tokenHash = await requireTokenHash();
  const res = await callRpc<{ user: NexoraUser }>('nexora_reset_account', {
    p_token_hash: tokenHash,
    p_default_wallpaper: DEFAULT_WALLPAPER,
    p_now: Date.now(),
  });
  return res.user;
}

export async function loginAsAdmin(passcode: string): Promise<boolean> {
  const tokenHash = await requireTokenHash();
  if (!passcode.trim()) {
    throw new Error('Bitte Passwort eingeben.');
  }
  const res = await callRpc<{ isAdmin: boolean }>('nexora_admin_login', {
    p_token_hash: tokenHash,
    p_passcode: passcode.trim(),
    p_now: Date.now(),
  });
  return Boolean(res.isAdmin);
}

export async function logoutAdmin(): Promise<void> {
  const tokenHash = await requireTokenHash();
  await callRpc('nexora_admin_logout', {
    p_token_hash: tokenHash,
    p_now: Date.now(),
  });
}

export async function createStoreApp(input: {
  name: string;
  description: string;
  iconData: string;
  htmlContent: string;
  fileName: string;
}): Promise<StoreApp> {
  const tokenHash = await requireTokenHash();
  const name = input.name.trim();
  const description = input.description.trim();
  const fileName = input.fileName.trim();

  if (name.length < 1 || name.length > 40) {
    throw new Error('App-Name muss 1 bis 40 Zeichen lang sein.');
  }
  if (description.length < 1 || description.length > 300) {
    throw new Error('Beschreibung muss 1 bis 300 Zeichen lang sein.');
  }
  if (!/\.(html|htm)$/i.test(fileName)) {
    throw new Error('Es sind ausschließlich HTML-Dateien (.html / .htm) erlaubt.');
  }
  if (input.htmlContent.trim().length < 5 || input.htmlContent.length > 2_500_000) {
    throw new Error('Ungültige oder zu große HTML-Datei (max. 2,5 MB).');
  }
  if (!isValidAppIcon(input.iconData)) {
    throw new Error('Bitte ein gültiges App-Bild (PNG, JPG, WebP, SVG) hochladen.');
  }

  const res = await callRpc<{ app: StoreApp }>('nexora_admin_create_app', {
    p_token_hash: tokenHash,
    p_id: `app-${crypto.randomUUID()}`,
    p_name: name,
    p_description: description,
    p_icon_data: input.iconData,
    p_html_content: input.htmlContent,
    p_now: Date.now(),
  });
  return res.app;
}

export async function deleteStoreAppById(appId: string): Promise<void> {
  const tokenHash = await requireTokenHash();
  await callRpc('nexora_admin_delete_app', {
    p_token_hash: tokenHash,
    p_app_id: appId,
    p_now: Date.now(),
  });
}

export async function fetchStoreApps(): Promise<StoreApp[]> {
  const tokenHash = await requireTokenHash();
  const res = await callRpc<{ apps: StoreApp[] }>('nexora_get_store_apps', {
    p_token_hash: tokenHash,
    p_now: Date.now(),
  });
  return res.apps || [];
}

export async function fetchInstalledApps(): Promise<InstalledApp[]> {
  const tokenHash = await requireTokenHash();
  const res = await callRpc<{ apps: InstalledApp[] }>('nexora_get_installed_apps', {
    p_token_hash: tokenHash,
    p_now: Date.now(),
  });
  return res.apps || [];
}

export async function installAppById(appId: string): Promise<void> {
  const tokenHash = await requireTokenHash();
  await callRpc('nexora_install_app', {
    p_token_hash: tokenHash,
    p_app_id: appId,
    p_now: Date.now(),
  });
}

export async function uninstallAppById(appId: string): Promise<void> {
  const tokenHash = await requireTokenHash();
  await callRpc('nexora_uninstall_app', {
    p_token_hash: tokenHash,
    p_app_id: appId,
    p_now: Date.now(),
  });
}

export async function launchAppById(appId: string): Promise<{
  id: string;
  name: string;
  htmlContent: string;
}> {
  const tokenHash = await requireTokenHash();
  return callRpc<{ id: string; name: string; htmlContent: string }>('nexora_launch_app', {
    p_token_hash: tokenHash,
    p_app_id: appId,
    p_now: Date.now(),
  });
}

export async function lookupPhone(phone: string): Promise<{
  id: string;
  username: string;
  phoneNumber: string;
}> {
  const tokenHash = await requireTokenHash();
  const res = await callRpc<{
    partner: { id: string; username: string; phoneNumber: string };
  }>('nexora_lookup_phone', {
    p_token_hash: tokenHash,
    p_phone: phone,
    p_now: Date.now(),
  });
  return res.partner;
}

export async function fetchThreads(): Promise<ChatPartner[]> {
  const tokenHash = await requireTokenHash();
  const res = await callRpc<{ threads: ChatPartner[] }>('nexora_get_threads', {
    p_token_hash: tokenHash,
    p_now: Date.now(),
  });
  return res.threads || [];
}

export async function fetchThread(partnerId: string): Promise<{
  partner: { id: string; username: string; phoneNumber: string };
  messages: ChatMessage[];
}> {
  const tokenHash = await requireTokenHash();
  return callRpc<{
    partner: { id: string; username: string; phoneNumber: string };
    messages: ChatMessage[];
  }>('nexora_get_thread', {
    p_token_hash: tokenHash,
    p_partner_id: partnerId,
    p_now: Date.now(),
  });
}

export async function sendChatMessage(input: {
  receiverPhone: string;
  type: 'text' | 'voice';
  textContent?: string;
  audioData?: string;
  durationSec?: number;
}): Promise<ChatMessage> {
  const tokenHash = await requireTokenHash();
  const rawPhone = input.receiverPhone.replace(/[\s-]/g, '');
  if (!/^0\d{6}$/.test(rawPhone)) {
    throw new Error('Ungültige Empfänger-Nummer.');
  }

  let textContent: string | null = null;
  let audioData: string | null = null;
  let durationSec: number | null = null;

  if (input.type === 'text') {
    const text = (input.textContent || '').trim();
    if (text.length < 1 || text.length > 2000) {
      throw new Error('Nachricht muss zwischen 1 und 2000 Zeichen lang sein.');
    }
    textContent = text;
  } else {
    const audio = input.audioData || '';
    if (
      !/^data:audio\/(webm|mp4|mpeg|ogg|wav|aac)(;codecs=[^;]+)?;base64,[A-Za-z0-9+/=]+$/.test(
        audio
      ) ||
      audio.length > 4_000_000
    ) {
      throw new Error('Ungültige oder zu große Sprachnachricht.');
    }
    audioData = audio;
    const rawDur = Number(input.durationSec);
    durationSec = Number.isFinite(rawDur) && rawDur > 0 && rawDur <= 300 ? rawDur : 1;
  }

  const res = await callRpc<{ message: ChatMessage }>('nexora_send_message', {
    p_token_hash: tokenHash,
    p_receiver_phone: rawPhone,
    p_type: input.type,
    p_text_content: textContent,
    p_audio_data: audioData,
    p_duration_sec: durationSec,
    p_now: Date.now(),
    p_ttl: CHAT_TTL_MS,
  });
  return res.message;
}
