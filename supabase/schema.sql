-- NexoraOS 1.0v Supabase Schema & Hardened RPC Functions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.nexora_meta (
  key text PRIMARY KEY,
  value text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.nexora_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  username_lower text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  phone_number text UNIQUE NOT NULL,
  wallpaper text NOT NULL,
  theme_mode text NOT NULL DEFAULT 'light',
  is_setup_complete boolean NOT NULL DEFAULT false,
  created_at bigint NOT NULL,
  os_version text NOT NULL DEFAULT '1.0',
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE public.nexora_users
ADD COLUMN IF NOT EXISTS preferences jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.nexora_users
ADD COLUMN IF NOT EXISTS os_version text NOT NULL DEFAULT '1.0';

CREATE TABLE IF NOT EXISTS public.nexora_system_clock (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  mode text NOT NULL DEFAULT 'realtime' CHECK (mode IN ('realtime', 'custom')),
  base_virtual_ms bigint NOT NULL,
  anchor_real_ms bigint NOT NULL,
  speed double precision NOT NULL DEFAULT 1.0,
  updated_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS public.nexora_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.nexora_users(id) ON DELETE CASCADE,
  is_admin boolean NOT NULL DEFAULT false,
  expires_at bigint NOT NULL,
  created_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS public.nexora_store_apps (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL,
  icon_data text NOT NULL,
  html_content text NOT NULL,
  created_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS public.nexora_installed_apps (
  user_id uuid NOT NULL REFERENCES public.nexora_users(id) ON DELETE CASCADE,
  app_id text NOT NULL REFERENCES public.nexora_store_apps(id) ON DELETE CASCADE,
  installed_at bigint NOT NULL,
  PRIMARY KEY (user_id, app_id)
);

CREATE TABLE IF NOT EXISTS public.nexora_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.nexora_users(id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES public.nexora_users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('text', 'voice')),
  text_content text,
  audio_data text,
  duration_sec double precision,
  deleted_by_sender boolean NOT NULL DEFAULT false,
  deleted_by_receiver boolean NOT NULL DEFAULT false,
  is_read boolean NOT NULL DEFAULT false,
  created_at bigint NOT NULL,
  expires_at bigint NOT NULL
);

ALTER TABLE public.nexora_messages
ADD COLUMN IF NOT EXISTS is_read boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_nexora_messages_expires ON public.nexora_messages(expires_at);
CREATE INDEX IF NOT EXISTS idx_nexora_messages_pair ON public.nexora_messages(sender_id, receiver_id, created_at);
CREATE INDEX IF NOT EXISTS idx_nexora_messages_unread ON public.nexora_messages(receiver_id, is_read) WHERE is_read = false;

-- Lock down direct table access via RLS (all access flows through validated RPCs)
ALTER TABLE public.nexora_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexora_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexora_system_clock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexora_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexora_store_apps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexora_installed_apps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nexora_messages ENABLE ROW LEVEL SECURITY;

INSERT INTO public.nexora_system_clock (id, mode, base_virtual_ms, anchor_real_ms, speed, updated_at)
VALUES (
  1,
  'realtime',
  (extract(epoch from now()) * 1000)::bigint,
  (extract(epoch from now()) * 1000)::bigint,
  1.0,
  (extract(epoch from now()) * 1000)::bigint
)
ON CONFLICT (id) DO NOTHING;

-- Seed initial starter HTML apps once
INSERT INTO public.nexora_store_apps (id, name, description, icon_data, html_content, created_at)
VALUES
(
  'starter-calculator',
  'Taschenrechner',
  'Präziser Rechner im klaren System-Design für schnelle Berechnungen im Alltag.',
  'data:image/svg+xml;base64,' || encode(convert_to('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#27272a"/><stop offset="100%" stop-color="#09090b"/></linearGradient></defs><rect width="120" height="120" rx="28" fill="url(#g)"/><rect x="28" y="24" width="64" height="20" rx="6" fill="#52525b"/><circle cx="38" cy="60" r="8" fill="#a1a1aa"/><circle cx="60" cy="60" r="8" fill="#a1a1aa"/><circle cx="82" cy="60" r="8" fill="#f59e0b"/><circle cx="38" cy="84" r="8" fill="#a1a1aa"/><circle cx="60" cy="84" r="8" fill="#a1a1aa"/><circle cx="82" cy="84" r="8" fill="#f59e0b"/></svg>', 'UTF8'), 'base64'),
  '<!doctype html><html lang="de"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,sans-serif;user-select:none}body{margin:0;min-height:100vh;background:#0b0c10;color:#fff;display:flex;align-items:center;justify-content:center;padding:20px}.calc{width:100%;max-width:340px;background:#16181f;border-radius:32px;padding:20px}.disp{text-align:right;font-size:48px;font-weight:300;padding:18px 10px 14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}button{height:64px;border-radius:999px;border:0;font-size:22px;font-weight:500;cursor:pointer;background:#2c2f3a;color:#fff}.fn{background:#a5a8b3;color:#111}.op{background:#ff9f0a;color:#fff}.zero{grid-column:span 2;text-align:left;padding-left:26px}</style></head><body><div class="calc"><div id="d" class="disp">0</div><div class="grid"><button class="fn" onclick="ac()">AC</button><button class="fn" onclick="neg()">+/-</button><button class="fn" onclick="pct()">%</button><button class="op" onclick="op(''/'')">÷</button><button onclick="num(''7'')">7</button><button onclick="num(''8'')">8</button><button onclick="num(''9'')">9</button><button class="op" onclick="op(''*'')">×</button><button onclick="num(''4'')">4</button><button onclick="num(''5'')">5</button><button onclick="num(''6'')">6</button><button class="op" onclick="op(''-'')">−</button><button onclick="num(''1'')">1</button><button onclick="num(''2'')">2</button><button onclick="num(''3'')">3</button><button class="op" onclick="op(''+'')">+</button><button class="zero" onclick="num(''0'')">0</button><button onclick="dot()">,</button><button class="op" onclick="eq()">=</button></div></div><script>let cur=''0'',prev=null,opr=null,reset=false;const d=document.getElementById(''d'');const show=()=>d.textContent=cur.replace(''.'','','');function num(n){if(reset){cur=n;reset=false}else{cur=cur===''0''?n:cur+n}show()}function dot(){if(reset){cur=''0.'';reset=false}else if(!cur.includes(''.''))cur+=''.'';show()}function ac(){cur=''0'';prev=null;opr=null;reset=false;show()}function neg(){cur=String(parseFloat(cur)*-1);show()}function pct(){cur=String(parseFloat(cur)/100);show()}function op(o){if(opr&&!reset)eq();prev=parseFloat(cur);opr=o;reset=true}function eq(){if(opr===null||prev===null)return;const c=parseFloat(cur);let r=c;if(opr===''+'')r=prev+c;if(opr===''-'')r=prev-c;if(opr===''*'')r=prev*c;if(opr===''/'')r=c===0?0:prev/c;cur=String(Number(r.toFixed(8)));opr=null;prev=null;reset=true;show()}</script></body></html>',
  (extract(epoch from now()) * 1000)::bigint - 1000
),
(
  'starter-notes',
  'Notizblock',
  'Minimalistischer Schreibblock für Ideen, Checklisten und spontane Gedanken.',
  'data:image/svg+xml;base64,' || encode(convert_to('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient></defs><rect width="120" height="120" rx="28" fill="url(#g)"/><rect x="24" y="28" width="72" height="68" rx="14" fill="#ffffff"/><rect x="24" y="28" width="72" height="18" rx="8" fill="#fef3c7"/><line x1="36" y1="60" x2="84" y2="60" stroke="#d4d4d8" stroke-width="5" stroke-linecap="round"/><line x1="36" y1="76" x2="72" y2="76" stroke="#d4d4d8" stroke-width="5" stroke-linecap="round"/></svg>', 'UTF8'), 'base64'),
  '<!doctype html><html lang="de"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,sans-serif}body{margin:0;min-height:100vh;background:#fbfbfd;color:#1d1d1f;display:flex;flex-direction:column}header{padding:18px 22px;border-bottom:1px solid #e5e5ea;display:flex;align-items:center;justify-content:space-between;background:#fff}h1{margin:0;font-size:20px;font-weight:700}main{flex:1;padding:20px;max-width:720px;width:100%;margin:0 auto;display:flex;flex-direction:column;gap:12px}input{font-size:20px;font-weight:700;border:0;outline:0;background:transparent;color:#1d1d1f;padding:6px 0}textarea{flex:1;min-height:320px;border:0;outline:0;resize:none;background:transparent;font-size:16px;line-height:1.6;color:#333}</style></head><body><header><h1>Notizen</h1><span style="font-size:12px;color:#86868b">Sandbox</span></header><main><input placeholder="Titel..." value="Willkommen bei NexoraOS"/><textarea placeholder="Schreibe los...">Tippe direkt los, um schnelle Notizen zu verfassen.</textarea></main></body></html>',
  (extract(epoch from now()) * 1000)::bigint
),
(
  'starter-tiktok',
  'TikTok',
  'Kurze Clips, Musik-Beats, Likes & Kommentare direkt in der Mini-App ansehen – ohne Weiterleitung.',
  'data:image/svg+xml;base64,' || encode(convert_to('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="28" fill="#09090b"/><path d="M68 26v47a16 16 0 1 1-14-15.9v11a5.5 5.5 0 1 0 3.5 5.1V26h10.5c2 10 9.5 17 19.5 18.2v10.6c-7.5-.4-14.2-3.2-19.5-7.8Z" fill="#25f4ee" transform="translate(-3,-2)"/><path d="M68 26v47a16 16 0 1 1-14-15.9v11a5.5 5.5 0 1 0 3.5 5.1V26h10.5c2 10 9.5 17 19.5 18.2v10.6c-7.5-.4-14.2-3.2-19.5-7.8Z" fill="#fe2c55" transform="translate(3,2)"/><path d="M68 26v47a16 16 0 1 1-14-15.9v11a5.5 5.5 0 1 0 3.5 5.1V26h10.5c2 10 9.5 17 19.5 18.2v10.6c-7.5-.4-14.2-3.2-19.5-7.8Z" fill="#ffffff"/></svg>', 'UTF8'), 'base64'),
  $tiktok$<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<title>TikTok Mini</title>
<style>
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
html,body{height:100%;width:100%;background:#000;color:#fff;overflow:hidden;user-select:none}
.app{position:relative;height:100%;width:100%;display:flex;flex-direction:column;background:#000}
.topbar{position:absolute;top:0;left:0;right:0;z-index:20;display:flex;align-items:center;justify-content:center;gap:18px;padding:12px 14px;background:linear-gradient(180deg,rgba(0,0,0,.68),transparent)}
.tab{background:none;border:0;color:rgba(255,255,255,.65);font-size:14px;font-weight:600;cursor:pointer;padding:4px 2px;position:relative}
.tab.active{color:#fff}
.tab.active::after{content:"";position:absolute;left:20%;right:20%;bottom:-3px;height:2.5px;border-radius:2px;background:#fff}
.mute-btn{position:absolute;right:12px;top:10px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.2);color:#fff;border-radius:999px;padding:5px 10px;font-size:11px;font-weight:600;cursor:pointer;backdrop-filter:blur(8px)}
.feed{flex:1;height:100%;overflow-y:scroll;scroll-snap-type:y mandatory;scrollbar-width:none}
.feed::-webkit-scrollbar{display:none}
.slide{position:relative;height:100%;width:100%;scroll-snap-align:start;scroll-snap-stop:always;overflow:hidden;background:#09090b}
canvas.bg{position:absolute;inset:0;width:100%;height:100%;display:block}
.vignette{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.22) 0%,transparent 28%,transparent 58%,rgba(0,0,0,.8) 100%);pointer-events:none}
.pause-badge{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%) scale(.9);width:64px;height:64px;border-radius:50%;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;opacity:0;pointer-events:none;transition:opacity .15s,transform .15s;font-size:24px}
.slide.paused .pause-badge{opacity:1;transform:translate(-50%,-50%) scale(1)}
.heart-pop{position:absolute;font-size:66px;pointer-events:none;animation:pop .7s ease-out forwards;filter:drop-shadow(0 6px 18px rgba(254,44,85,.5))}
@keyframes pop{0%{transform:translate(-50%,-50%) scale(.3) rotate(-12deg);opacity:1}60%{transform:translate(-50%,-75%) scale(1.15) rotate(6deg);opacity:1}100%{transform:translate(-50%,-115%) scale(1.3);opacity:0}}
.actions{position:absolute;right:10px;bottom:76px;z-index:15;display:flex;flex-direction:column;align-items:center;gap:14px}
.avatar-wrap{position:relative;margin-bottom:4px}
.avatar{width:44px;height:44px;border-radius:50%;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px}
.follow-badge{position:absolute;left:50%;bottom:-7px;transform:translateX(-50%);width:18px;height:18px;border-radius:50%;background:#fe2c55;color:#fff;border:0;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;cursor:pointer}
.follow-badge.done{background:#22c55e}
.act-btn{background:none;border:0;color:#fff;display:flex;flex-direction:column;align-items:center;gap:3px;cursor:pointer;font-size:11px;font-weight:600;text-shadow:0 1px 3px rgba(0,0,0,.7)}
.act-ico{width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,.12);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;font-size:19px;transition:transform .15s}
.act-btn:active .act-ico{transform:scale(.88)}
.act-btn.liked .act-ico{color:#fe2c55}
.act-btn.saved .act-ico{color:#facc15}
.disc{width:38px;height:38px;border-radius:50%;background:radial-gradient(circle,#3f3f46 28%,#18181b 30%,#27272a 70%,#09090b 100%);border:2px solid rgba(255,255,255,.28);display:flex;align-items:center;justify-content:center;font-size:12px;animation:spin 4s linear infinite}
.slide.paused .disc{animation-play-state:paused}
@keyframes spin{to{transform:rotate(360deg)}}
.meta{position:absolute;left:12px;right:72px;bottom:70px;z-index:15;display:flex;flex-direction:column;gap:6px}
.author{font-size:14px;font-weight:700;display:flex;align-items:center;gap:6px}
.verified{background:#25f4ee;color:#000;border-radius:50%;width:14px;height:14px;font-size:9px;display:inline-flex;align-items:center;justify-content:center;font-weight:900}
.caption{font-size:13px;line-height:1.35;color:rgba(255,255,255,.94)}
.sound{font-size:11px;color:rgba(255,255,255,.8);display:flex;align-items:center;gap:6px}
.progress{position:absolute;left:0;right:0;bottom:54px;height:2.5px;background:rgba(255,255,255,.22);z-index:16}
.progress-fill{height:100%;width:0%;background:#fff}
.bottomnav{position:absolute;left:0;right:0;bottom:0;height:54px;z-index:20;background:rgba(9,9,11,.94);border-top:1px solid rgba(255,255,255,.1);display:flex;align-items:center;justify-content:space-around;padding:0 6px}
.nav-item{background:none;border:0;color:rgba(255,255,255,.65);font-size:10px;font-weight:600;display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer;padding:4px 8px}
.nav-item.active{color:#fff}
.create-pill{width:42px;height:28px;border-radius:9px;background:#fff;color:#000;font-size:20px;font-weight:800;border:0;cursor:pointer;box-shadow:-3px 0 0 #25f4ee,3px 0 0 #fe2c55;display:flex;align-items:center;justify-content:center}
.drawer{position:absolute;left:0;right:0;bottom:0;max-height:72%;background:#18181b;border-top-left-radius:20px;border-top-right-radius:20px;z-index:40;display:none;flex-direction:column;box-shadow:0 -10px 30px rgba(0,0,0,.7)}
.drawer.open{display:flex}
.drawer-head{padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.1);display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:700}
.drawer-body{flex:1;overflow-y:auto;padding:12px 16px;display:flex;flex-direction:column;gap:10px}
.comment{font-size:12px;line-height:1.4;background:rgba(255,255,255,.06);padding:8px 10px;border-radius:12px}
.comment b{color:#a1a1aa;display:block;font-size:11px;margin-bottom:2px}
.drawer-form{display:flex;gap:8px;padding:10px 12px;border-top:1px solid rgba(255,255,255,.1);background:#09090b}
.drawer-form input{flex:1;height:36px;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:#18181b;color:#fff;padding:0 14px;font-size:12px;outline:none}
.drawer-form button{height:36px;padding:0 14px;border-radius:999px;border:0;background:#fe2c55;color:#fff;font-size:12px;font-weight:700;cursor:pointer}
.toast{position:absolute;top:56px;left:50%;transform:translateX(-50%);z-index:50;background:rgba(24,24,27,.95);border:1px solid rgba(255,255,255,.18);padding:7px 14px;border-radius:999px;font-size:11px;font-weight:600;opacity:0;pointer-events:none;transition:opacity .2s}
.toast.show{opacity:1}
.modal{position:absolute;inset:0;z-index:45;background:rgba(0,0,0,.82);backdrop-filter:blur(10px);display:none;align-items:center;justify-content:center;padding:18px}
.modal.open{display:flex}
.modal-card{width:100%;max-width:320px;background:#18181b;border:1px solid rgba(255,255,255,.15);border-radius:20px;padding:18px;display:flex;flex-direction:column;gap:12px}
.modal-card h3{font-size:16px;font-weight:700}
.modal-card input,.modal-card select{height:38px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:#09090b;color:#fff;padding:0 12px;font-size:13px}
.modal-actions{display:flex;gap:8px;justify-content:flex-end}
.btn-sec{height:36px;padding:0 12px;border-radius:10px;border:0;background:#27272a;color:#fff;font-size:12px;font-weight:600;cursor:pointer}
.btn-pri{height:36px;padding:0 14px;border-radius:10px;border:0;background:#fe2c55;color:#fff;font-size:12px;font-weight:700;cursor:pointer}
</style>
</head>
<body>
<div class="app">
  <div class="topbar">
    <button class="tab" id="tabFollowing">Folge ich</button>
    <button class="tab active" id="tabForYou">Für dich</button>
    <button class="mute-btn" id="muteBtn">Ton: Aus</button>
  </div>
  <div class="toast" id="toast"></div>
  <div class="feed" id="feed"></div>
  <div class="bottomnav">
    <button class="nav-item active" id="navHome"><span>Start</span></button>
    <button class="nav-item" id="navTrend"><span>Trends</span></button>
    <button class="create-pill" id="navCreate" title="Clip erstellen">+</button>
    <button class="nav-item" id="navSaved"><span>Gespeichert</span></button>
    <button class="nav-item" id="navProfile"><span>Profil</span></button>
  </div>

  <div class="drawer" id="drawer">
    <div class="drawer-head">
      <span id="drawerTitle">Kommentare</span>
      <button class="btn-sec" id="closeDrawer">Schließen</button>
    </div>
    <div class="drawer-body" id="drawerBody"></div>
    <form class="drawer-form" id="commentForm">
      <input id="commentInput" maxlength="140" placeholder="Kommentar hinzufügen..." required/>
      <button type="submit">Senden</button>
    </form>
  </div>

  <div class="modal" id="createModal">
    <form class="modal-card" id="createForm">
      <h3>Neuen Mini-Clip posten</h3>
      <input id="newCaption" maxlength="90" placeholder="Beschreibung / Hashtags..." required/>
      <select id="newTheme">
        <option value="neon">Neon Beat Visualizer</option>
        <option value="galaxy">Galaxy Warp</option>
        <option value="waves">Ocean Sunset Waves</option>
        <option value="matrix">Cyber Matrix Rain</option>
      </select>
      <div class="modal-actions">
        <button type="button" class="btn-sec" id="cancelCreate">Abbrechen</button>
        <button type="submit" class="btn-pri">Veröffentlichen</button>
      </div>
    </form>
  </div>
</div>

<script>
const clips = [
  {id:"c1",author:"@nexora.beats",verified:true,avatarBg:"linear-gradient(135deg,#ec4899,#8b5cf6)",caption:"Mitternachts-Synth auf NexoraOS 1.0v #music #neon #fyp",sound:"Originalton - Nexora Beats",likes:18420,comments:[{u:"@lara.m",t:"Klingt mega sauber!"},{u:"@tim_07",t:"Der Beat ballert"}],theme:"neon",bpm:118,followed:false,liked:false,saved:false},
  {id:"c2",author:"@astro.pixel",verified:true,avatarBg:"linear-gradient(135deg,#0ea5e9,#1d4ed8)",caption:"Warp-Sprung durch 10.000 Sterne in Echtzeit #galaxy #space",sound:"Deep Orbit Lo-Fi",likes:9310,comments:[{u:"@max",t:"So entspannend zum Zusehen"}],theme:"galaxy",bpm:92,followed:true,liked:false,saved:false},
  {id:"c3",author:"@summer.vibes",verified:false,avatarBg:"linear-gradient(135deg,#f59e0b,#ef4444)",caption:"Sonnenuntergang & Lo-Fi Wellen direkt im OS #chill #waves",sound:"Sunset Tape 84",likes:6412,comments:[{u:"@nina",t:"Perfekt für den Abend"}],theme:"waves",bpm:86,followed:false,liked:false,saved:false},
  {id:"c4",author:"@cyber.luca",verified:true,avatarBg:"linear-gradient(135deg,#10b981,#047857)",caption:"Digitaler Regen im Terminal Style #coding #cyber",sound:"Matrix Pulse 128",likes:14290,comments:[{u:"@dev_alex",t:"Clean gemacht!"}],theme:"matrix",bpm:126,followed:true,liked:false,saved:false},
  {id:"c5",author:"@retro.arcade",verified:false,avatarBg:"linear-gradient(135deg,#6366f1,#ec4899)",caption:"80s Laser Grid Fahrt ins Wochenende #synthwave #retro",sound:"Turbo Outrun Mix",likes:11050,comments:[{u:"@jonas",t:"Pure Nostalgie"}],theme:"grid",bpm:112,followed:false,liked:false,saved:false}
];

let filterMode="foryou";
let activeIndex=0;
let muted=true;
let audioCtx=null;
let openCommentsId=null;
const feed=document.getElementById("feed");
const toastEl=document.getElementById("toast");

function showToast(txt){
  toastEl.textContent=txt;
  toastEl.classList.add("show");
  clearTimeout(toastEl._t);
  toastEl._t=setTimeout(()=>toastEl.classList.remove("show"),1800);
}
function fmtCount(n){
  if(n>=1000)return (n/1000).toFixed(1).replace(".0","")+"K";
  return String(n);
}
function playBeep(freq,dur){
  if(muted)return;
  try{
    if(!audioCtx)audioCtx=new (window.AudioContext||window.webkitAudioContext)();
    const o=audioCtx.createOscillator();
    const g=audioCtx.createGain();
    o.type="triangle";
    o.frequency.value=freq;
    g.gain.setValueAtTime(0.06,audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001,audioCtx.currentTime+dur);
    o.connect(g);g.connect(audioCtx.destination);
    o.start();o.stop(audioCtx.currentTime+dur);
  }catch{}
}
function visibleClips(){
  if(filterMode==="following")return clips.filter(c=>c.followed);
  if(filterMode==="saved")return clips.filter(c=>c.saved);
  if(filterMode==="trends")return [...clips].sort((a,b)=>b.likes-a.likes);
  return clips;
}
function renderFeed(){
  const list=visibleClips();
  feed.innerHTML="";
  if(list.length===0){
    feed.innerHTML='<div style="height:100%;display:flex;align-items:center;justify-content:center;padding:30px;text-align:center;color:#a1a1aa;font-size:13px">Noch keine Clips in dieser Ansicht.</div>';
    return;
  }
  list.forEach((c,idx)=>{
    const slide=document.createElement("div");
    slide.className="slide";
    slide.dataset.idx=idx;
    slide.innerHTML=`
      <canvas class="bg"></canvas>
      <div class="vignette"></div>
      <div class="pause-badge">▶</div>
      <div class="actions">
        <div class="avatar-wrap">
          <div class="avatar" style="background:${c.avatarBg}">${c.author.slice(1,3).toUpperCase()}</div>
          <button class="follow-badge ${c.followed?"done":""}">${c.followed?"✓":"+"}</button>
        </div>
        <button class="act-btn ${c.liked?"liked":""}" data-act="like">
          <div class="act-ico">♥</div><span>${fmtCount(c.likes)}</span>
        </button>
        <button class="act-btn" data-act="comment">
          <div class="act-ico">💬</div><span>${c.comments.length}</span>
        </button>
        <button class="act-btn ${c.saved?"saved":""}" data-act="save">
          <div class="act-ico">★</div><span>Merken</span>
        </button>
        <button class="act-btn" data-act="share">
          <div class="act-ico">↗</div><span>Teilen</span>
        </button>
        <div class="disc">♫</div>
      </div>
      <div class="meta">
        <div class="author">${c.author} ${c.verified?'<span class="verified">✓</span>':''}</div>
        <div class="caption">${c.caption}</div>
        <div class="sound">♫ ${c.sound}</div>
      </div>
      <div class="progress"><div class="progress-fill"></div></div>
    `;
    let lastTap=0;
    slide.addEventListener("click",(ev)=>{
      if(ev.target.closest("button"))return;
      const now=Date.now();
      if(now-lastTap<270){
        if(!c.liked){c.liked=true;c.likes++;renderFeedKeepScroll();}
        const h=document.createElement("div");
        h.className="heart-pop";h.textContent="♥";
        h.style.left=ev.clientX+"px";h.style.top=ev.clientY+"px";
        slide.appendChild(h);setTimeout(()=>h.remove(),720);
      }else{
        slide.classList.toggle("paused");
      }
      lastTap=now;
    });
    slide.querySelector(".follow-badge").onclick=()=>{
      c.followed=!c.followed;
      showToast(c.followed?`${c.author} gefolgt`:`Entfolgt`);
      renderFeedKeepScroll();
    };
    slide.querySelector('[data-act="like"]').onclick=()=>{
      c.liked=!c.liked;c.likes+=c.liked?1:-1;renderFeedKeepScroll();
    };
    slide.querySelector('[data-act="comment"]').onclick=()=>openDrawer(c.id);
    slide.querySelector('[data-act="save"]').onclick=()=>{
      c.saved=!c.saved;showToast(c.saved?"Gespeichert":"Entfernt");renderFeedKeepScroll();
    };
    slide.querySelector('[data-act="share"]').onclick=()=>showToast("Interner NexoraOS-Link kopiert");
    feed.appendChild(slide);
  });
}
function renderFeedKeepScroll(){const y=feed.scrollTop;renderFeed();feed.scrollTop=y;}
function openDrawer(clipId){
  openCommentsId=clipId;
  const c=clips.find(x=>x.id===clipId);
  if(!c)return;
  document.getElementById("drawerTitle").textContent=`${c.comments.length} Kommentare`;
  document.getElementById("drawerBody").innerHTML=c.comments.map(m=>`<div class="comment"><b>${m.u}</b>${m.t}</div>`).join("");
  document.getElementById("drawer").classList.add("open");
}
document.getElementById("closeDrawer").onclick=()=>document.getElementById("drawer").classList.remove("open");
document.getElementById("commentForm").onsubmit=(e)=>{
  e.preventDefault();
  const inp=document.getElementById("commentInput");
  const txt=inp.value.trim();
  if(!txt||!openCommentsId)return;
  const c=clips.find(x=>x.id===openCommentsId);
  if(c){c.comments.push({u:"@du",t:txt});inp.value="";openDrawer(c.id);renderFeedKeepScroll();}
};
document.getElementById("muteBtn").onclick=(e)=>{muted=!muted;e.target.textContent=muted?"Ton: Aus":"Ton: An";if(!muted)playBeep(440,0.12);};
document.getElementById("tabFollowing").onclick=(e)=>{filterMode="following";setTab(e.target);renderFeed();};
document.getElementById("tabForYou").onclick=(e)=>{filterMode="foryou";setTab(e.target);renderFeed();};
function setTab(el){document.querySelectorAll(".tab").forEach(b=>b.classList.remove("active"));el.classList.add("active");}
document.getElementById("navHome").onclick=()=>{filterMode="foryou";setTab(document.getElementById("tabForYou"));renderFeed();};
document.getElementById("navTrend").onclick=()=>{filterMode="trends";renderFeed();};
document.getElementById("navSaved").onclick=()=>{filterMode="saved";renderFeed();};
document.getElementById("navProfile").onclick=()=>showToast("Lokal angemeldet in NexoraOS");
document.getElementById("navCreate").onclick=()=>document.getElementById("createModal").classList.add("open");
document.getElementById("cancelCreate").onclick=()=>document.getElementById("createModal").classList.remove("open");
document.getElementById("createForm").onsubmit=(e)=>{
  e.preventDefault();
  const cap=document.getElementById("newCaption").value.trim();
  const th=document.getElementById("newTheme").value;
  if(!cap)return;
  clips.unshift({id:"c"+Date.now(),author:"@du.creator",verified:true,avatarBg:"linear-gradient(135deg,#38bdf8,#6366f1)",caption:cap,sound:"Dein eigener Nexora Beat",likes:1,comments:[],theme:th,bpm:110,followed:true,liked:false,saved:false});
  document.getElementById("newCaption").value="";
  document.getElementById("createModal").classList.remove("open");
  filterMode="foryou";
  renderFeed();
  feed.scrollTop=0;
  showToast("Clip im Feed veröffentlicht!");
};
let t=0;
function loop(){
  t+=0.028;
  const slides=document.querySelectorAll(".slide");
  const list=visibleClips();
  slides.forEach((s,i)=>{
    const c=list[i];
    if(!c)return;
    const rect=s.getBoundingClientRect();
    if(Math.abs(rect.top)<window.innerHeight*0.5)activeIndex=i;
    if(s.classList.contains("paused"))return;
    const canvas=s.querySelector("canvas.bg");
    if(!canvas)return;
    if(canvas.width!==s.clientWidth||canvas.height!==s.clientHeight){
      canvas.width=s.clientWidth||320;canvas.height=s.clientHeight||560;
    }
    const ctx=canvas.getContext("2d");
    const w=canvas.width,h=canvas.height;
    const fill=s.querySelector(".progress-fill");
    if(fill)fill.style.width=(((t*12)%100))+"%";
    if(c.theme==="neon"){
      const g=ctx.createLinearGradient(0,0,w,h);
      g.addColorStop(0,"#1e1b4b");g.addColorStop(1,"#701a75");
      ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
      for(let k=0;k<18;k++){
        const bh=40+Math.abs(Math.sin(t*2.4+k*0.45))*160;
        ctx.fillStyle=k%2===0?"rgba(37,244,238,.75)":"rgba(254,44,85,.78)";
        ctx.fillRect((w/18)*k+3,h*0.52-bh/2,(w/18)-6,bh);
      }
    }else if(c.theme==="galaxy"){
      ctx.fillStyle="rgba(5,8,22,0.35)";ctx.fillRect(0,0,w,h);
      for(let k=0;k<48;k++){
        const ang=k*2.4+t*0.5;
        const r=((k*17+t*80)%220);
        ctx.fillStyle=k%3===0?"#38bdf8":"#f0abfc";
        ctx.beginPath();ctx.arc(w/2+Math.cos(ang)*r,h/2+Math.sin(ang)*r,1.5+(r/90),0,Math.PI*2);ctx.fill();
      }
    }else if(c.theme==="waves"){
      const g=ctx.createLinearGradient(0,0,0,h);
      g.addColorStop(0,"#fb923c");g.addColorStop(0.5,"#be185d");g.addColorStop(1,"#1e1b4b");
      ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
      ctx.fillStyle="rgba(255,255,255,.15)";
      ctx.beginPath();ctx.arc(w/2,h*0.36,54,0,Math.PI*2);ctx.fill();
      for(let layer=0;layer<3;layer++){
        ctx.beginPath();ctx.moveTo(0,h);
        for(let x=0;x<=w;x+=12){
          ctx.lineTo(x,h*0.56+layer*38+Math.sin(x*0.025+t*(1.4+layer*0.4))*18);
        }
        ctx.lineTo(w,h);ctx.fillStyle=`rgba(15,23,42,${0.25+layer*0.2})`;ctx.fill();
      }
    }else if(c.theme==="matrix"){
      ctx.fillStyle="rgba(2,12,8,0.28)";ctx.fillRect(0,0,w,h);
      ctx.fillStyle="#34d399";ctx.font="bold 15px monospace";
      for(let col=0;col<w/18;col++){
        const y=((col*53+t*140)%h);
        ctx.fillText(String.fromCharCode(48+((col+Math.floor(t*10))%42)),col*18,y);
      }
    }else{
      const g=ctx.createLinearGradient(0,0,0,h);
      g.addColorStop(0,"#09090b");g.addColorStop(0.5,"#3b0764");g.addColorStop(1,"#09090b");
      ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
      ctx.strokeStyle="rgba(236,72,153,.6)";ctx.lineWidth=1.5;
      for(let row=0;row<10;row++){
        const y=h*0.5+((row*26+t*60)%260);
        ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();
      }
    }
  });
  requestAnimationFrame(loop);
}
setInterval(()=>{
  const list=visibleClips();
  const c=list[activeIndex];
  const cur=document.querySelectorAll(".slide")[activeIndex];
  if(c&&cur&&!cur.classList.contains("paused"))playBeep(220+((Math.floor(t*4)%4)*55),0.09);
},480);
renderFeed();
requestAnimationFrame(loop);
</script>
</body>
</html>$tiktok$,
  (extract(epoch from now()) * 1000)::bigint + 1000
),
(
  'starter-draw',
  'Zeichnen Studio',
  'Schnelle Skizzen & bunte Notizen mit Touch & Maus direkt auf der Leinwand zeichnen.',
  'data:image/svg+xml;base64,' || encode(convert_to('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ec4899"/><stop offset="100%" stop-color="#8b5cf6"/></linearGradient></defs><rect width="120" height="120" rx="28" fill="url(#g)"/><path d="M32 82 L42 54 L76 22 L94 40 L60 74 Z" fill="#ffffff"/><path d="M28 90 L44 84 L34 74 Z" fill="#fde047"/></svg>', 'UTF8'), 'base64'),
  $draw$<!doctype html><html lang="de"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>*{box-sizing:border-box;font-family:-apple-system,sans-serif}body{margin:0;height:100vh;display:flex;flex-direction:column;background:#0f172a;color:#fff}header{padding:10px 14px;display:flex;align-items:center;gap:8px;background:#1e293b;border-bottom:1px solid #334155;flex-wrap:wrap}button{border:0;border-radius:10px;padding:7px 12px;font-size:12px;font-weight:600;cursor:pointer;background:#334155;color:#fff}.dot{width:24px;height:24px;border-radius:50%;border:2px solid #fff;padding:0}canvas{flex:1;width:100%;background:#fff;touch-action:none;cursor:crosshair}</style></head><body><header><button class="dot" style="background:#0f172a" onclick="col='#0f172a'"></button><button class="dot" style="background:#ef4444" onclick="col='#ef4444'"></button><button class="dot" style="background:#0ea5e9" onclick="col='#0ea5e9'"></button><button class="dot" style="background:#22c55e" onclick="col='#22c55e'"></button><button class="dot" style="background:#f59e0b" onclick="col='#f59e0b'"></button><button onclick="sz=sz===4?10:4">Stift</button><button onclick="ctx.clearRect(0,0,c.width,c.height)">Leeren</button></header><canvas id="c"></canvas><script>const c=document.getElementById('c'),ctx=c.getContext('2d');let col='#0f172a',sz=4,down=false;function fit(){c.width=c.clientWidth;c.height=c.clientHeight}fit();window.onresize=fit;function pos(e){const r=c.getBoundingClientRect(),p=e.touches?e.touches[0]:e;return{x:p.clientX-r.left,y:p.clientY-r.top}}function start(e){down=true;const p=pos(e);ctx.beginPath();ctx.moveTo(p.x,p.y)}function move(e){if(!down)return;e.preventDefault();const p=pos(e);ctx.lineWidth=sz;ctx.lineCap='round';ctx.strokeStyle=col;ctx.lineTo(p.x,p.y);ctx.stroke()}function end(){down=false}c.onmousedown=start;c.onmousemove=move;window.onmouseup=end;c.ontouchstart=start;c.ontouchmove=move;c.ontouchend=end;</script></body></html>$draw$,
  (extract(epoch from now()) * 1000)::bigint + 2000
)
ON CONFLICT (id) DO NOTHING;

-- Helper: Health check
CREATE OR REPLACE FUNCTION public.nexora_health()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT true;
$$;

-- Helper: Format user JSON
CREATE OR REPLACE FUNCTION public._nexora_map_user(u public.nexora_users)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT jsonb_build_object(
    'id', u.id::text,
    'username', u.username,
    'phoneNumber', u.phone_number,
    'wallpaper', u.wallpaper,
    'themeMode', u.theme_mode,
    'isSetupComplete', u.is_setup_complete,
    'createdAt', u.created_at,
    'osVersion', COALESCE(u.os_version, '1.0'),
    'preferences', COALESCE(u.preferences, '{}'::jsonb)
  );
$$;

-- Helper: Resolve active session
CREATE OR REPLACE FUNCTION public._nexora_get_active_session(p_token_hash text, p_now bigint)
RETURNS TABLE(user_id uuid, is_admin boolean)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT s.user_id, s.is_admin
  FROM public.nexora_sessions s
  WHERE s.token_hash = p_token_hash AND s.expires_at > p_now
  LIMIT 1;
$$;

-- Cleanup expired messages & sessions
CREATE OR REPLACE FUNCTION public.nexora_cleanup(p_now bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  DELETE FROM public.nexora_messages
  WHERE expires_at <= p_now OR (deleted_by_sender = true AND deleted_by_receiver = true);
  DELETE FROM public.nexora_sessions WHERE expires_at <= p_now;
END;
$$;

-- Register with username + password (no email, no password reset)
CREATE OR REPLACE FUNCTION public.nexora_register(
  p_username text,
  p_password text,
  p_token_hash text,
  p_default_wallpaper text,
  p_now bigint,
  p_session_ttl bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clean text := trim(p_username);
  v_lower text := lower(trim(p_username));
  v_phone text;
  v_user public.nexora_users;
  i int;
BEGIN
  IF char_length(v_clean) < 2 OR char_length(v_clean) > 24 THEN
    RAISE EXCEPTION 'Benutzername muss zwischen 2 und 24 Zeichen lang sein.';
  END IF;
  IF char_length(p_password) < 4 OR char_length(p_password) > 128 THEN
    RAISE EXCEPTION 'Passwort muss mindestens 4 Zeichen lang sein.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.nexora_users WHERE username_lower = v_lower) THEN
    RAISE EXCEPTION 'Dieser Benutzername ist bereits vergeben.';
  END IF;

  FOR i IN 1..50 LOOP
    v_phone := '0' || (100000 + floor(random() * 900000)::int)::text;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.nexora_users WHERE phone_number = v_phone);
    v_phone := NULL;
  END LOOP;

  IF v_phone IS NULL THEN
    RAISE EXCEPTION 'Konnte keine eindeutige Nummer reservieren.';
  END IF;

  INSERT INTO public.nexora_users (
    username, username_lower, password_hash, phone_number, wallpaper, theme_mode, is_setup_complete, os_version, created_at
  ) VALUES (
    v_clean, v_lower, extensions.crypt(p_password, extensions.gen_salt('bf')), v_phone, p_default_wallpaper, 'light', false, '2.0', p_now
  )
  RETURNING * INTO v_user;

  INSERT INTO public.nexora_sessions (token_hash, user_id, is_admin, expires_at, created_at)
  VALUES (p_token_hash, v_user.id, false, p_now + p_session_ttl, p_now);

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user), 'isAdmin', false);
END;
$$;

-- Login with username + password
CREATE OR REPLACE FUNCTION public.nexora_login(
  p_username text,
  p_password text,
  p_token_hash text,
  p_now bigint,
  p_session_ttl bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user public.nexora_users;
BEGIN
  SELECT * INTO v_user
  FROM public.nexora_users
  WHERE username_lower = lower(trim(p_username))
  LIMIT 1;

  IF v_user.id IS NULL OR v_user.password_hash <> extensions.crypt(p_password, v_user.password_hash) THEN
    RAISE EXCEPTION 'Benutzername oder Passwort ist falsch.';
  END IF;

  INSERT INTO public.nexora_sessions (token_hash, user_id, is_admin, expires_at, created_at)
  VALUES (p_token_hash, v_user.id, false, p_now + p_session_ttl, p_now);

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user), 'isAdmin', false);
END;
$$;

-- Get session
CREATE OR REPLACE FUNCTION public.nexora_get_session(p_token_hash text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess record;
  v_user public.nexora_users;
BEGIN
  SELECT s.user_id, s.is_admin INTO v_sess
  FROM public.nexora_sessions s
  WHERE s.token_hash = p_token_hash AND s.expires_at > p_now
  LIMIT 1;

  IF v_sess.user_id IS NULL THEN
    RETURN jsonb_build_object('user', NULL, 'isAdmin', false);
  END IF;

  SELECT * INTO v_user FROM public.nexora_users WHERE id = v_sess.user_id;
  IF v_user.id IS NULL THEN
    RETURN jsonb_build_object('user', NULL, 'isAdmin', false);
  END IF;

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user), 'isAdmin', v_sess.is_admin);
END;
$$;

-- Logout
CREATE OR REPLACE FUNCTION public.nexora_logout(p_token_hash text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  DELETE FROM public.nexora_sessions WHERE token_hash = p_token_hash;
$$;

-- Complete setup
CREATE OR REPLACE FUNCTION public.nexora_complete_setup(
  p_token_hash text,
  p_wallpaper text,
  p_theme_mode text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_user public.nexora_users;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  UPDATE public.nexora_users
  SET wallpaper = p_wallpaper,
      theme_mode = CASE WHEN p_theme_mode = 'dark' THEN 'dark' ELSE 'light' END,
      is_setup_complete = true
  WHERE id = v_uid
  RETURNING * INTO v_user;

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user));
END;
$$;

-- Update preferences
CREATE OR REPLACE FUNCTION public.nexora_update_preferences(
  p_token_hash text,
  p_wallpaper text,
  p_theme_mode text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_user public.nexora_users;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  UPDATE public.nexora_users
  SET wallpaper = COALESCE(NULLIF(p_wallpaper, ''), wallpaper),
      theme_mode = CASE WHEN p_theme_mode IN ('light', 'dark') THEN p_theme_mode ELSE theme_mode END
  WHERE id = v_uid
  RETURNING * INTO v_user;

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user));
END;
$$;

-- Reset account (deletes installed apps, chats, wallpaper; preserves account & 0-number; triggers setup)
CREATE OR REPLACE FUNCTION public.nexora_reset_account(
  p_token_hash text,
  p_default_wallpaper text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_user public.nexora_users;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  DELETE FROM public.nexora_installed_apps WHERE user_id = v_uid;
  UPDATE public.nexora_messages SET deleted_by_sender = true WHERE sender_id = v_uid;
  UPDATE public.nexora_messages SET deleted_by_receiver = true WHERE receiver_id = v_uid;
  DELETE FROM public.nexora_messages WHERE deleted_by_sender = true AND deleted_by_receiver = true;

  UPDATE public.nexora_users
  SET wallpaper = p_default_wallpaper,
      theme_mode = 'light',
      is_setup_complete = false,
      preferences = '{}'::jsonb
  WHERE id = v_uid
  RETURNING * INTO v_user;

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user));
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_update_user_settings(
  p_token_hash text,
  p_preferences jsonb,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_user public.nexora_users;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  UPDATE public.nexora_users
  SET preferences = COALESCE(preferences, '{}'::jsonb) || COALESCE(p_preferences, '{}'::jsonb)
  WHERE id = v_uid
  RETURNING * INTO v_user;

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user));
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_complete_v2_update(
  p_token_hash text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_user public.nexora_users;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  UPDATE public.nexora_users
  SET os_version = '2.0'
  WHERE id = v_uid
  RETURNING * INTO v_user;

  RETURN jsonb_build_object('user', public._nexora_map_user(v_user));
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_get_system_clock()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_clk public.nexora_system_clock;
  v_now bigint := (extract(epoch from now()) * 1000)::bigint;
BEGIN
  SELECT * INTO v_clk FROM public.nexora_system_clock WHERE id = 1 LIMIT 1;
  IF v_clk.id IS NULL THEN
    RETURN jsonb_build_object(
      'mode', 'realtime',
      'baseVirtualMs', v_now,
      'anchorRealMs', v_now,
      'speed', 1.0,
      'updatedAt', v_now
    );
  END IF;

  RETURN jsonb_build_object(
    'mode', v_clk.mode,
    'baseVirtualMs', v_clk.base_virtual_ms,
    'anchorRealMs', v_clk.anchor_real_ms,
    'speed', v_clk.speed,
    'updatedAt', v_clk.updated_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_admin_set_system_clock(
  p_token_hash text,
  p_mode text,
  p_virtual_ms bigint,
  p_speed double precision,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess record;
  v_mode text := CASE WHEN p_mode = 'custom' THEN 'custom' ELSE 'realtime' END;
  v_speed double precision := GREATEST(0.0, LEAST(86400.0, COALESCE(p_speed, 1.0)));
  v_virtual bigint := CASE WHEN v_mode = 'realtime' THEN p_now ELSE COALESCE(p_virtual_ms, p_now) END;
  v_clk public.nexora_system_clock;
BEGIN
  SELECT user_id, is_admin INTO v_sess FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_sess.user_id IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;
  IF NOT v_sess.is_admin THEN RAISE EXCEPTION 'Admin-Berechtigung erforderlich.'; END IF;

  IF v_mode = 'realtime' THEN
    v_speed := 1.0;
  END IF;

  INSERT INTO public.nexora_system_clock (id, mode, base_virtual_ms, anchor_real_ms, speed, updated_at)
  VALUES (1, v_mode, v_virtual, p_now, v_speed, p_now)
  ON CONFLICT (id) DO UPDATE
  SET mode = EXCLUDED.mode,
      base_virtual_ms = EXCLUDED.base_virtual_ms,
      anchor_real_ms = EXCLUDED.anchor_real_ms,
      speed = EXCLUDED.speed,
      updated_at = EXCLUDED.updated_at
  RETURNING * INTO v_clk;

  RETURN jsonb_build_object(
    'mode', v_clk.mode,
    'baseVirtualMs', v_clk.base_virtual_ms,
    'anchorRealMs', v_clk.anchor_real_ms,
    'speed', v_clk.speed,
    'updatedAt', v_clk.updated_at
  );
END;
$$;

-- Admin login & logout
CREATE OR REPLACE FUNCTION public.nexora_admin_login(
  p_token_hash text,
  p_passcode text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_digest text;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  v_digest := encode(extensions.digest('nexora_admin_salt_v1:' || trim(p_passcode), 'sha256'), 'hex');
  IF v_digest <> '31a79b5b05e4081313fd801afaba41db4cb32b6e3365ca2d2b6592c066cee89e' THEN
    RAISE EXCEPTION 'Falsches Admin-Passwort.';
  END IF;

  UPDATE public.nexora_sessions SET is_admin = true WHERE token_hash = p_token_hash;
  RETURN jsonb_build_object('isAdmin', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_admin_logout(p_token_hash text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  UPDATE public.nexora_sessions SET is_admin = false WHERE token_hash = p_token_hash;
  RETURN jsonb_build_object('isAdmin', false);
END;
$$;

-- Admin create & delete store apps
CREATE OR REPLACE FUNCTION public.nexora_admin_create_app(
  p_token_hash text,
  p_id text,
  p_name text,
  p_description text,
  p_icon_data text,
  p_html_content text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess record;
BEGIN
  SELECT user_id, is_admin INTO v_sess FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_sess.user_id IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;
  IF NOT v_sess.is_admin THEN RAISE EXCEPTION 'Admin-Berechtigung erforderlich.'; END IF;

  INSERT INTO public.nexora_store_apps (id, name, description, icon_data, html_content, created_at)
  VALUES (p_id, p_name, p_description, p_icon_data, p_html_content, p_now);

  RETURN jsonb_build_object(
    'app',
    jsonb_build_object(
      'id', p_id,
      'name', p_name,
      'description', p_description,
      'iconData', p_icon_data,
      'createdAt', p_now,
      'isInstalled', false
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_admin_delete_app(
  p_token_hash text,
  p_app_id text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess record;
BEGIN
  SELECT user_id, is_admin INTO v_sess FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_sess.user_id IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;
  IF NOT v_sess.is_admin THEN RAISE EXCEPTION 'Admin-Berechtigung erforderlich.'; END IF;

  DELETE FROM public.nexora_store_apps WHERE id = p_app_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Store & Installed Apps queries
CREATE OR REPLACE FUNCTION public.nexora_get_store_apps(p_token_hash text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_apps jsonb;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'name', a.name,
        'description', a.description,
        'iconData', a.icon_data,
        'createdAt', a.created_at,
        'isInstalled', (i.user_id IS NOT NULL)
      ) ORDER BY a.created_at DESC
    ),
    '[]'::jsonb
  ) INTO v_apps
  FROM public.nexora_store_apps a
  LEFT JOIN public.nexora_installed_apps i ON i.app_id = a.id AND i.user_id = v_uid;

  RETURN jsonb_build_object('apps', v_apps);
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_get_installed_apps(p_token_hash text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_apps jsonb;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'name', a.name,
        'description', a.description,
        'iconData', a.icon_data,
        'installedAt', i.installed_at
      ) ORDER BY i.installed_at ASC
    ),
    '[]'::jsonb
  ) INTO v_apps
  FROM public.nexora_installed_apps i
  JOIN public.nexora_store_apps a ON a.id = i.app_id
  WHERE i.user_id = v_uid;

  RETURN jsonb_build_object('apps', v_apps);
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_install_app(p_token_hash text, p_app_id text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.nexora_store_apps WHERE id = p_app_id) THEN
    RAISE EXCEPTION 'App existiert nicht im Store.';
  END IF;

  INSERT INTO public.nexora_installed_apps (user_id, app_id, installed_at)
  VALUES (v_uid, p_app_id, p_now)
  ON CONFLICT (user_id, app_id) DO NOTHING;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_uninstall_app(p_token_hash text, p_app_id text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  DELETE FROM public.nexora_installed_apps WHERE user_id = v_uid AND app_id = p_app_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_launch_app(p_token_hash text, p_app_id text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_sess record;
  v_app public.nexora_store_apps;
BEGIN
  SELECT user_id, is_admin INTO v_sess FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_sess.user_id IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  IF NOT v_sess.is_admin AND NOT EXISTS (
    SELECT 1 FROM public.nexora_installed_apps WHERE user_id = v_sess.user_id AND app_id = p_app_id
  ) THEN
    RAISE EXCEPTION 'Diese App ist nicht installiert.';
  END IF;

  SELECT * INTO v_app FROM public.nexora_store_apps WHERE id = p_app_id;
  IF v_app.id IS NULL THEN RAISE EXCEPTION 'App nicht gefunden.'; END IF;

  RETURN jsonb_build_object('id', v_app.id, 'name', v_app.name, 'htmlContent', v_app.html_content);
END;
$$;

-- Phone Lookup & 24h Ephemeral Chat / Voice Messages
CREATE OR REPLACE FUNCTION public.nexora_lookup_phone(p_token_hash text, p_phone text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_clean text := regexp_replace(COALESCE(p_phone, ''), '[\s-]', '', 'g');
  v_partner public.nexora_users;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  IF v_clean !~ '^0[0-9]{6}$' THEN
    RAISE EXCEPTION 'Bitte eine gültige 6-stellige Nummer mit Vorwahl 0 eingeben (z.B. 0482917).';
  END IF;

  SELECT * INTO v_partner FROM public.nexora_users WHERE phone_number = v_clean LIMIT 1;
  IF v_partner.id IS NULL THEN
    RAISE EXCEPTION 'Keine NexoraOS Nummer im System gefunden.';
  END IF;
  IF v_partner.id = v_uid THEN
    RAISE EXCEPTION 'Du kannst keinen Chat mit deiner eigenen Nummer starten.';
  END IF;

  RETURN jsonb_build_object(
    'partner',
    jsonb_build_object(
      'id', v_partner.id::text,
      'username', v_partner.username,
      'phoneNumber', v_partner.phone_number
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_get_threads(p_token_hash text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_threads jsonb;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  PERFORM public.nexora_cleanup(p_now);

  WITH visible_msgs AS (
    SELECT
      m.*,
      CASE WHEN m.sender_id = v_uid THEN m.receiver_id ELSE m.sender_id END AS partner_id
    FROM public.nexora_messages m
    WHERE m.expires_at > p_now
      AND ((m.sender_id = v_uid AND m.deleted_by_sender = false)
        OR (m.receiver_id = v_uid AND m.deleted_by_receiver = false))
  ),
  unread_counts AS (
    SELECT
      sender_id AS partner_id,
      COUNT(*)::int AS unread_count
    FROM visible_msgs
    WHERE receiver_id = v_uid AND is_read = false
    GROUP BY sender_id
  ),
  ranked AS (
    SELECT DISTINCT ON (vm.partner_id)
      u.id::text AS id,
      u.username,
      u.phone_number AS "phoneNumber",
      vm.sender_id::text AS "lastSenderId",
      vm.type AS "lastMessageType",
      CASE WHEN vm.type = 'voice' THEN 'Sprachnachricht' ELSE left(COALESCE(vm.text_content, ''), 80) END AS "lastMessagePreview",
      vm.created_at AS "lastMessageAt",
      vm.expires_at AS "expiresAt",
      COALESCE(uc.unread_count, 0) AS "unreadCount"
    FROM visible_msgs vm
    JOIN public.nexora_users u ON u.id = vm.partner_id
    LEFT JOIN unread_counts uc ON uc.partner_id = vm.partner_id
    ORDER BY vm.partner_id, vm.created_at DESC
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r."lastMessageAt" DESC), '[]'::jsonb)
  INTO v_threads
  FROM ranked r;

  RETURN jsonb_build_object('threads', v_threads);
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_get_thread(p_token_hash text, p_partner_id text, p_now bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_pid uuid := p_partner_id::uuid;
  v_partner public.nexora_users;
  v_messages jsonb;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  PERFORM public.nexora_cleanup(p_now);

  SELECT * INTO v_partner FROM public.nexora_users WHERE id = v_pid LIMIT 1;
  IF v_partner.id IS NULL THEN RAISE EXCEPTION 'Kontakt nicht gefunden.'; END IF;

  UPDATE public.nexora_messages
  SET is_read = true
  WHERE sender_id = v_pid
    AND receiver_id = v_uid
    AND is_read = false
    AND expires_at > p_now;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id::text,
        'senderId', m.sender_id::text,
        'receiverId', m.receiver_id::text,
        'senderUsername', u.username,
        'senderPhone', u.phone_number,
        'type', m.type,
        'textContent', m.text_content,
        'audioData', m.audio_data,
        'durationSec', m.duration_sec,
        'createdAt', m.created_at,
        'expiresAt', m.expires_at
      ) ORDER BY m.created_at ASC
    ),
    '[]'::jsonb
  ) INTO v_messages
  FROM (
    SELECT * FROM public.nexora_messages m2
    WHERE m2.expires_at > p_now
      AND ((m2.sender_id = v_uid AND m2.receiver_id = v_pid AND m2.deleted_by_sender = false)
        OR (m2.sender_id = v_pid AND m2.receiver_id = v_uid AND m2.deleted_by_receiver = false))
    ORDER BY m2.created_at ASC
    LIMIT 200
  ) m
  JOIN public.nexora_users u ON u.id = m.sender_id;

  RETURN jsonb_build_object(
    'partner', jsonb_build_object(
      'id', v_partner.id::text,
      'username', v_partner.username,
      'phoneNumber', v_partner.phone_number
    ),
    'messages', v_messages
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_mark_thread_read(
  p_token_hash text,
  p_partner_id text,
  p_now bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_pid uuid := p_partner_id::uuid;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  UPDATE public.nexora_messages
  SET is_read = true
  WHERE sender_id = v_pid
    AND receiver_id = v_uid
    AND is_read = false;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.nexora_send_message(
  p_token_hash text,
  p_receiver_phone text,
  p_type text,
  p_text_content text,
  p_audio_data text,
  p_duration_sec double precision,
  p_now bigint,
  p_ttl bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid uuid;
  v_sender public.nexora_users;
  v_receiver public.nexora_users;
  v_clean_phone text := regexp_replace(COALESCE(p_receiver_phone, ''), '[\s-]', '', 'g');
  v_msg public.nexora_messages;
BEGIN
  SELECT user_id INTO v_uid FROM public._nexora_get_active_session(p_token_hash, p_now);
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet.'; END IF;

  SELECT * INTO v_sender FROM public.nexora_users WHERE id = v_uid;
  SELECT * INTO v_receiver FROM public.nexora_users WHERE phone_number = v_clean_phone LIMIT 1;

  IF v_receiver.id IS NULL THEN RAISE EXCEPTION 'Empfänger-Nummer existiert nicht im System.'; END IF;
  IF v_receiver.id = v_sender.id THEN RAISE EXCEPTION 'Nachrichten an die eigene Nummer sind nicht möglich.'; END IF;

  INSERT INTO public.nexora_messages (
    sender_id, receiver_id, type, text_content, audio_data, duration_sec, created_at, expires_at
  ) VALUES (
    v_sender.id,
    v_receiver.id,
    CASE WHEN p_type = 'voice' THEN 'voice' ELSE 'text' END,
    CASE WHEN p_type = 'text' THEN p_text_content ELSE NULL END,
    CASE WHEN p_type = 'voice' THEN p_audio_data ELSE NULL END,
    CASE WHEN p_type = 'voice' THEN p_duration_sec ELSE NULL END,
    p_now,
    p_now + p_ttl
  )
  RETURNING * INTO v_msg;

  RETURN jsonb_build_object(
    'message',
    jsonb_build_object(
      'id', v_msg.id::text,
      'senderId', v_msg.sender_id::text,
      'receiverId', v_msg.receiver_id::text,
      'senderUsername', v_sender.username,
      'senderPhone', v_sender.phone_number,
      'type', v_msg.type,
      'textContent', v_msg.text_content,
      'audioData', v_msg.audio_data,
      'durationSec', v_msg.duration_sec,
      'createdAt', v_msg.created_at,
      'expiresAt', v_msg.expires_at
    )
  );
END;
$$;
