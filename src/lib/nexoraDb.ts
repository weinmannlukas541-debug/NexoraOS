import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import {
  ChatMessage,
  DEFAULT_WALLPAPER,
  InstalledApp,
  NexoraUser,
  StoreApp,
} from '../types';

const CHAT_TTL_MS = 24 * 60 * 60 * 1000;

function randomSixDigitPhone(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const num = 100000 + (arr[0] % 900000);
  return `0${num}`;
}

function sanitizeInitialUsername(displayName: string | null | undefined): string {
  const raw = (displayName || 'Nexora').replace(/[^a-zA-Z0-9_.\-äöüÄÖÜß ]/g, '').trim();
  if (raw.length >= 2) return raw.slice(0, 24);
  return 'Nexora';
}

export async function ensureUserProfile(fbUser: FirebaseUser): Promise<NexoraUser> {
  const userPath = `users/${fbUser.uid}`;
  const userRef = doc(db, 'users', fbUser.uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  if (snap.exists()) {
    const d = snap.data();
    return {
      uid: d.uid,
      username: d.username,
      phoneNumber: d.phoneNumber,
      wallpaper: d.wallpaper || DEFAULT_WALLPAPER,
      themeMode: d.themeMode === 'dark' ? 'dark' : 'light',
      isSetupComplete: Boolean(d.isSetupComplete),
      clearedBeforeMs: typeof d.clearedBeforeMs === 'number' ? d.clearedBeforeMs : 0,
    };
  }

  // Allocate a unique 6-digit 0-prefixed number atomically with user profile
  let chosenPhone = '';
  for (let i = 0; i < 20; i++) {
    const candidate = randomSixDigitPhone();
    const dirRef = doc(db, 'phoneDirectory', candidate);
    try {
      const existing = await getDoc(dirRef);
      if (!existing.exists()) {
        chosenPhone = candidate;
        break;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `phoneDirectory/${candidate}`);
    }
  }

  if (!chosenPhone) {
    throw new Error('Konnte keine freie NexoraOS Nummer reservieren.');
  }

  const initialUsername = sanitizeInitialUsername(fbUser.displayName);
  const batch = writeBatch(db);
  batch.set(doc(db, 'phoneDirectory', chosenPhone), {
    ownerId: fbUser.uid,
    phoneNumber: chosenPhone,
    username: initialUsername,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(userRef, {
    uid: fbUser.uid,
    username: initialUsername,
    phoneNumber: chosenPhone,
    wallpaper: DEFAULT_WALLPAPER,
    themeMode: 'light',
    isSetupComplete: false,
    clearedBeforeMs: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  return {
    uid: fbUser.uid,
    username: initialUsername,
    phoneNumber: chosenPhone,
    wallpaper: DEFAULT_WALLPAPER,
    themeMode: 'light',
    isSetupComplete: false,
    clearedBeforeMs: 0,
  };
}

export async function completeUserSetup(
  user: NexoraUser,
  payload: { username: string; wallpaper: string; themeMode: 'light' | 'dark' }
): Promise<NexoraUser> {
  const cleanName = payload.username.trim().slice(0, 24);
  if (cleanName.length < 2) {
    throw new Error('Benutzername muss mindestens 2 Zeichen lang sein.');
  }

  const cleanWallpaper = payload.wallpaper.slice(0, 850000) || DEFAULT_WALLPAPER;
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', user.uid), {
    username: cleanName,
    wallpaper: cleanWallpaper,
    themeMode: payload.themeMode,
    isSetupComplete: true,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'phoneDirectory', user.phoneNumber), {
    username: cleanName,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
  }

  return {
    ...user,
    username: cleanName,
    wallpaper: cleanWallpaper,
    themeMode: payload.themeMode,
    isSetupComplete: true,
  };
}

export async function updateUserPreferences(
  user: NexoraUser,
  patch: { wallpaper?: string; themeMode?: 'light' | 'dark' }
): Promise<NexoraUser> {
  const nextWallpaper = patch.wallpaper
    ? patch.wallpaper.slice(0, 850000)
    : user.wallpaper;
  const nextTheme = patch.themeMode || user.themeMode;

  try {
    await updateDoc(doc(db, 'users', user.uid), {
      wallpaper: nextWallpaper,
      themeMode: nextTheme,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
  }

  return {
    ...user,
    wallpaper: nextWallpaper,
    themeMode: nextTheme,
  };
}

export async function resetUserDevice(user: NexoraUser): Promise<NexoraUser> {
  const installedRef = collection(db, 'users', user.uid, 'installedApps');
  let installedSnap;
  try {
    installedSnap = await getDocs(query(installedRef, limit(100)));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/installedApps`);
  }

  const nowMs = Date.now();
  const batch = writeBatch(db);
  for (const d of installedSnap.docs) {
    batch.delete(d.ref);
  }
  batch.update(doc(db, 'users', user.uid), {
    wallpaper: DEFAULT_WALLPAPER,
    themeMode: 'light',
    isSetupComplete: false,
    clearedBeforeMs: nowMs,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }

  return {
    ...user,
    wallpaper: DEFAULT_WALLPAPER,
    themeMode: 'light',
    isSetupComplete: false,
    clearedBeforeMs: nowMs,
  };
}

export async function checkIsFirestoreAdmin(fbUser: FirebaseUser): Promise<boolean> {
  if (fbUser.email === 'weinmannlukas541@gmail.com' && fbUser.emailVerified) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', fbUser.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function publishStoreApp(
  adminUid: string,
  payload: { name: string; description: string; iconData: string; htmlContent: string }
): Promise<void> {
  const appId = `app-${crypto.randomUUID()}`;
  const cleanName = payload.name.trim().slice(0, 40);
  const cleanDesc = payload.description.trim().slice(0, 300);
  const cleanIcon = payload.iconData;
  const cleanHtml = payload.htmlContent;

  if (cleanName.length < 1 || cleanDesc.length < 1) {
    throw new Error('Bitte Name und Beschreibung angeben.');
  }
  if (cleanIcon.length > 450000) {
    throw new Error('App-Bild ist zu groß (bitte kleineres Bild wählen).');
  }
  if (cleanHtml.length < 5 || cleanHtml.length > 500000) {
    throw new Error('HTML-Datei muss zwischen 5 Bytes und 500 KB groß sein.');
  }

  try {
    await setDoc(doc(db, 'storeApps', appId), {
      name: cleanName,
      description: cleanDesc,
      iconData: cleanIcon,
      htmlContent: cleanHtml,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `storeApps/${appId}`);
  }
}

export async function deleteStoreApp(appId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'storeApps', appId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `storeApps/${appId}`);
  }
}

export async function installStoreApp(uid: string, app: StoreApp): Promise<void> {
  try {
    await setDoc(doc(db, 'users', uid, 'installedApps', app.id), {
      appId: app.id,
      name: app.name.slice(0, 40),
      description: app.description.slice(0, 300),
      iconData: app.iconData.slice(0, 450000),
      installedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/installedApps/${app.id}`);
  }
}

export async function uninstallStoreApp(uid: string, appId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'installedApps', appId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/installedApps/${appId}`);
  }
}

export async function fetchStoreAppHtml(appId: string): Promise<{ id: string; name: string; htmlContent: string }> {
  let snap;
  try {
    snap = await getDoc(doc(db, 'storeApps', appId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `storeApps/${appId}`);
  }
  if (!snap.exists()) {
    throw new Error('Diese App ist im App Store nicht mehr verfügbar.');
  }
  const d = snap.data();
  return {
    id: snap.id,
    name: d.name,
    htmlContent: d.htmlContent,
  };
}

export async function lookupUserByPhone(
  rawPhone: string,
  currentUid: string
): Promise<{ uid: string; username: string; phoneNumber: string }> {
  const cleanPhone = rawPhone.replace(/[\s-]/g, '');
  if (!/^0\d{6}$/.test(cleanPhone)) {
    throw new Error(
      'Bitte eine gültige 6-stellige Nummer mit Vorwahl 0 eingeben (z.B. 0482917).'
    );
  }

  let snap;
  try {
    snap = await getDoc(doc(db, 'phoneDirectory', cleanPhone));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `phoneDirectory/${cleanPhone}`);
  }

  if (!snap.exists()) {
    throw new Error('Keine NexoraOS Nummer im System gefunden.');
  }

  const d = snap.data();
  if (d.ownerId === currentUid) {
    throw new Error('Du kannst keinen Chat mit deiner eigenen Nummer starten.');
  }

  return {
    uid: d.ownerId,
    username: d.username,
    phoneNumber: d.phoneNumber,
  };
}

export function getConversationId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

export async function sendChatMessage(
  sender: NexoraUser,
  partner: { uid: string; username: string; phoneNumber: string },
  payload:
    | { type: 'text'; textContent: string }
    | { type: 'voice'; audioData: string; durationSec: number }
): Promise<void> {
  const convId = getConversationId(sender.uid, partner.uid);
  const convRef = doc(db, 'conversations', convId);
  const msgId = crypto.randomUUID();
  const msgRef = doc(db, 'conversations', convId, 'messages', msgId);

  const nowMs = Date.now();
  const expiresAtMs = nowMs + CHAT_TTL_MS;
  const participants = [sender.uid, partner.uid].sort();

  const textContent = payload.type === 'text' ? payload.textContent.trim().slice(0, 2000) : '';
  const audioData = payload.type === 'voice' ? payload.audioData : '';
  const durationSec = payload.type === 'voice' ? Math.min(300, Math.max(1, payload.durationSec)) : 0;

  if (payload.type === 'text' && textContent.length === 0) {
    throw new Error('Nachricht darf nicht leer sein.');
  }
  if (payload.type === 'voice' && (audioData.length < 20 || audioData.length > 750000)) {
    throw new Error('Sprachnachricht ist ungültig oder zu lang (max. ~750 KB).');
  }

  let convExists = false;
  try {
    const convSnap = await getDoc(convRef);
    convExists = convSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `conversations/${convId}`);
  }

  const convPayload = {
    participants,
    participantProfiles: {
      [sender.uid]: { username: sender.username, phoneNumber: sender.phoneNumber },
      [partner.uid]: { username: partner.username, phoneNumber: partner.phoneNumber },
    },
    lastMessageType: payload.type,
    lastMessagePreview:
      payload.type === 'voice' ? 'Sprachnachricht' : textContent.slice(0, 100),
    lastMessageAtMs: nowMs,
    expiresAtMs,
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  if (convExists) {
    batch.update(convRef, {
      participantProfiles: convPayload.participantProfiles,
      lastMessageType: convPayload.lastMessageType,
      lastMessagePreview: convPayload.lastMessagePreview,
      lastMessageAtMs: convPayload.lastMessageAtMs,
      expiresAtMs: convPayload.expiresAtMs,
      updatedAt: convPayload.updatedAt,
    });
  } else {
    batch.set(convRef, convPayload);
  }

  batch.set(msgRef, {
    senderId: sender.uid,
    receiverId: partner.uid,
    senderUsername: sender.username,
    senderPhone: sender.phoneNumber,
    type: payload.type,
    textContent,
    audioData,
    durationSec,
    createdAtMs: nowMs,
    expiresAtMs,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${convId}/messages/${msgId}`);
  }
}

export async function purgeExpiredMessagesInConv(convId: string, expiredMessages: ChatMessage[]): Promise<void> {
  if (expiredMessages.length === 0) return;
  const batch = writeBatch(db);
  for (const m of expiredMessages.slice(0, 20)) {
    batch.delete(doc(db, 'conversations', convId, 'messages', m.id));
  }
  try {
    await batch.commit();
  } catch {
    // Non-critical background cleanup
  }
}

export async function seedStarterAppsForAdmin(adminUid: string): Promise<void> {
  const makeIcon = (bgTop: string, bgBottom: string, symbol: string) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${bgTop}"/><stop offset="100%" stop-color="${bgBottom}"/></linearGradient></defs><rect width="120" height="120" rx="28" fill="url(#g)"/>${symbol}</svg>`;
    return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
  };

  const calcHtml = `<!doctype html><html lang="de"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,sans-serif;user-select:none}body{margin:0;min-height:100vh;background:#0b0c10;color:#fff;display:flex;align-items:center;justify-content:center;padding:20px}.calc{width:100%;max-width:340px;background:#16181f;border-radius:32px;padding:20px}.disp{text-align:right;font-size:48px;font-weight:300;padding:18px 10px 14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}button{height:64px;border-radius:999px;border:0;font-size:22px;font-weight:500;cursor:pointer;background:#2c2f3a;color:#fff}.fn{background:#a5a8b3;color:#111}.op{background:#ff9f0a;color:#fff}.zero{grid-column:span 2;text-align:left;padding-left:26px}</style></head><body><div class="calc"><div id="d" class="disp">0</div><div class="grid"><button class="fn" onclick="ac()">AC</button><button class="fn" onclick="neg()">+/-</button><button class="fn" onclick="pct()">%</button><button class="op" onclick="op('/')">÷</button><button onclick="num('7')">7</button><button onclick="num('8')">8</button><button onclick="num('9')">9</button><button class="op" onclick="op('*')">×</button><button onclick="num('4')">4</button><button onclick="num('5')">5</button><button onclick="num('6')">6</button><button class="op" onclick="op('-')">−</button><button onclick="num('1')">1</button><button onclick="num('2')">2</button><button onclick="num('3')">3</button><button class="op" onclick="op('+')">+</button><button class="zero" onclick="num('0')">0</button><button onclick="dot()">,</button><button class="op" onclick="eq()">=</button></div></div><script>let cur='0',prev=null,opr=null,reset=false;const d=document.getElementById('d');const show=()=>d.textContent=cur.replace('.',',');function num(n){if(reset){cur=n;reset=false}else{cur=cur==='0'?n:cur+n}show()}function dot(){if(reset){cur='0.';reset=false}else if(!cur.includes('.'))cur+='.';show()}function ac(){cur='0';prev=null;opr=null;reset=false;show()}function neg(){cur=String(parseFloat(cur)*-1);show()}function pct(){cur=String(parseFloat(cur)/100);show()}function op(o){if(opr&&!reset)eq();prev=parseFloat(cur);opr=o;reset=true}function eq(){if(opr===null||prev===null)return;const c=parseFloat(cur);let r=c;if(opr==='+')r=prev+c;if(opr==='-')r=prev-c;if(opr==='*')r=prev*c;if(opr==='/')r=c===0?0:prev/c;cur=String(Number(r.toFixed(8)));opr=null;prev=null;reset=true;show()}</script></body></html>`;

  const notesHtml = `<!doctype html><html lang="de"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,sans-serif}body{margin:0;min-height:100vh;background:#fbfbfd;color:#1d1d1f;display:flex;flex-direction:column}header{padding:18px 22px;border-bottom:1px solid #e5e5ea;display:flex;align-items:center;justify-content:space-between;background:#fff}h1{margin:0;font-size:20px;font-weight:700}main{flex:1;padding:20px;max-width:720px;width:100%;margin:0 auto;display:flex;flex-direction:column;gap:12px}input{font-size:20px;font-weight:700;border:0;outline:0;background:transparent;color:#1d1d1f;padding:6px 0}textarea{flex:1;min-height:320px;border:0;outline:0;resize:none;background:transparent;font-size:16px;line-height:1.6;color:#333}</style></head><body><header><h1>Notizen</h1><span style="font-size:12px;color:#86868b">Sandbox</span></header><main><input placeholder="Titel..." value="Willkommen bei NexoraOS"/><textarea placeholder="Schreibe los...">Tippe direkt los, um schnelle Notizen zu verfassen.</textarea></main></body></html>`;

  const batch = writeBatch(db);
  batch.set(doc(db, 'storeApps', 'starter-calculator'), {
    name: 'Taschenrechner',
    description: 'Präziser Rechner im klaren System-Design für schnelle Berechnungen im Alltag.',
    iconData: makeIcon(
      '#27272a',
      '#09090b',
      '<rect x="28" y="24" width="64" height="20" rx="6" fill="#52525b"/><circle cx="38" cy="60" r="8" fill="#a1a1aa"/><circle cx="60" cy="60" r="8" fill="#a1a1aa"/><circle cx="82" cy="60" r="8" fill="#f59e0b"/><circle cx="38" cy="84" r="8" fill="#a1a1aa"/><circle cx="60" cy="84" r="8" fill="#a1a1aa"/><circle cx="82" cy="84" r="8" fill="#f59e0b"/>'
    ),
    htmlContent: calcHtml,
    createdBy: adminUid,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'storeApps', 'starter-notes'), {
    name: 'Notizblock',
    description: 'Minimalistischer Schreibblock für Ideen, Checklisten und spontane Gedanken.',
    iconData: makeIcon(
      '#fbbf24',
      '#f59e0b',
      '<rect x="24" y="28" width="72" height="68" rx="14" fill="#ffffff"/><rect x="24" y="28" width="72" height="18" rx="8" fill="#fef3c7"/><line x1="36" y1="60" x2="84" y2="60" stroke="#d4d4d8" stroke-width="5" stroke-linecap="round"/><line x1="36" y1="76" x2="72" y2="76" stroke="#d4d4d8" stroke-width="5" stroke-linecap="round"/>'
    ),
    htmlContent: notesHtml,
    createdBy: adminUid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'storeApps');
  }
}

// Re-export query helpers used by components
export {
  collection,
  limit,
  orderBy,
  query,
  where,
};
export type { InstalledApp };
